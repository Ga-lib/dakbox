import { sql } from "drizzle-orm";
import { query, usesEmbeddedDb } from "@/db";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await query(sql`select 1`);
    return Response.json({ status: "ok", database: usesEmbeddedDb ? "embedded" : "postgresql" });
  } catch {
    return Response.json({ status: "error" }, { status: 503 });
  }
}
