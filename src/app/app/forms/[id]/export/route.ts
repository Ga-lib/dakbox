import { and, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { form, submission } from "@/db/schema";
import { toCsv } from "@/lib/csv";
import { requireWorkspace } from "@/lib/session";

export async function GET(_: Request, { params }: RouteContext<"/app/forms/[id]/export">) {
  const { workspace } = await requireWorkspace();
  const [found] = await db.select().from(form)
    .where(and(eq(form.id, (await params).id), eq(form.workspaceId, workspace.id)));
  if (!found) return new Response("Form not found", { status: 404 });
  const rows = await db.select().from(submission)
    .where(and(eq(submission.formId, found.id), eq(submission.held, false)))
    .orderBy(desc(submission.createdAt)).limit(10_000);
  const file = found.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "messages";
  return new Response(toCsv(rows), {
    headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="${file}.csv"`, "cache-control": "no-store" },
  });
}
