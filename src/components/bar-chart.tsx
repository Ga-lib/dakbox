"use client";

import { useState } from "react";

type Day = { day: string; count: number };
const label = (day: string) => new Date(`${day}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

/** One value per day. Hover, tap or use the arrow keys to read a bar; the table holds the same numbers. */
export function BarChart({ days, unit, height = 180 }: { days: Day[]; unit: string; height?: number }) {
  const [active, setActive] = useState<number | null>(null);
  const max = Math.max(4, ...days.map((d) => d.count));
  const step = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000, 5000, 10000].find((s) => max / s <= 4) ?? Math.ceil(max / 4);
  const top = Math.ceil(max / step) * step;
  const ticks = Array.from({ length: top / step + 1 }, (_, i) => i * step);
  const total = days.reduce((sum, d) => sum + d.count, 0);
  const move = (by: number) => setActive((i) => Math.min(days.length - 1, Math.max(0, (i ?? days.length - 1) + by)));

  return (
    <figure>
      <div
        className="relative ml-8" style={{ height }} tabIndex={0} role="img"
        aria-label={`${total} ${unit} in ${days.length} days. The table below has each day.`}
        onKeyDown={(e) => {
          if (e.key === "ArrowLeft") { e.preventDefault(); move(-1); }
          if (e.key === "ArrowRight") { e.preventDefault(); move(1); }
        }}
        onBlur={() => setActive(null)} onPointerLeave={() => setActive(null)}
      >
        {ticks.map((tick) => (
          <div key={tick} className="absolute inset-x-0 border-t border-[#e4e9ef]" style={{ bottom: `${(tick / top) * 100}%` }}>
            <span className="num absolute -top-2.5 -left-8 w-6 text-right text-xs text-soft">{tick}</span>
          </div>
        ))}
        <div className="absolute inset-0 flex items-end gap-[2px]">
          {days.map((d, i) => (
            <div key={d.day} className="flex h-full max-w-6 flex-1 items-end" onPointerEnter={() => setActive(i)} onPointerDown={() => setActive(i)}>
              <div
                className={`w-full rounded-t ${active === i ? "bg-ink" : "bg-air"}`}
                style={{ height: `${(d.count / top) * 100}%`, minHeight: d.count ? 3 : 0 }}
              />
            </div>
          ))}
        </div>
        {active !== null && (
          <div
            className="pointer-events-none absolute -top-2 z-10 rounded-md bg-ink px-2.5 py-1.5 text-sm whitespace-nowrap text-white"
            style={{ left: `${((active + 0.5) / days.length) * 100}%`, transform: `translateX(-${((active + 0.5) / days.length) * 100}%)` }}
          >
            <strong className="num">{days[active].count}</strong> {unit}, {label(days[active].day)}
          </div>
        )}
      </div>
      <div className="mt-2 ml-8 flex justify-between text-xs text-soft">
        <span>{label(days[0].day)}</span>
        <span>{label(days[Math.floor(days.length / 2)].day)}</span>
        <span>{label(days[days.length - 1].day)}</span>
      </div>
      <details className="mt-3 text-sm">
        <summary className="link inline">Show as a table</summary>
        <div className="mt-2 max-h-56 overflow-auto rounded border border-line">
          <table className="table"><thead><tr><th>Day</th><th>{unit[0].toUpperCase() + unit.slice(1)}</th></tr></thead>
            <tbody>{days.toReversed().map((d) => <tr key={d.day}><td>{label(d.day)}</td><td className="num">{d.count}</td></tr>)}</tbody>
          </table>
        </div>
      </details>
    </figure>
  );
}
