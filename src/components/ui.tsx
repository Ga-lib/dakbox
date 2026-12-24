import Link from "./app-link";
import type { ReactNode } from "react";

export function Logo({ light = false }: { light?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2 text-xl font-bold" style={{ fontStretch: "112%", letterSpacing: "-0.02em" }}>
      <svg viewBox="0 0 24 26" width="22" height="24" aria-hidden="true">
        <path d="M1 11a11 10 0 0 1 22 0v14H1z" fill={light ? "#fff" : "#cc1f1a"} />
        <rect x="5.5" y="10" width="13" height="4" rx="2" fill="#14213a" />
      </svg>
      Dakbox
    </span>
  );
}

export function PageHead({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        <h1 className="text-3xl break-words" style={{ fontStretch: "108%", letterSpacing: "-0.015em" }}>{title}</h1>
        {children && <div className="mt-1.5 max-w-[60ch] text-soft">{children}</div>}
      </div>
      {action}
    </div>
  );
}

const TONES = {
  plain: "bg-[#e6eaf0] text-ink", good: "bg-[#dcefe4] text-good", warn: "bg-[#fbeccf] text-warn",
  bad: "bg-[#f7dfe4] text-bad", air: "bg-[#dfe9f6] text-air",
};

export function Badge({ tone = "plain", children }: { tone?: keyof typeof TONES; children: ReactNode }) {
  return <span className={`inline-block rounded px-2 py-0.5 text-sm font-semibold whitespace-nowrap ${TONES[tone]}`}>{children}</span>;
}

export function Notice({ tone, children }: { tone: "good" | "warn" | "bad" | "air"; children: ReactNode }) {
  return <div role="status" className={`mb-5 rounded-lg px-4 py-3 ${TONES[tone]}`}>{children}</div>;
}

export function Meter({ label, used, limit }: { label: string; used: number; limit: number }) {
  const share = Math.min(1, used / limit);
  const state = used > limit ? "bg-bad" : share >= 0.8 ? "bg-[#c77700]" : "bg-air";
  return (
    <div>
      <div className="mb-1.5 flex justify-between gap-3">
        <span>{label}</span>
        <span className="num font-semibold">{used.toLocaleString("en")} of {limit.toLocaleString("en")}</span>
      </div>
      <div
        role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={limit} aria-valuenow={Math.min(used, limit)}
        className="h-2.5 overflow-hidden rounded-full bg-[#e1e6ed]"
      >
        <div className={`h-full rounded-full ${state}`} style={{ width: `${share * 100}%` }} />
      </div>
    </div>
  );
}

export function Empty({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="card px-6 py-12 text-center">
      <h2 className="text-xl">{title}</h2>
      <div className="mx-auto mt-2 max-w-[46ch] text-soft">{children}</div>
    </div>
  );
}

/** Dates use UTC everywhere, the same as the usage period. */
export function When({ date, time = false }: { date: Date | string; time?: boolean }) {
  const value = new Date(date);
  const text = value.toLocaleString("en-GB", {
    day: "numeric", month: "short", timeZone: "UTC",
    ...(value.getUTCFullYear() !== new Date().getUTCFullYear() ? { year: "numeric" } : {}),
    ...(time ? { hour: "2-digit", minute: "2-digit" } : {}),
  });
  return <time dateTime={value.toISOString()} title={value.toUTCString()} className="num whitespace-nowrap">{text}</time>;
}

export function Pager({ page, hasMore, href }: { page: number; hasMore: boolean; href: (page: number) => string }) {
  if (page === 1 && !hasMore) return null;
  return (
    <nav aria-label="Pages" className="mt-4 flex items-center gap-3">
      {page > 1 && <Link className="btn btn-plain btn-small" href={href(page - 1)}>Newer</Link>}
      {hasMore && <Link className="btn btn-plain btn-small" href={href(page + 1)}>Older</Link>}
      <span className="text-soft">Page {page}</span>
    </nav>
  );
}
