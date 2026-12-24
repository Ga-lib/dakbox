import Link from "@/components/app-link";
import { BarChart } from "@/components/bar-chart";
import { PageHead } from "@/components/ui";
import { formatPrice, PLAN_LIST } from "@/lib/plans";
import { requireAdminView } from "@/lib/session";
import { adminStats, adminWorkspaces } from "@/lib/stats";

export default async function AdminHome() {
  const { sample } = await requireAdminView();
  const [stats, near] = await Promise.all([adminStats(sample), adminWorkspaces(sample, "", 1, 6, true)]);
  const all = Object.values(stats.planCounts).reduce((sum, n) => sum + n, 0);
  const share = all ? Math.round((stats.payingCount / all) * 100) : 0;
  const messages = stats.messageDays.reduce((sum, d) => sum + d.count, 0);
  const facts = [
    ["Paying customers", String(stats.payingCount), `${share}% of ${all} workspaces`],
    ["Users", String(stats.users), `${stats.newUsers} joined in 30 days`],
    ["Payments failing", String(stats.pastDue), "Not counted in revenue"],
    ["Plans ended", String(stats.canceled), "In the last 30 days"],
  ];
  return (
    <>
      <PageHead title="Business" />
      <section className="card grid gap-6 p-6 lg:grid-cols-[1fr_2fr]" aria-label="Key numbers">
        <div>
          <p className="text-soft">Monthly revenue</p>
          <p className="display num mt-1 text-6xl">{formatPrice(stats.mrrCents)}</p>
          <p className="mt-2 text-soft">From active plans, in test mode</p>
        </div>
        <dl className="grid grid-cols-2 gap-x-6 gap-y-5 border-line max-lg:border-t max-lg:pt-5 lg:grid-cols-4 lg:border-l lg:pl-6">
          {facts.map(([label, value, note]) => (
            <div key={label}><dt className="text-soft">{label}</dt><dd><span className="num block text-3xl font-bold">{value}</span><span className="text-sm text-soft">{note}</span></dd></div>
          ))}
        </dl>
      </section>
      <div className="mt-5 grid gap-5 lg:grid-cols-2">
        <section className="card min-w-0 p-5"><h2 className="text-lg">Messages a day</h2><p className="mt-1 mb-6 text-soft">{messages.toLocaleString("en")} in 30 days, without spam</p><BarChart days={stats.messageDays} unit="messages" /></section>
        <section className="card min-w-0 p-5"><h2 className="text-lg">New users a day</h2><p className="mt-1 mb-6 text-soft">{stats.newUsers} in 30 days</p><BarChart days={stats.signupDays} unit="sign-ups" /></section>
      </div>
      <div className="mt-5 grid items-start gap-5 lg:grid-cols-2">
        <section className="card p-5"><h2 className="mb-4 text-lg">Workspaces by plan</h2>
          <ul className="grid gap-3">
            {PLAN_LIST.map((plan) => {
              const n = stats.planCounts[plan.id] ?? 0;
              return (
                <li key={plan.id} className="grid grid-cols-[5rem_1fr_2.5rem] items-center gap-3">
                  <span>{plan.name}</span>
                  <span className="h-4 rounded-r bg-air" style={{ width: all ? `${(n / all) * 100}%` : 0 }} />
                  <span className="num text-right font-semibold">{n}</span>
                </li>
              );
            })}
          </ul>
        </section>
        <section className="card overflow-hidden"><h2 className="px-5 pt-5 text-lg">Close to their limit</h2>
          <p className="mt-1 px-5 text-soft">They may want a bigger plan soon.</p>
          {near.rows.length ? (
            <ul className="mt-3 divide-y divide-line">
              {near.rows.map((row) => (
                <li key={row.id} className="flex justify-between gap-4 px-5 py-2.5"><span className="truncate">{row.name}</span><span className="num shrink-0 font-semibold">{Math.round(row.share * 100)}%</span></li>
              ))}
            </ul>
          ) : <p className="px-5 pt-3 pb-5">Nobody has used 80% yet.</p>}
          {near.hasMore && <Link className="link inline-block px-5 py-3" href="/admin/workspaces?near=1">See all</Link>}
        </section>
      </div>
    </>
  );
}
