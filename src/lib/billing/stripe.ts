import "server-only";
import Stripe from "stripe";
import { appUrl } from "../env";
import { isPaidPlan, PLANS, type PaidPlanId } from "../plans";
import type { Workspace } from "../workspaces";
import type { BillingEvent } from "./core";

export const stripeEnabled = Boolean(process.env.STRIPE_SECRET_KEY);

let client: Stripe | undefined;
const stripe = () => (client ??= new Stripe(process.env.STRIPE_SECRET_KEY!));

export async function startStripeCheckout(ws: Workspace, plan: PaidPlanId, email: string, customerId: string | null) {
  const metadata = { workspace_id: ws.id, plan };
  const session = await stripe().checkout.sessions.create({
    mode: "subscription",
    ...(customerId ? { customer: customerId } : { customer_email: email }),
    line_items: [{
      quantity: 1,
      price_data: {
        currency: "usd", unit_amount: PLANS[plan].priceCents, recurring: { interval: "month" },
        product_data: { name: `Dakbox ${PLANS[plan].name}` },
      },
    }],
    subscription_data: { metadata },
    success_url: `${appUrl}/app/billing?paid=1`,
    cancel_url: `${appUrl}/app/billing`,
  });
  return session.url!;
}

/** Moves a running subscription to another plan. Stripe charges or credits the difference. */
export async function changeStripePlan(subscriptionId: string, workspaceId: string, plan: PaidPlanId) {
  const current = await stripe().subscriptions.retrieve(subscriptionId);
  const item = current.items.data[0];
  const product = typeof item.price.product === "string" ? item.price.product : item.price.product.id;
  await stripe().subscriptions.update(subscriptionId, {
    items: [{
      id: item.id,
      price_data: { currency: "usd", product, unit_amount: PLANS[plan].priceCents, recurring: { interval: "month" } },
    }],
    metadata: { workspace_id: workspaceId, plan },
    cancel_at_period_end: false,
    proration_behavior: "always_invoice",
  });
}

/** Stripe's own page for cards, invoices and cancelling. */
export async function openStripePortal(customerId: string) {
  const session = await stripe().billingPortal.sessions.create({ customer: customerId, return_url: `${appUrl}/app/billing` });
  return session.url;
}

export const cancelStripeSubscription = (id: string) => stripe().subscriptions.cancel(id);

/** Checks the signature and translates the event. Returns "ignored" for events the app does not use. */
export function parseStripeEvent(body: string, signature: string | null): BillingEvent | "ignored" | null {
  let event: Stripe.Event;
  try {
    event = Stripe.webhooks.constructEvent(body, signature ?? "", process.env.STRIPE_WEBHOOK_SECRET ?? "");
  } catch {
    return null;
  }
  const base = { id: event.id, provider: "stripe" as const, occurredAt: new Date(event.created * 1000) };

  switch (event.type) {
    case "customer.subscription.created":
    case "customer.subscription.updated":
    case "customer.subscription.deleted": {
      const sub = event.data.object;
      const { workspace_id: workspaceId, plan } = sub.metadata;
      const item = sub.items.data[0];
      // "incomplete" means the first payment has not gone through, so nothing is unlocked yet.
      if (!workspaceId || !isPaidPlan(plan) || !item || sub.status === "incomplete") return "ignored";
      const status = sub.status === "active" || sub.status === "trialing" ? "active"
        : sub.status === "past_due" ? "past_due" : "canceled";
      return {
        ...base, type: "subscription.changed", workspaceId, plan, nextPlan: null, status, subscriptionId: sub.id,
        customerId: typeof sub.customer === "string" ? sub.customer : sub.customer.id,
        periodStart: new Date(item.current_period_start * 1000), periodEnd: new Date(item.current_period_end * 1000),
        cancelAtPeriodEnd: sub.cancel_at_period_end,
      };
    }
    case "invoice.paid":
    case "invoice.payment_failed": {
      const inv = event.data.object;
      const metadata = inv.parent?.subscription_details?.metadata;
      if (!metadata?.workspace_id || !isPaidPlan(metadata.plan)) return "ignored";
      return {
        ...base, type: event.type === "invoice.paid" ? "invoice.paid" : "invoice.failed",
        workspaceId: metadata.workspace_id, plan: metadata.plan, invoiceId: inv.id!,
        amountCents: event.type === "invoice.paid" ? inv.amount_paid : inv.amount_due,
      };
    }
    default:
      return "ignored";
  }
}
