import Link from "@/components/app-link";
import { PushCard } from "@/components/push-card";
import { BarChart } from "@/components/bar-chart";
import { Meter, Notice, PageHead, When } from "@/components/ui";
import { nextReset, PLANS } from "@/lib/plans";
import { pushPublicKey } from "@/lib/push";
import { requireWorkspace } from "@/lib/session";
import { workspaceStats } from "@/lib/stats";
import { getUsage } from "@/lib/workspaces";

export const metadata = { title: "Overview" };

const START = [
  ["Create a form here", "Give it a name, for example Contact page. Dakbox makes a link for it."],
  ["Put the link in your website", "Copy the ready-made form, or add the link to a form you already have."],
  ["Read what people send", "Each message lands in your inbox, and your phone can tell you about it."],
];

export default async function Overview() {
  const { user, workspace } = await requireWorkspace();
  const [stats, used] = await Promise.all([workspaceStats(workspace.id), getUsage(workspace)]);
  const plan = PLANS[workspace.plan];
  const total = stats.days.reduce((sum, d) => sum + d.count, 0);

  if (!stats.forms.length) {
    return (
      <>
        <PageHead title={workspace.name} />
        <section className="card max-w-2xl p-6" aria-labelledby="start">
          <h2 id="start" className="text-xl">Get your first message in three steps</h2>
          <ol className="mt-5 grid gap-5">
            {START.map(([title, text], i) => (
              <li key={title} className="grid grid-cols-[2rem_1fr] gap-2">
                <span className="num text-xl leading-snug font-bold text-post">{i + 1}</span>
                <div><h3 className="text-lg">{title}</h3><p className="mt-0.5 text-soft">{text}</p></div>
              </li>
            ))}
          </ol>
          <Link className="btn btn-main mt-6" href="/app/forms">Create a form</Link>
          <p className="mt-4 text-soft">No website yet? You can still send yourself a test and see how it works.</p>
        </section>
      </>
    );
  }

  const testForm = stats.forms[0].id;
  return (
    <>
      <PageHead title={workspace.name}>
        {stats.unread ? `${stats.unread} unread ${stats.unread === 1 ? "message" : "messages"}` : "No unread messages"}
      </PageHead>

      {stats.held > 0 && (
        <Notice tone="warn">
          <strong>{stats.held} {stats.held === 1 ? "message is" : "messages are"} locked</strong> because you passed your monthly limit.{" "}
          <Link className="underline underline-offset-3" href="/app/billing">Upgrade to open {stats.held === 1 ? "it" : "them"}</Link>
        </Notice>
      )}

      {user.role === "demo" && workspace.plan === "free" && (
        <section className="card mb-5 p-5" aria-labelledby="tour">
          <h2 id="tour" className="text-lg">Try the limit yourself</h2>
          <p className="mt-1 max-w-[65ch] text-soft">This workspace has used {used.messages} of its {plan.messages} messages. Send a few more, see them get locked, then upgrade with the test card and watch them open.</p>
          <div className="mt-4 flex flex-wrap gap-3">
            <Link className="btn btn-main" href={`/app/forms/${testForm}?tab=setup`}>Send a test message</Link>
            <Link className="btn btn-plain" href="/app/billing">See the plans</Link>
          </div>
        </section>
      )}

      <PushCard publicKey={pushPublicKey()} canHide />

      <div className="grid gap-5 lg:grid-cols-[1.9fr_1fr]">
        <section className="card p-5" aria-labelledby="chart">
          <h2 id="chart" className="text-lg">Messages in the last 30 days</h2>
          <p className="mt-1 mb-6 text-soft">{total} in total, without spam</p>
          <BarChart days={stats.days} unit="messages" />
        </section>
        <section className="card self-start p-5" aria-labelledby="usage">
          <h2 id="usage" className="text-lg">{plan.name} plan</h2>
          <div className="mt-4 grid gap-5">
            <Meter label="Messages" used={used.messages} limit={plan.messages} />
            <Meter label="Forms" used={used.forms} limit={plan.forms} />
          </div>
          <p className="mt-4 text-sm text-soft">The message count starts again on <When date={nextReset()} />.</p>
        </section>
      </div>

      <section className="card mt-5 overflow-x-auto" tabIndex={0} aria-labelledby="forms">
        <h2 id="forms" className="px-4 pt-4 text-lg">Forms</h2>
        <table className="table mt-1">
          <thead><tr><th>Name</th><th>Unread</th><th>Messages</th><th className="hidden sm:table-cell">Last message</th></tr></thead>
          <tbody>
            {stats.forms.map((form) => (
              <tr key={form.id}>
                <td><Link className="link font-semibold" href={`/app/forms/${form.id}`}>{form.name}</Link></td>
                <td className="num">{form.unread}</td><td className="num">{form.total}</td>
                <td className="hidden sm:table-cell">{form.last ? <When date={form.last} time /> : <span className="text-soft">None yet</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </>
  );
}
