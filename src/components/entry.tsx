import Link from "next/link";
import type { ReactNode } from "react";
import { Logo } from "./ui";

/** The small centred page used for signing in, invites and checkout. */
export function Entry({ title, intro, children, below }: { title: string; intro?: ReactNode; children?: ReactNode; below?: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col">
      <div className="airmail h-2" />
      <main className="mx-auto w-full max-w-md px-4 py-10">
        <Link href="/" className="inline-block"><Logo /></Link>
        <h1 className="mt-8 text-3xl" style={{ fontStretch: "110%", letterSpacing: "-0.015em" }}>{title}</h1>
        {intro && <div className="mt-2 text-soft">{intro}</div>}
        {children && <div className="card mt-6 p-5">{children}</div>}
        {below && <div className="mt-5 text-soft">{below}</div>}
      </main>
    </div>
  );
}
