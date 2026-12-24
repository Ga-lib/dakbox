"use server";

import { and, count, eq, inArray, isNull } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { apiKey, form, invite, member, session, submission, user, workspace } from "@/db/schema";
import { audit } from "@/lib/audit";
import { changeStripePlan, openStripePortal, startStripeCheckout, stripeEnabled } from "@/lib/billing/stripe";
import {
  findCheckout, getSubscription, payCheckout, setSandboxCancel, simulateRenewal, startSandboxCheckout,
} from "@/lib/billing/sandbox";
import { appUrl } from "@/lib/env";
import { newId, newSecret, sha256 } from "@/lib/ids";
import { hit } from "@/lib/limits";
import { isPaidPlan, PLANS } from "@/lib/plans";
import { isMember, requireAdminView, requireUser, requireWorkspace, WORKSPACE_COOKIE } from "@/lib/session";
import { deliverWebhook, parseWebhookUrl } from "@/lib/webhooks";
import * as workspaces from "@/lib/workspaces";
import { firstIssue, nameField, type ActionResult } from "./result";

const OWNER_ONLY: ActionResult = { error: "Only the workspace owner can do this." };

async function useWorkspace(id: string) {
  (await cookies()).set(WORKSPACE_COOKIE, id, {
    httpOnly: true, sameSite: "lax", secure: appUrl.startsWith("https"), path: "/", maxAge: 60 * 60 * 24 * 365,
  });
}

/* ---------- Workspace and team ---------- */

export async function switchWorkspace(data: FormData) {
  const current = await requireUser();
  const id = String(data.get("workspace"));
  if (await isMember(current.id, id)) await useWorkspace(id);
  redirect("/app");
}

export async function renameWorkspace(_: ActionResult, data: FormData): Promise<ActionResult> {
  const { workspace: ws, isOwner } = await requireWorkspace();
  if (!isOwner) return OWNER_ONLY;
  const input = z.object({ name: nameField("a workspace name") }).safeParse(Object.fromEntries(data));
  if (!input.success) return firstIssue(input.error);
  await db.update(workspace).set({ name: input.data.name }).where(eq(workspace.id, ws.id));
  revalidatePath("/app", "layout");
  return { ok: "Workspace name saved." };
}

export async function createInvite(): Promise<ActionResult> {
  const { user: actor, workspace: ws, isOwner } = await requireWorkspace();
  if (!isOwner) return OWNER_ONLY;
  const result = await workspaces.createInvite(ws.id, actor);
  if (!result.ok) return { error: result.message };
  revalidatePath("/app/team");
  return { ok: "Invite link created. Copy it now, it is shown only once.", secret: `${appUrl}/invite/${result.token}` };
}

export async function revokeInvite(data: FormData) {
  const { workspace: ws, isOwner } = await requireWorkspace();
  if (!isOwner) return;
  await db.delete(invite).where(and(eq(invite.id, String(data.get("id"))), eq(invite.workspaceId, ws.id)));
  revalidatePath("/app/team");
}

export async function acceptInvite(_: ActionResult, data: FormData): Promise<ActionResult> {
  const current = await requireUser();
  const result = await workspaces.acceptInvite(String(data.get("token")), current);
  if (!result.ok) return { error: result.message };
  await useWorkspace(result.workspaceId);
  redirect("/app");
}

export async function removeMember(data: FormData) {
  const { user: actor, workspace: ws, isOwner } = await requireWorkspace();
  const id = String(data.get("id"));
  // Owners remove others; members can only remove themselves. The owner always stays.
  if (id === ws.ownerId || (!isOwner && id !== actor.id)) return;
  await db.delete(member).where(and(eq(member.workspaceId, ws.id), eq(member.userId, id), eq(member.role, "member")));
  await audit({ actor, workspaceId: ws.id, action: "member.removed" });
  if (id === actor.id) redirect("/app");
  revalidatePath("/app/team");
}

/* ---------- Forms and messages ---------- */

export async function createForm(_: ActionResult, data: FormData): Promise<ActionResult> {
  const { user: actor, workspace: ws } = await requireWorkspace();
  const input = z.object({ name: nameField("a form name") }).safeParse(Object.fromEntries(data));
  if (!input.success) return firstIssue(input.error);
  const result = await workspaces.createForm(ws.id, input.data.name, actor);
  if (!result.ok) return { error: result.message };
  redirect(`/app/forms/${result.form.id}?tab=setup`);
}

const optionalUrl = (message: string) => z.string().trim().max(500).refine((value) => {
  if (!value) return true;
  try { return ["https:", "http:"].includes(new URL(value).protocol); } catch { return false; }
}, message).transform((value) => value || null);

const formSettings = z.object({
  name: nameField("a form name"),
  redirectUrl: optionalUrl("Enter a full address for the thank-you page, such as https://example.com/thanks."),
  allowedOrigin: optionalUrl("Enter a full website address, such as https://example.com.")
    .transform((value) => (value ? new URL(value).origin : null)),
  webhookUrl: z.string().trim().max(500).optional(),
  active: z.literal("on").optional().transform(Boolean),
});

export async function updateForm(_: ActionResult, data: FormData): Promise<ActionResult> {
  const { user: actor, workspace: ws } = await requireWorkspace();
  const input = formSettings.safeParse(Object.fromEntries(data));
  if (!input.success) return firstIssue(input.error);
  let webhookUrl: string | null = null;
  if (input.data.webhookUrl) {
    if (ws.isDemo) return { error: "Webhooks are switched off in the demo." };
    if (!PLANS[ws.plan].webhooks) return { error: "Webhooks are part of the Pro and Business plans." };
    webhookUrl = parseWebhookUrl(input.data.webhookUrl);
    if (!webhookUrl) return { error: "Enter a public https address for the webhook." };
  }
  const updated = await db.update(form).set({ ...input.data, webhookUrl })
    .where(and(eq(form.id, String(data.get("id"))), eq(form.workspaceId, ws.id))).returning({ name: form.name });
  if (!updated.length) return { error: "This form no longer exists." };
  await audit({ actor, workspaceId: ws.id, action: "form.updated", detail: updated[0].name });
  revalidatePath("/app", "layout");
  return { ok: "Settings saved." };
}

export async function deleteForm(_: ActionResult, data: FormData): Promise<ActionResult> {
  const { user: actor, workspace: ws } = await requireWorkspace();
  const [target] = await db.select().from(form)
    .where(and(eq(form.id, String(data.get("id"))), eq(form.workspaceId, ws.id)));
  if (!target) return { error: "This form no longer exists." };
  if (String(data.get("confirm")).trim() !== target.name) return { error: "Type the exact form name to confirm." };
  await db.delete(form).where(eq(form.id, target.id));
  await audit({ actor, workspaceId: ws.id, action: "form.deleted", detail: target.name });
  redirect("/app/forms");
}

export async function updateMessages(data: FormData) {
  const { workspace: ws } = await requireWorkspace();
  const ids = data.getAll("id").map(String).slice(0, 100);
  const action = z.enum(["read", "new", "spam", "delete"]).safeParse(data.get("action"));
  if (!ids.length || !action.success) return;
  const mine = and(eq(submission.workspaceId, ws.id), inArray(submission.id, ids), eq(submission.held, false));
  if (action.data === "delete") await db.delete(submission).where(mine);
  else await db.update(submission).set({ status: action.data }).where(mine);
  revalidatePath("/app", "layout");
}

export async function resendWebhook(data: FormData) {
  const { workspace: ws } = await requireWorkspace();
  const [row] = await db.select({ id: submission.id }).from(submission)
    .where(and(eq(submission.id, String(data.get("id"))), eq(submission.workspaceId, ws.id)));
  if (!row || ws.isDemo || !PLANS[ws.plan].webhooks || !(await hit(`resend:${ws.id}`, 20, 60)).ok) return;
  after(() => deliverWebhook(row.id));
  revalidatePath("/app/forms", "layout");
}

/* ---------- API keys ---------- */

const MAX_KEYS = 10;

export async function createKey(_: ActionResult, data: FormData): Promise<ActionResult> {
  const { user: actor, workspace: ws, isOwner } = await requireWorkspace();
  if (!isOwner) return OWNER_ONLY;
  const input = z.object({ name: nameField("a name for the key") }).safeParse(Object.fromEntries(data));
  if (!input.success) return firstIssue(input.error);
  const key = newSecret("dk");
  const full = await db.transaction(async (tx) => {
    await workspaces.lockWorkspace(tx, ws.id);
    const [{ n }] = await tx.select({ n: count() }).from(apiKey).where(eq(apiKey.workspaceId, ws.id));
    if (n >= MAX_KEYS) return true;
    await tx.insert(apiKey).values({ id: newId("key"), workspaceId: ws.id, name: input.data.name, prefix: key.slice(0, 9), hash: sha256(key) });
    await audit({ actor, workspaceId: ws.id, action: "key.created", detail: input.data.name }, tx);
    return false;
  });
  if (full) return { error: `A workspace can have ${MAX_KEYS} keys. Delete one first.` };
  revalidatePath("/app/api-keys");
  return { ok: "Key created. Copy it now, it is shown only once.", secret: key };
}

export async function deleteKey(data: FormData) {
  const { user: actor, workspace: ws, isOwner } = await requireWorkspace();
  if (!isOwner) return;
  const [gone] = await db.delete(apiKey)
    .where(and(eq(apiKey.id, String(data.get("id"))), eq(apiKey.workspaceId, ws.id))).returning();
  if (gone) await audit({ actor, workspaceId: ws.id, action: "key.deleted", detail: gone.name });
  revalidatePath("/app/api-keys");
}

/* ---------- Billing ---------- */

export async function choosePlan(data: FormData) {
  const { user: actor, workspace: ws, isOwner } = await requireWorkspace();
  const plan = data.get("plan");
  if (!isOwner || !isPaidPlan(plan)) return;
  const sub = await getSubscription(ws.id);
  // Demo workspaces always use the test checkout, even when Stripe is on.
  if (stripeEnabled && !ws.isDemo) {
    if (sub?.provider === "stripe" && sub.status !== "canceled") {
      if (sub.plan !== plan || sub.cancelAtPeriodEnd) await changeStripePlan(sub.providerSubscriptionId, ws.id, plan);
      redirect("/app/billing?changed=1");
    }
    redirect(await startStripeCheckout(ws, plan, actor.email, sub?.providerCustomerId ?? null));
  }
  redirect((await startSandboxCheckout(ws, plan)) ?? "/app/billing?changed=1");
}

export async function setCancel(data: FormData) {
  const { workspace: ws, isOwner } = await requireWorkspace();
  if (!isOwner) return;
  const sub = await getSubscription(ws.id);
  if (sub?.provider === "stripe" && sub.providerCustomerId) redirect(await openStripePortal(sub.providerCustomerId));
  await setSandboxCancel(ws.id, data.get("cancel") === "1");
  revalidatePath("/app", "layout");
}

export async function payTestCheckout(_: ActionResult, data: FormData): Promise<ActionResult> {
  const { workspace: ws, isOwner } = await requireWorkspace();
  const id = String(data.get("id"));
  const found = await findCheckout(id);
  if (!isOwner || !found || found.checkout.workspaceId !== ws.id) return { error: "This checkout has expired. Start again from the billing page." };
  if (data.get("card") === "declined") return { error: "The test bank declined this card. Your plan has not changed." };
  await payCheckout(id);
  revalidatePath("/app", "layout");
  redirect("/app/billing?paid=1");
}

export async function simulatePeriodEnd(data: FormData) {
  const { workspace: ws, isOwner } = await requireWorkspace();
  if (!isOwner) return;
  await simulateRenewal(ws.id, data.get("payment") !== "fails");
  revalidatePath("/app", "layout");
}

/* ---------- Admin ---------- */

export async function setSuspended(data: FormData) {
  const { user: admin, canEdit } = await requireAdminView();
  const id = String(data.get("id"));
  if (!canEdit || id === admin.id) return;
  const suspend = data.get("suspend") === "1";
  await db.transaction(async (tx) => {
    const [target] = await tx.update(user).set({ suspendedAt: suspend ? new Date() : null })
      .where(and(eq(user.id, id), eq(user.isSample, false), suspend ? isNull(user.suspendedAt) : undefined)).returning();
    if (!target) return;
    if (suspend) await tx.delete(session).where(eq(session.userId, id));
    await audit({ actor: admin, action: suspend ? "user.suspended" : "user.restored", detail: target.email }, tx);
  });
  revalidatePath("/admin", "layout");
}
