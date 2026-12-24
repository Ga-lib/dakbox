export type PlanId = "free" | "pro" | "business";
export type PaidPlanId = Exclude<PlanId, "free">;

export type Plan = {
  id: PlanId;
  name: string;
  priceCents: number;
  blurb: string;
  messages: number; // per calendar month
  storageMb: number; // message text per calendar month
  forms: number;
  seats: number;
  retentionDays: number | null; // null keeps messages until they are deleted
  apiPerMinute: number;
  webhooks: boolean;
};

export const PLANS: Record<PlanId, Plan> = {
  free: {
    id: "free", name: "Free", priceCents: 0, blurb: "For a portfolio or a first site.",
    messages: 50, storageMb: 1, forms: 2, seats: 1, retentionDays: 30, apiPerMinute: 30, webhooks: false,
  },
  pro: {
    id: "pro", name: "Pro", priceCents: 900, blurb: "For a shop or a few client sites.",
    messages: 2_000, storageMb: 10, forms: 20, seats: 5, retentionDays: 365, apiPerMinute: 120, webhooks: true,
  },
  business: {
    id: "business", name: "Business", priceCents: 2900, blurb: "For an agency with many sites.",
    messages: 20_000, storageMb: 40, forms: 200, seats: 25, retentionDays: null, apiPerMinute: 600, webhooks: true,
  },
};

export const PLAN_LIST = Object.values(PLANS);
export const isPaidPlan = (value: unknown): value is PaidPlanId => value === "pro" || value === "business";

/**
 * Messages over the limit are kept but locked, so a busy week does not lose customers.
 * The allowance is 20% of the limit; after that the form refuses new messages.
 */
export const hardLimit = (plan: Plan) => plan.messages + Math.ceil(plan.messages * 0.2);

/** Usage periods are calendar months in UTC, on every plan. */
export const usagePeriod = (at = new Date()) => at.toISOString().slice(0, 7);

export const nextReset = (at = new Date()) => new Date(Date.UTC(at.getUTCFullYear(), at.getUTCMonth() + 1, 1));

export const formatPrice = (cents: number) => (cents % 100 ? `$${(cents / 100).toFixed(2)}` : `$${cents / 100}`);
