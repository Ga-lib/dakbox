import "server-only";
import { and, eq, gt, lte, ne } from "drizzle-orm";
import { db } from "@/db";
import { checkout, subscription, workspace } from "@/db/schema";
import { appUrl, authSecret } from "../env";
import { hmac, newId, safeEqual } from "../ids";
import { PLANS, type PaidPlanId } from "../plans";
import type { Workspace } from "../workspaces";
import { applyBillingEvent, type BillingEvent } from "./core";
import { addMonths, upgradeCharge } from "./dates";

/**
 * A built-in test payment provider. It behaves like a real one: a hosted checkout, a
 * subscription that renews, and signed events. No card is asked for and no money moves.
 */
const signingKey = hmac(authSecret, "sandbox-webhooks");
const GRACE_DAYS = 7;

type Subscription = typeof subscription.$inferSelect;

export function parseSandboxEvent(body: string, signature: string | null): BillingEvent | null {
  if (!signature || !safeEqual(signature, hmac(signingKey, body))) return null;
  const event = JSON.parse(body);
  for (const key of ["occurredAt", "periodStart", "periodEnd"]) if (event[key]) event[key] = new Date(event[key]);
  return event as BillingEvent;
}

type NewEvent = BillingEvent extends infer E ? (E extends BillingEvent ? Omit<E, "id" | "provider" | "occurredAt"> : never) : never;

/** Signs an event and hands it to the same reader that the public webhook address uses. */
async function send(event: NewEvent, id = newId("evt")) {
  const body = JSON.stringify({ ...event, id, provider: "sandbox", occurredAt: new Date() });
  const parsed = parseSandboxEvent(body, hmac(signingKey, body));
  if (parsed) await applyBillingEvent(parsed);
}

export async function getSubscription(workspaceId: string) {
  const [row] = await db.select().from(subscription).where(eq(subscription.workspaceId, workspaceId));
  return row as Subscription | undefined;
}

const change = (sub: Subscription, changes: Partial<Extract<BillingEvent, { type: "subscription.changed" }>>) => send({
  type: "subscription.changed", workspaceId: sub.workspaceId, customerId: sub.providerCustomerId,
  subscriptionId: sub.providerSubscriptionId, plan: sub.plan, nextPlan: sub.nextPlan, status: sub.status,
  periodStart: sub.periodStart, periodEnd: sub.periodEnd, cancelAtPeriodEnd: sub.cancelAtPeriodEnd, ...changes,
});

const isLive = (sub: Subscription | undefined): sub is Subscription => Boolean(sub && sub.status !== "canceled");

/** Creates a checkout and returns its address, or schedules a move to a cheaper plan and returns null. */
export async function startSandboxCheckout(ws: Workspace, plan: PaidPlanId): Promise<string | null> {
  const sub = await getSubscription(ws.id);
  let amountCents = PLANS[plan].priceCents;
  if (isLive(sub)) {
    if (sub.plan === plan) {
      if (sub.nextPlan || sub.cancelAtPeriodEnd) await change(sub, { nextPlan: null, cancelAtPeriodEnd: false });
      return null;
    }
    if (PLANS[plan].priceCents < PLANS[sub.plan].priceCents) {
      await change(sub, { nextPlan: plan, cancelAtPeriodEnd: false });
      return null;
    }
    amountCents = upgradeCharge(PLANS[sub.plan].priceCents, amountCents, sub.periodStart, sub.periodEnd, new Date());
  }
  const id = newId("cs", 24);
  await db.insert(checkout).values({
    id, workspaceId: ws.id, plan, amountCents, expiresAt: new Date(Date.now() + 30 * 60_000),
  });
  return `${appUrl}/checkout/${id}`;
}

export async function findCheckout(id: string) {
  const [row] = await db.select({ checkout, workspaceName: workspace.name }).from(checkout)
    .innerJoin(workspace, eq(workspace.id, checkout.workspaceId))
    .where(and(eq(checkout.id, id), gt(checkout.expiresAt, new Date())));
  return row;
}

export async function payCheckout(id: string) {
  // Only one request can move the checkout from open to paid, so a double click pays once.
  const [paid] = await db.update(checkout).set({ status: "paid" })
    .where(and(eq(checkout.id, id), eq(checkout.status, "open"), gt(checkout.expiresAt, new Date()))).returning();
  if (!paid) return false;
  const sub = await getSubscription(paid.workspaceId);
  const now = new Date();
  await send({
    type: "invoice.paid", workspaceId: paid.workspaceId, invoiceId: `sandbox_${paid.id}`,
    plan: paid.plan, amountCents: paid.amountCents,
  }, `${paid.id}_invoice`);
  if (isLive(sub)) {
    await change(sub, { plan: paid.plan, nextPlan: null, status: "active", cancelAtPeriodEnd: false });
  } else {
    await send({
      type: "subscription.changed", workspaceId: paid.workspaceId, customerId: null, subscriptionId: newId("sub"),
      plan: paid.plan, nextPlan: null, status: "active", periodStart: now, periodEnd: addMonths(now, 1), cancelAtPeriodEnd: false,
    }, `${paid.id}_subscription`);
  }
  return true;
}

export async function setSandboxCancel(workspaceId: string, cancelAtPeriodEnd: boolean) {
  const sub = await getSubscription(workspaceId);
  if (isLive(sub)) await change(sub, { cancelAtPeriodEnd, nextPlan: null });
}

/** Ends the current period: cancels if asked to, otherwise charges for the next month. */
async function closePeriod(sub: Subscription, paymentWorks: boolean) {
  if (sub.cancelAtPeriodEnd) return change(sub, { status: "canceled", nextPlan: null });
  const plan = sub.nextPlan ?? sub.plan;
  const invoiceId = `sandbox_${sub.providerSubscriptionId}_${sub.periodEnd.getTime()}`;
  const amountCents = PLANS[plan].priceCents;
  if (!paymentWorks) {
    await send({ type: "invoice.failed", workspaceId: sub.workspaceId, invoiceId, plan, amountCents }, `${invoiceId}_failed`);
    return change(sub, { status: "past_due" });
  }
  await send({ type: "invoice.paid", workspaceId: sub.workspaceId, invoiceId, plan, amountCents }, `${invoiceId}_paid`);
  await change(sub, {
    plan, nextPlan: null, status: "active", periodStart: sub.periodEnd, periodEnd: addMonths(sub.periodEnd, 1),
  });
}

/** Test buttons on the billing page: jump to the renewal date. */
export async function simulateRenewal(workspaceId: string, paymentWorks: boolean) {
  const sub = await getSubscription(workspaceId);
  if (isLive(sub) && sub.provider === "sandbox") await closePeriod(sub, paymentWorks);
}

/** Daily job: renews what is due and ends subscriptions that stayed unpaid for a week. */
export async function settleSandbox(now = new Date()) {
  const due = await db.select().from(subscription).innerJoin(workspace, eq(workspace.id, subscription.workspaceId)).where(and(
    eq(subscription.provider, "sandbox"), ne(subscription.status, "canceled"), lte(subscription.periodEnd, now),
    eq(workspace.isSample, false),
  )).limit(500);
  for (const { subscription: sub } of due) {
    if (sub.status === "past_due") {
      const graceOver = now.getTime() - sub.periodEnd.getTime() > GRACE_DAYS * 86_400_000;
      if (graceOver) await change(sub, { status: "canceled", nextPlan: null });
    } else {
      await closePeriod(sub, true);
    }
  }
  return due.length;
}
