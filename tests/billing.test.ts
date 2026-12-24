import { eq } from "drizzle-orm";
import Stripe from "stripe";
import { describe, expect, it } from "vitest";
import { db } from "@/db";
import { invoice, submission, subscription } from "@/db/schema";
import { applyBillingEvent, type BillingEvent } from "@/lib/billing/core";
import { findCheckout, getSubscription, parseSandboxEvent, payCheckout, setSandboxCancel, settleSandbox, simulateRenewal, startSandboxCheckout } from "@/lib/billing/sandbox";
import { parseStripeEvent } from "@/lib/billing/stripe";
import { newId } from "@/lib/ids";
import type { PaidPlanId } from "@/lib/plans";
import { newCustomer, reload } from "./helpers";

const invoicesOf = (id: string) => db.select().from(invoice).where(eq(invoice.workspaceId, id));
async function buy(id: string, plan: PaidPlanId) {
  const url = await startSandboxCheckout(await reload(id), plan);
  const checkoutId = url!.split("/").at(-1)!;
  const { checkout } = await findCheckout(checkoutId);
  const paid = await payCheckout(checkoutId);
  return { checkoutId, amount: checkout.amountCents, paid };
}
const setEnd = (id: string, periodEnd: Date) => db.update(subscription).set({ periodEnd }).where(eq(subscription.workspaceId, id));

describe("test payments", () => {
  it("upgrades once, even on a double click, and opens held messages", async () => {
    const { ws, form } = await newCustomer();
    await db.insert(submission).values({ id: newId("msg"), formId: form.id, workspaceId: ws.id, data: { a: "b" }, held: true });
    const url = await startSandboxCheckout(ws, "pro");
    const id = url!.split("/").at(-1)!;
    const results = await Promise.all([payCheckout(id), payCheckout(id)]);
    expect(results.filter(Boolean)).toHaveLength(1);
    expect((await reload(ws.id)).plan).toBe("pro");
    expect(await invoicesOf(ws.id)).toHaveLength(1);
    expect((await db.select().from(submission).where(eq(submission.workspaceId, ws.id)))[0].held).toBe(false);
  });

  it("charges the difference for an upgrade and waits with a downgrade", async () => {
    const { ws } = await newCustomer();
    await buy(ws.id, "pro");
    const upgrade = await buy(ws.id, "business");
    expect(upgrade.amount).toBe(2000);
    expect((await reload(ws.id)).plan).toBe("business");
    expect(await startSandboxCheckout(await reload(ws.id), "pro")).toBeNull();
    expect((await reload(ws.id)).plan).toBe("business");
    await simulateRenewal(ws.id, true);
    expect((await reload(ws.id)).plan).toBe("pro");
    expect((await invoicesOf(ws.id)).map((i) => i.amountCents).sort((a, b) => a - b)).toEqual([900, 900, 2000]);
  });

  it("ends a cancelled plan at the end of the period, not before", async () => {
    const { ws } = await newCustomer();
    await buy(ws.id, "pro");
    await setSandboxCancel(ws.id, true);
    await settleSandbox();
    expect((await reload(ws.id)).plan).toBe("pro");
    await setEnd(ws.id, new Date(Date.now() - 1000));
    await settleSandbox();
    expect((await reload(ws.id)).plan).toBe("free");
    expect(await invoicesOf(ws.id)).toHaveLength(1);
    await buy(ws.id, "pro");
    expect((await reload(ws.id)).plan).toBe("pro");
  });

  it("keeps the plan for a week after a failed payment", async () => {
    const { ws } = await newCustomer();
    await buy(ws.id, "pro");
    await simulateRenewal(ws.id, false);
    expect((await getSubscription(ws.id))!.status).toBe("past_due");
    expect((await reload(ws.id)).plan).toBe("pro");
    await setEnd(ws.id, new Date(Date.now() - 8 * 86_400_000));
    await settleSandbox();
    expect((await reload(ws.id)).plan).toBe("free");
  });

  it("refuses events without a valid signature", () => {
    expect(parseSandboxEvent("{}", null)).toBeNull();
    expect(parseSandboxEvent("{}", "0".repeat(64))).toBeNull();
  });
});

describe("payment events", () => {
  const change = (workspaceId: string, over: Partial<BillingEvent> = {}) => ({
    id: newId("evt"), provider: "stripe", type: "subscription.changed", workspaceId, occurredAt: new Date(), customerId: "cus_1",
    subscriptionId: `sub_${workspaceId}`, plan: "pro", nextPlan: null, status: "active", periodStart: new Date(), periodEnd: new Date(), cancelAtPeriodEnd: false, ...over,
  }) as BillingEvent;

  it("ignores repeats and late events", async () => {
    const { ws } = await newCustomer();
    const event = change(ws.id);
    expect(await applyBillingEvent(event)).toBe("applied");
    expect(await applyBillingEvent(event)).toBe("duplicate");
    expect(await applyBillingEvent(change(ws.id, { status: "canceled", occurredAt: new Date(Date.now() - 60_000) } as never))).toBe("stale");
    expect((await reload(ws.id)).plan).toBe("pro");
    expect(await applyBillingEvent(change("ws_gone"))).toBe("unknown_workspace");
  });

  it("does not turn a paid invoice into a failed one", async () => {
    const { ws } = await newCustomer();
    const bill = { provider: "stripe", workspaceId: ws.id, occurredAt: new Date(), invoiceId: newId("in"), plan: "pro", amountCents: 900 } as const;
    await applyBillingEvent({ ...bill, id: newId("evt"), type: "invoice.paid" });
    await applyBillingEvent({ ...bill, id: newId("evt"), type: "invoice.failed" });
    expect((await invoicesOf(ws.id)).map((i) => i.status)).toEqual(["paid"]);
  });
});

describe("Stripe events", () => {
  const signed = (type: string, object: object) => {
    const body = JSON.stringify({ id: "evt_1", object: "event", type, created: 1_790_000_000, data: { object } });
    return [body, Stripe.webhooks.generateTestHeaderString({ payload: body, secret: "whsec_test" })] as const;
  };
  const sub = {
    id: "sub_1", object: "subscription", customer: "cus_1", status: "active", cancel_at_period_end: true, metadata: { workspace_id: "ws_1", plan: "pro" },
    items: { data: [{ current_period_start: 1_790_000_000, current_period_end: 1_792_592_000 }] },
  };
  it("reads a signed subscription", () => {
    const event = parseStripeEvent(...signed("customer.subscription.updated", sub));
    expect(event).toMatchObject({ type: "subscription.changed", workspaceId: "ws_1", plan: "pro", status: "active", cancelAtPeriodEnd: true });
  });
  it("unlocks nothing before the first payment", () => {
    expect(parseStripeEvent(...signed("customer.subscription.created", { ...sub, status: "incomplete" }))).toBe("ignored");
  });
  it("reads a paid invoice and refuses a changed body", () => {
    const [body, header] = signed("invoice.paid", { id: "in_1", amount_paid: 900, parent: { subscription_details: { metadata: sub.metadata } } });
    expect(parseStripeEvent(body, header)).toMatchObject({ type: "invoice.paid", amountCents: 900 });
    expect(parseStripeEvent(body.replace("900", "1"), header)).toBeNull();
  });
});
