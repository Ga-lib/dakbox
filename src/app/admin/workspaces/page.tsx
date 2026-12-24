import Link from "@/components/app-link";
import { AdminSearch, readListQuery } from "@/components/admin-search";
import { Badge, PageHead, Pager, When } from "@/components/ui";
import { PLANS } from "@/lib/plans";
import { requireAdminView } from "@/lib/session";
import { adminWorkspaces } from "@/lib/stats";

export const metadata = { title: "Workspaces" };

export default async function AdminWorkspaces({ searchParams }: PageProps<"/admin/workspaces">) {
  const { sample } = await requireAdminView();
  const query = await searchParams;
  const { search, page, href } = readListQuery(query);
  const { rows, hasMore } = await adminWorkspaces(sample, search, page, 20, Boolean(query.near));
  return (
    <>
      <PageHead title="Workspaces">{query.near && <>Only those at 80% or more of their limit. <Link className="link" href="/admin/workspaces">Show all</Link></>}</PageHead>
      <AdminSearch search={search} label="Search by name or owner's email" />
      <div className="card overflow-x-auto" tabIndex={0} role="region" aria-label="Workspaces">
        <table className="table"><thead><tr><th>Workspace</th><th>Plan</th><th>Messages this month</th><th>Joined</th></tr></thead>
          <tbody>{rows.map((row) => (
            <tr key={row.id}>
              <td className="min-w-44"><p className="font-semibold">{row.name}</p><p className="text-soft">{row.ownerEmail}</p></td>
              <td><span className="flex flex-wrap items-center gap-2">{PLANS[row.plan].name}{row.status === "past_due" ? <Badge tone="bad">Payment failed</Badge> : row.cancelAtPeriodEnd && row.status === "active" ? <Badge tone="warn">Ending</Badge> : null}</span></td>
              <td className="num whitespace-nowrap">{row.used.toLocaleString("en")} of {PLANS[row.plan].messages.toLocaleString("en")} {row.share >= 0.8 && <Badge tone={row.share >= 1 ? "bad" : "warn"}>{Math.round(row.share * 100)}%</Badge>}</td>
              <td><When date={row.createdAt} /></td>
            </tr>
          ))}</tbody>
        </table>
        {!rows.length && <p className="px-5 py-8 text-center text-soft">{search ? "No workspace matches this search." : "No workspaces yet."}</p>}
      </div>
      <Pager page={page} hasMore={hasMore} href={href} />
    </>
  );
}
