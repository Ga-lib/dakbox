import Link from "next/link";
import type { ReactNode } from "react";
import { signOut, startDemo } from "@/app/actions/auth";
import { switchWorkspace } from "@/app/actions/workspace";
import { NavLink } from "./nav-link";
import { Logo } from "./ui";
import { ActionForm, Submit } from "./forms";

type Item = { href: string; label: string; exact?: boolean };

/** The frame around the app and the admin pages: a side list on wide screens, a menu on phones. */
export function Shell({ items, user, workspaces, currentId, note, children }: {
  items: Item[]; user: { name: string; email: string; role: string };
  workspaces?: { id: string; name: string }[]; currentId?: string; note?: ReactNode; children: ReactNode;
}) {
  const nav = (
    <>
      {workspaces && workspaces.length > 1 && (
        <form action={switchWorkspace} className="mb-4 flex gap-2 px-1">
          <label className="sr-only" htmlFor="workspace-choice">Workspace</label>
          <select id="workspace-choice" name="workspace" defaultValue={currentId} className="field min-w-0 flex-1 py-1">
            {workspaces.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
          </select>
          <Submit className="btn btn-plain px-3">Open</Submit>
        </form>
      )}
      <ul className="grid gap-0.5">
        {items.map((item) => <li key={item.href}><NavLink {...item} /></li>)}
      </ul>
      <div className="mt-6 border-t border-line pt-4 pl-3 md:mt-auto">
        <p className="truncate font-semibold">{user.name}</p>
        {user.role !== "demo" && <p className="truncate text-sm text-soft">{user.email}</p>}
        <form action={signOut}><button className="link mt-1 py-1.5 text-sm">{user.role === "demo" ? "Leave the demo" : "Sign out"}</button></form>
      </div>
    </>
  );
  const current = workspaces?.find((w) => w.id === currentId);
  return (
    <div className="md:grid md:min-h-dvh md:grid-cols-[15.5rem_minmax(0,1fr)]">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:bg-white focus:p-3">Skip to content</a>
      <header className="sticky top-0 z-30 border-b border-line bg-card md:hidden">
        <details className="group">
          <summary className="flex min-h-14 items-center justify-between px-4">
            <Logo />
            <span className="btn btn-plain btn-small">Menu</span>
          </summary>
          <nav aria-label="Main" className="border-t border-line px-3 py-4">{nav}</nav>
        </details>
      </header>
      <aside className="sticky top-0 hidden h-dvh flex-col border-r border-line bg-card px-3 py-5 md:flex">
        <Link href="/" className="mb-6 px-3"><Logo /></Link>
        {workspaces?.length === 1 && <p className="mb-3 truncate px-3 font-semibold">{current?.name}</p>}
        <nav aria-label="Main" className="flex min-h-0 flex-1 flex-col overflow-y-auto">{nav}</nav>
      </aside>
      <div className="min-w-0">
        {note}
        <main id="main" className="mx-auto max-w-6xl px-4 py-7 md:px-8 md:py-9">{children}</main>
      </div>
    </div>
  );
}

export function SiteHeader({ signedIn }: { signedIn: boolean }) {
  return (
    <header className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-4 md:px-8">
      <Link href="/"><Logo /></Link>
      <nav aria-label="Main" className="flex items-center gap-1 sm:gap-3">
        <Link className="hidden px-2 py-2 font-medium hover:underline sm:block" href="/#plans">Plans</Link>
        <Link className="px-2 py-2 font-medium hover:underline" href="/docs">Docs</Link>
        {signedIn
          ? <Link className="btn btn-plain btn-small" href="/app">Open inbox</Link>
          : <Link className="btn btn-plain btn-small" href="/login">Sign in</Link>}
      </nav>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="mt-20">
      <div className="airmail h-2" />
      <div className="mx-auto flex max-w-6xl flex-wrap justify-between gap-x-8 gap-y-3 px-4 py-8 text-soft md:px-8">
        <p>Dakbox is a portfolio project by Wakib Jahan Galib. Payments run in test mode.</p>
        <nav aria-label="Footer" className="flex flex-wrap gap-x-5">
          <Link className="link" href="/docs">Docs</Link>
          <Link className="link" href="/privacy">Privacy</Link>
          <a className="link" href="https://github.com/Ga-lib/dakbox">Source code</a>
        </nav>
      </div>
    </footer>
  );
}

export function DemoButton({ className = "btn btn-plain", children = "Try the demo" }: { className?: string; children?: ReactNode }) {
  return <ActionForm action={startDemo} className="grid gap-2"><Submit className={className}>{children}</Submit></ActionForm>;
}
