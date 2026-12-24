import { db } from "@/db";
import { apiKey, user, workspace } from "@/db/schema";
import { newId, newSecret, sha256 } from "@/lib/ids";
import type { PlanId } from "@/lib/plans";
import { createForm, createWorkspace } from "@/lib/workspaces";
import { eq } from "drizzle-orm";

export async function newCustomer(plan: PlanId = "free") {
  const owner = { id: newId("u"), name: "Test Owner" };
  await db.insert(user).values({ ...owner, email: `${owner.id}@example.com` });
  const id = await createWorkspace(owner);
  const [ws] = await db.update(workspace).set({ plan }).where(eq(workspace.id, id)).returning();
  const made = await createForm(id, "Contact", owner);
  if (!made.ok) throw new Error(made.message);
  const key = newSecret("dk");
  await db.insert(apiKey).values({ id: newId("key"), workspaceId: id, name: "Test", prefix: key.slice(0, 9), hash: sha256(key) });
  return { owner, ws, form: made.form, key };
}

export const reload = async (id: string) => (await db.select().from(workspace).where(eq(workspace.id, id)))[0];
