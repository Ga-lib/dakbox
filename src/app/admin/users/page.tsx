import { setSuspended } from "@/app/actions/workspace";
import { AdminSearch, readListQuery } from "@/components/admin-search";
import { Submit } from "@/components/forms";
import { Badge, PageHead, Pager, When } from "@/components/ui";
import { requireAdminView } from "@/lib/session";
import { adminUsers } from "@/lib/stats";

export const metadata = { title: "Users" };

export default async function AdminUsers({ searchParams }: PageProps<"/admin/users">) {
  const { user: me, canEdit, sample } = await requireAdminView();
  const { search, page, href } = readListQuery(await searchParams);
  const { rows, hasMore } = await adminUsers(sample, search, page, 20);
  return (
    <>
      <PageHead title="Users">{canEdit ? "A suspended user is signed out everywhere and cannot sign in. Their forms keep working." : "In the demo you can look, but the suspend button is off."}</PageHead>
      <AdminSearch search={search} label="Search by name or email" />
      <div className="card overflow-x-auto" tabIndex={0} role="region" aria-label="Users">
        <table className="table"><thead><tr><th>User</th><th>Status</th><th>Joined</th><th><span className="sr-only">Actions</span></th></tr></thead>
          <tbody>{rows.map((row) => (
            <tr key={row.id}>
              <td className="min-w-44"><p className="font-semibold">{row.name}</p><p className="text-soft">{row.email}</p></td>
              <td>{row.suspendedAt ? <Badge tone="bad">Suspended</Badge> : row.role === "admin" ? <Badge tone="air">Admin</Badge> : <Badge tone="good">Active</Badge>}</td>
              <td><When date={row.createdAt} /></td>
              <td className="text-right">
                {row.id !== me.id && (
                  <form action={setSuspended}>
                    <input type="hidden" name="id" value={row.id} /><input type="hidden" name="suspend" value={row.suspendedAt ? "0" : "1"} />
                    <Submit disabled={!canEdit} className={`btn btn-small ${row.suspendedAt ? "btn-plain" : "btn-bad"}`}>{row.suspendedAt ? "Restore" : "Suspend"}<span className="sr-only"> {row.name}</span></Submit>
                  </form>
                )}
              </td>
            </tr>
          ))}</tbody>
        </table>
        {!rows.length && <p className="px-5 py-8 text-center text-soft">{search ? "No user matches this search." : "No users yet."}</p>}
      </div>
      <Pager page={page} hasMore={hasMore} href={href} />
    </>
  );
}
