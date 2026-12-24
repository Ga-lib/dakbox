import "server-only";
import { sql } from "drizzle-orm";
import { query } from "@/db";
import { hitCounter } from "@/db/schema";

/** Fixed-window counter in PostgreSQL. One statement, so parallel requests cannot slip past it. */
export async function hit(key: string, max: number, windowSeconds: number) {
  const windowMs = windowSeconds * 1000;
  const start = new Date(Math.floor(Date.now() / windowMs) * windowMs);
  const [row] = await query<{ count: number }>(sql`
    insert into ${hitCounter} (key, window_start, count) values (${key}, ${start.toISOString()}, 1)
    on conflict (key, window_start) do update set count = ${hitCounter}.count + 1
    returning count`);
  const count = Number(row.count);
  return {
    ok: count <= max,
    limit: max,
    remaining: Math.max(0, max - count),
    resetSeconds: Math.ceil((start.getTime() + windowMs - Date.now()) / 1000),
  };
}

/** Client address. Render's edge sets cf-connecting-ip itself, so visitors cannot fake it there. */
export function clientIp(headers: Headers) {
  return headers.get("cf-connecting-ip") ?? headers.get("x-forwarded-for")?.split(",").at(-1)?.trim() ?? "local";
}
