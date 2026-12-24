import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { submission } from "@/db/schema";
import { ApiError, apiRoute } from "@/lib/api";

const mine = (id: string, workspaceId: string) =>
  and(eq(submission.id, id), eq(submission.workspaceId, workspaceId), eq(submission.held, false));
const NOT_FOUND = new ApiError(404, "message_not_found", "This message is not in your workspace.");

export const PATCH = apiRoute<{ id: string }>(async ({ request, workspace, params }) => {
  const input = z.object({ status: z.enum(["new", "read", "spam"]) }).safeParse(await request.json().catch(() => null));
  if (!input.success) throw new ApiError(400, "invalid_body", "Send JSON with status: new, read or spam.");
  const [row] = await db.update(submission).set(input.data).where(mine(params.id, workspace.id)).returning();
  if (!row) throw NOT_FOUND;
  return { id: row.id, status: row.status, fields: row.data, origin: row.origin, created_at: row.createdAt };
});

export const DELETE = apiRoute<{ id: string }>(async ({ workspace, params }) => {
  const gone = await db.delete(submission).where(mine(params.id, workspace.id)).returning({ id: submission.id });
  if (!gone.length) throw NOT_FOUND;
});
