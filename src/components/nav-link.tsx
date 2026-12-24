"use client";

import Link from "./app-link";
import { usePathname } from "next/navigation";

export function NavLink({ href, label, exact }: { href: string; label: string; exact?: boolean }) {
  const path = usePathname();
  const active = exact ? path === href : path.startsWith(href);
  return (
    <Link
      href={href} aria-current={active ? "page" : undefined}
      // On phones the menu is a <details>, which would stay open after a tap.
      onClick={(event) => event.currentTarget.closest("details")?.removeAttribute("open")}
      className={`block rounded-md px-3 py-2.5 md:py-2 ${active ? "bg-ink font-semibold text-white" : "hover:bg-paper"}`}
    >
      {label}
    </Link>
  );
}
