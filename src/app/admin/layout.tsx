import type { Metadata } from "next";
import { Shell } from "@/components/shell";
import { requireAdminView } from "@/lib/session";

export const metadata: Metadata = { robots: { index: false }, title: { default: "Admin", template: "%s | Dakbox admin" } };

export default async function AdminLayout({ children }: LayoutProps<"/admin">) {
  const { user, sample } = await requireAdminView();
  return (
    <Shell
      user={user}
      items={[
        { href: "/admin", label: "Business", exact: true }, { href: "/admin/workspaces", label: "Workspaces" },
        { href: "/admin/users", label: "Users" }, { href: "/admin/activity", label: "Activity" }, { href: "/app", label: "Back to the inbox", exact: true },
      ]}
      note={sample && <p className="bg-ink px-4 py-2 text-center text-white md:px-8">You are looking at made-up sample customers. Real accounts are never shown in the demo.</p>}
    >
      {children}
    </Shell>
  );
}
