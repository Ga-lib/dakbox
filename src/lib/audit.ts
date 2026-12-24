import "server-only";
import { db, type Db, type Tx } from "@/db";
import { auditLog } from "@/db/schema";
import { newId } from "./ids";

type Entry = { actor: { id: string; name: string } | null; workspaceId?: string | null; action: string; detail?: string };

export async function audit({ actor, workspaceId, action, detail }: Entry, on: Db | Tx = db) {
  await on.insert(auditLog).values({
    id: newId("log"), actorId: actor?.id, actorName: actor?.name ?? "System", workspaceId, action, detail: detail ?? "",
  });
}
