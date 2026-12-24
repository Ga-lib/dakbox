import { and, asc, eq, gt } from "drizzle-orm";
import Link from "@/components/app-link";
import { createInvite, removeMember, renameWorkspace, revokeInvite } from "@/app/actions/workspace";
import { ActionForm, Field, Submit } from "@/components/forms";
import { Badge, PageHead, When } from "@/components/ui";
import { db } from "@/db";
import { invite, member, user as users } from "@/db/schema";
import { PLANS } from "@/lib/plans";
import { requireWorkspace } from "@/lib/session";

export const metadata = { title: "Team" };

export default async function Team() {
  const { user, workspace, isOwner } = await requireWorkspace();
  const [people, invites] = await Promise.all([
    db.select({ id: users.id, name: users.name, email: users.email, role: member.role }).from(member)
      .innerJoin(users, eq(users.id, member.userId)).where(eq(member.workspaceId, workspace.id)).orderBy(asc(member.createdAt)),
    db.select({ id: invite.id, expiresAt: invite.expiresAt }).from(invite)
      .where(and(eq(invite.workspaceId, workspace.id), gt(invite.expiresAt, new Date()))).orderBy(asc(invite.createdAt)),
  ]);
  const plan = PLANS[workspace.plan];
  return (
    <>
      <PageHead title="Team">{people.length} of {plan.seats} {plan.seats === 1 ? "seat" : "seats"} on the {plan.name} plan</PageHead>
      <div className="grid max-w-3xl gap-5">
        <ul className="card divide-y divide-line">
          {people.map((person) => (
            <li key={person.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5">
              <div className="min-w-0"><p className="font-semibold">{person.name}{person.id === user.id && " (you)"}</p>{user.role !== "demo" && <p className="truncate text-soft">{person.email}</p>}</div>
              {person.role === "owner" ? <Badge>Owner</Badge> : (isOwner || person.id === user.id) ? (
                <form action={removeMember}><input type="hidden" name="id" value={person.id} />
                  <Submit className="btn btn-bad btn-small">{person.id === user.id ? "Leave" : "Remove"}<span className="sr-only"> {person.name}</span></Submit>
                </form>
              ) : <Badge>Member</Badge>}
            </li>
          ))}
          {isOwner && invites.map((row) => (
            <li key={row.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5">
              <p>Open invite <span className="text-soft">until <When date={row.expiresAt} /></span></p>
              <form action={revokeInvite}><input type="hidden" name="id" value={row.id} /><Submit className="btn btn-plain btn-small">Cancel invite</Submit></form>
            </li>
          ))}
        </ul>
        {isOwner && (
          <>
            <section className="card p-5">
              <h2 className="text-lg">Invite someone</h2>
              {people.length + invites.length < plan.seats ? (
                <>
                  <p className="mt-1 mb-4 text-soft">You get a link that works once, for 7 days. Send it to one person. Members can read messages and manage forms, but not billing or API keys.</p>
                  <ActionForm action={createInvite}><Submit className="btn btn-main justify-self-start">Create invite link</Submit></ActionForm>
                </>
              ) : <p className="mt-1 text-soft">{plan.seats === 1 ? "The Free plan is for one person." : "All seats are taken."} <Link className="link" href="/app/billing">See the plans</Link></p>}
            </section>
            <section className="card p-5">
              <h2 className="mb-4 text-lg">Workspace</h2>
              <ActionForm action={renameWorkspace}>
                <Field label="Name" name="name" defaultValue={workspace.name} maxLength={80} required />
                <Submit className="btn btn-plain justify-self-start">Save name</Submit>
              </ActionForm>
            </section>
          </>
        )}
      </div>
    </>
  );
}
