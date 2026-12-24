import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { form } from "@/db/schema";
import { ApiError, apiRoute } from "@/lib/api";
import { decodeCursor, listMessages } from "@/lib/messages";

const queryShape = z.object({
  status: z.enum(["new", "read", "spam"]).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(25),
  cursor: z.string().max(200).refine((value) => decodeCursor(value)).optional(),
  search: z.string().trim().max(100).optional(),
});

export const GET = apiRoute<{ id: string }>(async ({ request, workspace, params }) => {
  const [found] = await db.select({ id: form.id }).from(form)
    .where(and(eq(form.id, params.id), eq(form.workspaceId, workspace.id)));
  if (!found) throw new ApiError(404, "form_not_found", "This form is not in your workspace.");
  const input = queryShape.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  if (!input.success) throw new ApiError(400, "invalid_query", "Check status, limit (1 to 100), cursor and search.");
  const { rows, next } = await listMessages({ formId: found.id, hideHeld: true, ...input.data });
  return {
    data: rows.map((row) => ({ id: row.id, status: row.status, fields: row.data, origin: row.origin, created_at: row.createdAt })),
    next_cursor: next,
  };
});
