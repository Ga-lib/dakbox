import { desc, eq } from "drizzle-orm";
import { choosePlan, setCancel, simulatePeriodEnd } from "@/app/actions/workspace";
import { Submit } from "@/components/forms";
import { Badge, Meter, Notice, PageHead, When } from "@/components/ui";
import { db } from "@/db";
import { invoice } from "@/db/schema";
import { getSubscription } from "@/lib/billing/sandbox";
import { formatPrice, nextReset, PLAN_LIST, PLANS } from "@/lib/plans";
import { requireWorkspace } from "@/lib/session";
import { getUsage } from "@/lib/workspaces";

export const metadata = { title: "Plan and billing" };

export default async function Billing({ searchParams }: PageProps<"/app/billing">) {
  const { workspace, isOwner } = await requireWorkspace();
  const { paid, changed } = await searchParams;
  const [used, sub, invoices] = await Promise.all([
    getUsage(workspace), getSubscription(workspace.id),
    db.select().from(invoice).where(eq(invoice.workspaceId, workspace.id)).orderBy(desc(invoice.createdAt)).limit(24),
  ]);
  const plan = PLANS[workspace.plan];
  const live = sub && sub.status !== "canceled" ? sub : null;
  return (
    <>
      <PageHead title="Plan and billing">{isOwner ? "Payments run in test mode. No money moves." : "Only the workspace owner can change the plan."}</PageHead>
      {paid && <Notice tone="good">Payment received. You are on the {plan.name} plan, and locked messages are open.</Notice>}
      {changed && <Notice tone="good">Your plan change is saved.</Notice>}
      {live?.status === "past_due" && <Notice tone="bad"><strong>Your last payment failed.</strong> You keep the {plan.name} plan for 7 days while we wait for the payment.</Notice>}

      <div className="grid gap-5 lg:grid-cols-2">
        <section className="card p-5" aria-labelledby="current">
          <div className="flex items-center justify-between gap-3">
            <h2 id="current" className="text-xl">{plan.name} plan</h2>
            {live && <Badge tone={live.status === "past_due" ? "bad" : live.cancelAtPeriodEnd ? "warn" : "good"}>{live.status === "past_due" ? "Payment failed" : live.cancelAtPeriodEnd ? "Ending" : "Active"}</Badge>}
          </div>
          <p className="mt-2 text-soft">
            {!live ? "You pay nothing."
              : live.cancelAtPeriodEnd ? <>It ends on <When date={live.periodEnd} />. After that you are on Free.</>
              : live.nextPlan ? <>You move to {PLANS[live.nextPlan].name} on <When date={live.periodEnd} />.</>
              : <>{formatPrice(plan.priceCents)} a month. Renews on <When date={live.periodEnd} />.</>}
          </p>
          {live && isOwner && (
            <form action={setCancel} className="mt-4">
              <input type="hidden" name="cancel" value={live.cancelAtPeriodEnd ? "0" : "1"} />
              <Submit className="btn btn-plain btn-small">{live.provider === "stripe" ? "Manage in Stripe" : live.cancelAtPeriodEnd ? "Keep my plan" : "Cancel plan"}</Submit>
            </form>
          )}
        </section>
        <section className="card grid gap-4 p-5" aria-label="Usage">
          <Meter label="Messages this month" used={used.messages} limit={plan.messages} />
          <Meter label="Forms" used={used.forms} limit={plan.forms} />
          <Meter label="Seats" used={used.seats} limit={plan.seats} />
          <p className="text-sm text-soft">The message count starts again on <When date={nextReset()} />.</p>
        </section>
      </div>

      <section className="card mt-5 divide-y divide-line" aria-labelledby="choose">
        <h2 id="choose" className="px-5 py-4 text-lg">Plans</h2>
        {PLAN_LIST.map((option) => {
          const isCurrent = option.id === plan.id;
          return (
            <div key={option.id} className="grid items-center gap-x-6 gap-y-2 px-5 py-4 sm:grid-cols-[8rem_1fr_auto]">
              <div><h3 className="text-lg">{option.name}</h3><p className="num text-soft">{formatPrice(option.priceCents)} a month</p></div>
              <p className="text-soft">{option.messages.toLocaleString("en")} messages, {option.forms} forms, {option.seats === 1 ? "1 person" : `${option.seats} people`}{option.webhooks && ", webhooks"}</p>
              {isCurrent && !live?.nextPlan ? <div><Badge>Your plan</Badge></div>
                : option.id === "free" || !isOwner ? null
                : live?.nextPlan === option.id ? <div><Badge tone="air">Starts next period</Badge></div>
                : (
                  <form action={choosePlan}>
                    <input type="hidden" name="plan" value={option.id} />
                    <Submit className={`btn btn-small ${option.priceCents > plan.priceCents ? "btn-main" : "btn-plain"}`}>
                      {isCurrent ? `Stay on ${option.name}` : option.priceCents > plan.priceCents ? `Upgrade to ${option.name}` : `Move to ${option.name}`}
                    </Submit>
                  </form>
                )}
            </div>
          );
        })}
      </section>

      {live?.provider === "sandbox" && isOwner && (
        <section className="card mt-5 p-5" aria-labelledby="test-tools">
          <h2 id="test-tools" className="text-lg">Test tools</h2>
          <p className="mt-1 text-soft">Jump to the renewal date to see what happens without waiting a month.</p>
          <form action={simulatePeriodEnd} className="mt-4 flex flex-wrap gap-3">
            <Submit name="payment" value="works" className="btn btn-plain btn-small">{live.cancelAtPeriodEnd ? "End the period" : "Renew now"}</Submit>
            {!live.cancelAtPeriodEnd && <Submit name="payment" value="fails" className="btn btn-plain btn-small">Let the payment fail</Submit>}
          </form>
        </section>
      )}

      <section className="card mt-5 overflow-x-auto" tabIndex={0} aria-labelledby="invoices">
        <h2 id="invoices" className="px-4 pt-4 text-lg">Invoices</h2>
        {invoices.length ? (
          <table className="table mt-1"><thead><tr><th>Date</th><th>Plan</th><th>Amount</th><th>Status</th></tr></thead>
            <tbody>{invoices.map((row) => (
              <tr key={row.id}><td><When date={row.createdAt} /></td><td>{PLANS[row.plan].name}</td><td className="num">{formatPrice(row.amountCents)}</td>
                <td><Badge tone={row.status === "paid" ? "good" : "bad"}>{row.status === "paid" ? "Paid" : "Failed"}</Badge></td></tr>
            ))}</tbody>
          </table>
        ) : <p className="px-4 pt-1 pb-5 text-soft">None yet. They appear here after your first payment.</p>}
      </section>
    </>
  );
}
