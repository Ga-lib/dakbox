import Link from "@/components/app-link";
import { createForm } from "@/app/actions/workspace";
import { ActionForm, Field, Submit } from "@/components/forms";
import { Badge, PageHead, When } from "@/components/ui";
import { PLANS } from "@/lib/plans";
import { requireWorkspace } from "@/lib/session";
import { workspaceStats } from "@/lib/stats";

export const metadata = { title: "Forms" };

export default async function Forms() {
  const { workspace } = await requireWorkspace();
  const { forms } = await workspaceStats(workspace.id);
  const plan = PLANS[workspace.plan];
  return (
    <>
      <PageHead title="Forms">{forms.length} of {plan.forms} on the {plan.name} plan</PageHead>
      {forms.length > 0 && (
        <ul className="card divide-y divide-line">
          {forms.map((form) => (
            <li key={form.id} className="relative flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-5 py-4 hover:bg-white">
              <div className="min-w-0">
                <Link className="text-lg font-semibold break-words after:absolute after:inset-0 hover:underline" href={`/app/forms/${form.id}`}>{form.name}</Link>
                <p className="text-soft">{form.total} {form.total === 1 ? "message" : "messages"}{form.last && <>, last on <When date={form.last} /></>}</p>
              </div>
              <div className="flex gap-2">
                {!form.active && <Badge tone="warn">Closed</Badge>}
                {form.unread > 0 && <Badge tone="air">{form.unread} unread</Badge>}
              </div>
            </li>
          ))}
        </ul>
      )}
      <section className="card mt-5 max-w-xl p-5" aria-labelledby="new-form">
        <h2 id="new-form" className="mb-4 text-lg">New form</h2>
        {forms.length >= plan.forms ? (
          <p className="text-soft">You have used all forms of the {plan.name} plan. <Link className="link" href="/app/billing">See the other plans</Link></p>
        ) : (
          <ActionForm action={createForm}>
            <Field label="Name" name="name" maxLength={80} required placeholder="Contact page" hint="Only you and your team see it." />
            <Submit className="btn btn-main justify-self-start">Create form</Submit>
          </ActionForm>
        )}
      </section>
    </>
  );
}
