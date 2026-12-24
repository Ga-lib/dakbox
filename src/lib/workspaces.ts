import "server-only";
import { and, count, eq, gt, sql } from "drizzle-orm";
import { db, type Db, type Tx } from "@/db";
import { form, invite, member, usage, user, workspace } from "@/db/schema";
import { audit } from "./audit";
import { newId, newSecret, sha256 } from "./ids";
import { hardLimit, PLANS, usagePeriod, type Plan } from "./plans";

export type Workspace = typeof workspace.$inferSelect;
type Actor = { id: string; name: string };

export async function createWorkspace(owner: Actor, options: { name?: string; isDemo?: boolean } = {}) {
  const id = newId("ws");
  const name = options.name ?? `${owner.name.trim().split(/\s+/)[0].slice(0, 40)}'s workspace`;
  await db.transaction(async (tx) => {
    await tx.insert(workspace).values({ id, name, ownerId: owner.id, isDemo: options.isDemo ?? false });
    await tx.insert(member).values({ workspaceId: id, userId: owner.id, role: "owner" });
  });
  return id;
}

/** Locks the workspace row, so two requests at once cannot both pass a limit check. */
export async function lockWorkspace(tx: Tx, id: string): Promise<Workspace> {
  const [row] = await tx.select().from(workspace).where(eq(workspace.id, id)).for("update");
  return row;
}

export async function createForm(workspaceId: string, name: string, actor: Actor | null) {
  return db.transaction(async (tx) => {
    const ws = await lockWorkspace(tx, workspaceId);
    const [{ n }] = await tx.select({ n: count() }).from(form).where(eq(form.workspaceId, workspaceId));
    const plan = PLANS[ws.plan];
    if (n >= plan.forms) {
      return { ok: false as const, message: `The ${plan.name} plan includes ${plan.forms} forms. Upgrade to add more.` };
    }
    const [created] = await tx.insert(form)
      .values({ id: newId("f", 12), workspaceId, name, webhookSecret: newSecret("whsec") }).returning();
    await audit({ actor, workspaceId, action: "form.created", detail: name }, tx);
    return { ok: true as const, form: created };
  });
}

export async function getUsage(ws: Workspace) {
  const [[used], [forms], [seats]] = await Promise.all([
    db.select({ n: usage.count }).from(usage).where(and(eq(usage.workspaceId, ws.id), eq(usage.period, usagePeriod()))),
    db.select({ n: count() }).from(form).where(eq(form.workspaceId, ws.id)),
    db.select({ n: count() }).from(member).where(eq(member.workspaceId, ws.id)),
  ]);
  return { messages: used?.n ?? 0, forms: forms.n, seats: seats.n };
}

export async function createInvite(workspaceId: string, actor: Actor) {
  return db.transaction(async (tx) => {
    const ws = await lockWorkspace(tx, workspaceId);
    const plan = PLANS[ws.plan];
    const [{ people }] = await tx.select({ people: count() }).from(member).where(eq(member.workspaceId, workspaceId));
    const [{ open }] = await tx.select({ open: count() }).from(invite)
      .where(and(eq(invite.workspaceId, workspaceId), gt(invite.expiresAt, new Date())));
    if (people + open >= plan.seats) {
      return {
        ok: false as const,
        message: plan.seats === 1
          ? "The Free plan is for one person. Upgrade to invite your team."
          : `All ${plan.seats} seats of the ${plan.name} plan are taken, counting open invites.`,
      };
    }
    const token = newSecret("inv");
    await tx.insert(invite).values({
      id: newId("inv"), workspaceId, tokenHash: sha256(token), createdBy: actor.id,
      expiresAt: new Date(Date.now() + 7 * 86_400_000),
    });
    await audit({ actor, workspaceId, action: "invite.created" }, tx);
    return { ok: true as const, token };
  });
}

export async function findInvite(token: string) {
  const [row] = await db
    .select({ id: invite.id, workspaceId: invite.workspaceId, workspaceName: workspace.name, invitedBy: user.name })
    .from(invite)
    .innerJoin(workspace, eq(workspace.id, invite.workspaceId))
    .innerJoin(user, eq(user.id, invite.createdBy))
    .where(and(eq(invite.tokenHash, sha256(token)), gt(invite.expiresAt, new Date())));
  return row;
}

export async function acceptInvite(token: string, actor: Actor) {
  const found = await findInvite(token);
  if (!found) return { ok: false as const, message: "This invite has expired or was already used." };
  return db.transaction(async (tx) => {
    const ws = await lockWorkspace(tx, found.workspaceId);
    const plan = PLANS[ws.plan];
    const [{ people }] = await tx.select({ people: count() }).from(member).where(eq(member.workspaceId, ws.id));
    if (people >= plan.seats) return { ok: false as const, message: "This workspace has no free seats. Ask its owner to upgrade." };
    // Deleting the invite is what claims it: only one request gets the row back.
    const claimed = await tx.delete(invite).where(eq(invite.id, found.id)).returning({ id: invite.id });
    if (!claimed.length) return { ok: false as const, message: "This invite was already used." };
    await tx.insert(member).values({ workspaceId: ws.id, userId: actor.id, role: "member" }).onConflictDoNothing();
    await audit({ actor, workspaceId: ws.id, action: "member.joined", detail: actor.name }, tx);
    return { ok: true as const, workspaceId: ws.id };
  });
}

/**
 * Adds one message to this month's count and text size, unless that would pass a limit.
 * Returns the new count, or null. Spam uses storage but does not count as a message.
 */
export async function countMessage(
  tx: Db | Tx, workspaceId: string, message: { bytes: number; spam?: boolean }, plan: Plan,
): Promise<number | null> {
  const step = message.spam ? 0 : 1;
  const [row] = await tx.insert(usage).values({ workspaceId, period: usagePeriod(), count: step, bytes: message.bytes })
    .onConflictDoUpdate({
      target: [usage.workspaceId, usage.period],
      set: { count: sql`${usage.count} + ${step}::int`, bytes: sql`${usage.bytes} + ${message.bytes}::int` },
      setWhere: sql`${usage.count} + ${step}::int <= ${hardLimit(plan)}::int
        and ${usage.bytes} + ${message.bytes}::int <= ${plan.storageMb * 1024 * 1024}::int`,
    })
    .returning({ count: usage.count });
  return row?.count ?? null;
}
