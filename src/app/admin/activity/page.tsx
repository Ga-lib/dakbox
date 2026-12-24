import { PageHead, When } from "@/components/ui";
import { requireAdminView } from "@/lib/session";
import { adminActivity } from "@/lib/stats";

export const metadata = { title: "Activity" };

const ACTIONS: Record<string, string> = {
  "form.created": "Form created", "form.updated": "Form changed", "form.deleted": "Form deleted", "invite.created": "Invite created",
  "member.joined": "Person joined", "member.removed": "Person left or was removed", "key.created": "API key created", "key.deleted": "API key deleted",
  "plan.changed": "Plan changed", "user.suspended": "User suspended", "user.restored": "User restored", "admin.claimed": "Admin set up",
  "invoice.paid": "Invoice paid", "invoice.failed": "Payment failed", "subscription.changed": "Subscription changed",
};

type Row = { id: string; when: Date; action: string; detail: string; who: string | null };

function List({ title, intro, rows }: { title: string; intro: string; rows: Row[] }) {
  return (
    <section className="card overflow-hidden"><h2 className="px-5 pt-5 text-lg">{title}</h2><p className="mt-1 px-5 text-soft">{intro}</p>
      <ul className="mt-3 divide-y divide-line">
        {rows.map((row) => (
          <li key={row.id} className="flex justify-between gap-4 px-5 py-2.5">
            <div className="min-w-0"><p className="break-words"><span className="font-semibold">{ACTIONS[row.action] ?? row.action}</span>{row.detail && `: ${row.detail}`}</p>{row.who && <p className="truncate text-sm text-soft">{row.who}</p>}</div>
            <span className="shrink-0 text-sm text-soft"><When date={row.when} time /></span>
          </li>
        ))}
        {!rows.length && <li className="px-5 py-6 text-soft">Nothing yet.</li>}
      </ul>
    </section>
  );
}

export default async function Activity() {
  const { sample } = await requireAdminView();
  const { events, logs } = await adminActivity(sample);
  return (
    <>
      <PageHead title="Activity" />
      <div className="grid items-start gap-5 lg:grid-cols-2">
        <List title="Payment events" intro="The last 50 from the payment provider." rows={events.map(({ event, name }) => ({ id: event.id, when: event.createdAt, action: event.type, detail: event.summary, who: name }))} />
        <List title="Audit log" intro="The last 50 changes and who made them." rows={logs.map(({ log, name }) => ({ id: log.id, when: log.createdAt, action: log.action, detail: log.detail, who: name && name !== log.actorName ? `${log.actorName}, ${name}` : log.actorName }))} />
      </div>
    </>
  );
}
