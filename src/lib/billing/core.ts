import "server-only";
import { and, eq, lte } from "drizzle-orm";
import { db } from "@/db";
import { billingEvent, invoice, submission, subscription, workspace } from "@/db/schema";
import { audit } from "../audit";
import { newId } from "../ids";
import { formatPrice, PLANS, type PaidPlanId } from "../plans";

export type ProviderId = "sandbox" | "stripe";

type Base = { id: string; provider: ProviderId; workspaceId: string; occurredAt: Date };

/** Payment providers send different events. Each one is turned into one of these two shapes. */
export type BillingEvent =
  | (Base & {
      type: "subscription.changed";
      customerId: string | null;
      subscriptionId: string;
      plan: PaidPlanId;
      nextPlan: PaidPlanId | null;
      status: "active" | "past_due" | "canceled";
      periodStart: Date;
      periodEnd: Date;
      cancelAtPeriodEnd: boolean;
    })
  | (Base & { type: "invoice.paid" | "invoice.failed"; invoiceId: string; plan: PaidPlanId; amountCents: number });

const describe = (event: BillingEvent) =>
  event.type === "subscription.changed"
    ? `${PLANS[event.plan].name} is ${event.status.replace("_", " ")}${event.cancelAtPeriodEnd ? ", ends with this period" : ""}`
    : `${formatPrice(event.amountCents)} for ${PLANS[event.plan].name}`;

/**
 * The only code that changes a plan. It is safe to call twice with the same event, and an
 * event that arrives late cannot overwrite a newer one.
 */
export async function applyBillingEvent(event: BillingEvent): Promise<"applied" | "duplicate" | "stale" | "unknown_workspace"> {
  return db.transaction(async (tx) => {
    const [ws] = await tx.select().from(workspace).where(eq(workspace.id, event.workspaceId)).for("update");
    if (!ws) return "unknown_workspace";

    const fresh = await tx.insert(billingEvent).values({
      id: `${event.provider}:${event.id}`, provider: event.provider, type: event.type,
      workspaceId: ws.id, summary: describe(event), createdAt: event.occurredAt,
    }).onConflictDoNothing().returning({ id: billingEvent.id });
    if (!fresh.length) return "duplicate";

    if (event.type !== "subscription.changed") {
      const status = event.type === "invoice.paid" ? "paid" as const : "failed" as const;
      const row = tx.insert(invoice).values({
        id: newId("in"), workspaceId: ws.id, providerInvoiceId: event.invoiceId,
        plan: event.plan, amountCents: event.amountCents, status, createdAt: event.occurredAt,
      });
      // A failed invoice can be paid later. A paid one never goes back to failed.
      if (status === "paid") await row.onConflictDoUpdate({ target: invoice.providerInvoiceId, set: { status } });
      else await row.onConflictDoNothing();
      return "applied";
    }

    const values = {
      provider: event.provider, providerCustomerId: event.customerId, providerSubscriptionId: event.subscriptionId,
      plan: event.plan, nextPlan: event.nextPlan, status: event.status, periodStart: event.periodStart,
      periodEnd: event.periodEnd, cancelAtPeriodEnd: event.cancelAtPeriodEnd, lastEventAt: event.occurredAt,
    };
    const applied = await tx.insert(subscription).values({ workspaceId: ws.id, ...values })
      .onConflictDoUpdate({
        target: subscription.workspaceId, set: values, setWhere: lte(subscription.lastEventAt, event.occurredAt),
      }).returning({ id: subscription.workspaceId });
    if (!applied.length) return "stale";

    const plan = event.status === "canceled" ? "free" : event.plan;
    if (plan !== ws.plan) {
      await tx.update(workspace).set({ plan }).where(eq(workspace.id, ws.id));
      await audit({
        actor: null, workspaceId: ws.id, action: "plan.changed", detail: `${PLANS[ws.plan].name} to ${PLANS[plan].name}`,
      }, tx);
      // An upgrade opens the messages that were held over the old limit.
      if (PLANS[plan].messages > PLANS[ws.plan].messages) {
        await tx.update(submission).set({ held: false })
          .where(and(eq(submission.workspaceId, ws.id), eq(submission.held, true)));
      }
    }
    return "applied";
  });
}
