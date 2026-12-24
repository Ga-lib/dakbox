import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { form } from "@/db/schema";
import { ApiError, apiRoute } from "@/lib/api";
import { appUrl } from "@/lib/env";
import { createForm } from "@/lib/workspaces";

const view = (row: typeof form.$inferSelect) => ({
  id: row.id, name: row.name, active: row.active, endpoint: `${appUrl}/f/${row.id}`, created_at: row.createdAt,
});

export const GET = apiRoute(async ({ workspace }) => {
  const rows = await db.select().from(form).where(eq(form.workspaceId, workspace.id)).orderBy(form.createdAt);
  return { data: rows.map(view) };
});

export const POST = apiRoute(async ({ request, workspace }) => {
  const input = z.object({ name: z.string().trim().min(1).max(80) }).safeParse(await request.json().catch(() => null));
  if (!input.success) throw new ApiError(400, "invalid_body", "Send JSON with a name of 1 to 80 characters.");
  const result = await createForm(workspace.id, input.data.name, null);
  if (!result.ok) throw new ApiError(402, "plan_limit", result.message);
  return view(result.form);
}, 201);
