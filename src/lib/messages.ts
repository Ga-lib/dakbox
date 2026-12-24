import "server-only";
import { and, desc, eq, ne, sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { submission } from "@/db/schema";

export type MessageStatus = "new" | "read" | "spam";
export type Message = typeof submission.$inferSelect;

const encodeCursor = (row: Message) => Buffer.from(`${row.createdAt.toISOString()}|${row.id}`).toString("base64url");

export function decodeCursor(cursor: string) {
  const [date, id] = Buffer.from(cursor, "base64url").toString("utf8").split("|");
  return id && !Number.isNaN(Date.parse(date)) ? { date, id } : null;
}

/** Newest first. The cursor is the last row seen, so new arrivals never shift the pages. */
export async function listMessages(options: {
  formId: string; status?: MessageStatus; search?: string; cursor?: string | null; limit: number; hideHeld?: boolean;
}) {
  const filters: (SQL | undefined)[] = [
    eq(submission.formId, options.formId),
    options.status ? eq(submission.status, options.status) : ne(submission.status, "spam"),
    options.hideHeld ? eq(submission.held, false) : undefined,
  ];
  if (options.search) {
    const pattern = `%${options.search.replace(/[\\%_]/g, "\\$&")}%`;
    // Searches the values only, and never reveals what a locked message says.
    filters.push(sql`not ${submission.held} and exists (select 1 from jsonb_each_text(${submission.data}) f where f.value ilike ${pattern})`);
  }
  const after = options.cursor ? decodeCursor(options.cursor) : null;
  if (after) filters.push(sql`(${submission.createdAt}, ${submission.id}) < (${after.date}::timestamptz, ${after.id})`);

  const rows = await db.select().from(submission).where(and(...filters))
    .orderBy(desc(submission.createdAt), desc(submission.id)).limit(options.limit + 1);
  const page = rows.slice(0, options.limit);
  return { rows: page, next: rows.length > options.limit ? encodeCursor(page[page.length - 1]) : null };
}
