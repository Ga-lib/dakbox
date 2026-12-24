import type { Metadata } from "next";
import Link from "@/components/app-link";
import { Shell } from "@/components/shell";
import { getMemberships, requireWorkspace } from "@/lib/session";

export const metadata: Metadata = { robots: { index: false } };

export default async function AppLayout({ children }: LayoutProps<"/app">) {
  const { user, workspace } = await requireWorkspace();
  const memberships = await getMemberships(user.id);
  const items = [
    { href: "/app", label: "Overview", exact: true }, { href: "/app/forms", label: "Forms" }, { href: "/app/team", label: "Team" },
    { href: "/app/api-keys", label: "API keys" }, { href: "/app/billing", label: "Plan and billing" }, { href: "/app/account", label: "Account" },
    ...(user.role === "user" ? [] : [{ href: "/admin", label: "Admin dashboard" }]),
  ];
  return (
    <Shell
      items={items} user={user} currentId={workspace.id}
      workspaces={memberships.map((m) => ({ id: m.workspace.id, name: m.workspace.name }))}
      note={user.role === "demo" && (
        <p className="bg-ink px-4 py-2 text-center text-white md:px-8">
          This demo is yours alone and is deleted after a day. <Link className="underline underline-offset-3" href="/admin">See the admin side</Link>
        </p>
      )}
    >
      {children}
    </Shell>
  );
}
