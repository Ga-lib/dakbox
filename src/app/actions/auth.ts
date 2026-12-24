"use server";

import { APIError } from "better-auth/api";
import { eq } from "drizzle-orm";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { subscription, user, workspace } from "@/db/schema";
import { audit } from "@/lib/audit";
import { auth } from "@/lib/auth";
import { cancelStripeSubscription, stripeEnabled } from "@/lib/billing/stripe";
import { createDemo } from "@/lib/demo";
import { emailEnabled } from "@/lib/email";
import { safeEqual, sha256 } from "@/lib/ids";
import { deleteOldDemos, runDailyJob } from "@/lib/jobs";
import { clientIp, hit } from "@/lib/limits";
import { safePath } from "@/lib/paths";
import { requireUser } from "@/lib/session";
import { firstIssue, nameField, type ActionResult } from "./result";

const email = z.string().trim().toLowerCase().max(200).pipe(z.email("Enter a valid email address."));
const newPassword = z.string().min(10, "Use at least 10 characters for the password.").max(128, "Use at most 128 characters.");

// Automated browser tests sign up many people from one address.
const relaxed = process.env.E2E === "1" ? 100 : 1;
const TOO_MANY: ActionResult = { error: "Too many tries. Wait a few minutes and try again." };

function readable(error: unknown): ActionResult {
  if (error instanceof APIError) return { error: error.message || "That did not work. Try again." };
  throw error;
}

export async function signUp(_: ActionResult, data: FormData): Promise<ActionResult> {
  const input = z.object({ name: nameField("your name"), email, password: newPassword }).safeParse(Object.fromEntries(data));
  if (!input.success) return firstIssue(input.error);
  const head = await headers();
  if (!(await hit(`signup:${clientIp(head)}`, 10 * relaxed, 3600)).ok) return TOO_MANY;
  try {
    await auth.api.signUpEmail({ body: input.data, headers: head });
  } catch (error) {
    return readable(error);
  }
  redirect(safePath(data.get("next")));
}

export async function signIn(_: ActionResult, data: FormData): Promise<ActionResult> {
  const input = z.object({ email, password: z.string().min(1, "Enter your password.").max(128) }).safeParse(Object.fromEntries(data));
  if (!input.success) return firstIssue(input.error);
  const head = await headers();
  const [byIp, byEmail] = await Promise.all([
    hit(`signin:${clientIp(head)}`, 20 * relaxed, 300), hit(`signin:${sha256(input.data.email)}`, 10 * relaxed, 300),
  ]);
  if (!byIp.ok || !byEmail.ok) return TOO_MANY;
  try {
    await auth.api.signInEmail({ body: input.data, headers: head });
  } catch (error) {
    return readable(error);
  }
  redirect(safePath(data.get("next")));
}

export async function signOut() {
  await auth.api.signOut({ headers: await headers() }).catch(() => {});
  redirect("/");
}

export async function startDemo(_: ActionResult, data: FormData): Promise<ActionResult> {
  const head = await headers();
  if (!(await hit(`demo:${clientIp(head)}`, 6 * relaxed, 3600)).ok) {
    return { error: "You have opened several demos already. Try again in an hour, or create a free account." };
  }
  await deleteOldDemos();
  const letter = String(data.get("message") ?? "").trim();
  if (!(await createDemo(head, letter || undefined))) {
    return { error: "All demo places are taken right now. You can create a free account instead." };
  }
  after(runDailyJob);
  redirect("/app");
}

export async function requestReset(_: ActionResult, data: FormData): Promise<ActionResult> {
  const input = z.object({ email }).safeParse(Object.fromEntries(data));
  if (!input.success) return firstIssue(input.error);
  if (!emailEnabled) return { error: "Password reset by email is not set up on this server." };
  const head = await headers();
  if (!(await hit(`reset:${clientIp(head)}`, 5, 3600)).ok) return TOO_MANY;
  await auth.api.requestPasswordReset({ body: { email: input.data.email, redirectTo: "/reset" }, headers: head });
  return { ok: "If that address has an account, a reset link is on its way." };
}

export async function resetPassword(_: ActionResult, data: FormData): Promise<ActionResult> {
  const input = z.object({ token: z.string().min(1), password: newPassword }).safeParse(Object.fromEntries(data));
  if (!input.success) return firstIssue(input.error);
  try {
    await auth.api.resetPassword({ body: { token: input.data.token, newPassword: input.data.password } });
  } catch (error) {
    return readable(error);
  }
  redirect("/login?reset=1");
}

export async function updateName(_: ActionResult, data: FormData): Promise<ActionResult> {
  await requireUser();
  const input = z.object({ name: nameField("your name") }).safeParse(Object.fromEntries(data));
  if (!input.success) return firstIssue(input.error);
  await auth.api.updateUser({ body: { name: input.data.name }, headers: await headers() });
  return { ok: "Name saved." };
}

export async function changePassword(_: ActionResult, data: FormData): Promise<ActionResult> {
  const current = await requireUser();
  const input = z.object({ current: z.string().min(1, "Enter your current password."), password: newPassword })
    .safeParse(Object.fromEntries(data));
  if (!input.success) return firstIssue(input.error);
  if (!(await hit(`password:${current.id}`, 8, 900)).ok) return TOO_MANY;
  try {
    await auth.api.changePassword({
      body: { currentPassword: input.data.current, newPassword: input.data.password, revokeOtherSessions: true },
      headers: await headers(),
    });
  } catch (error) {
    return readable(error);
  }
  return { ok: "Password changed. Other devices are signed out." };
}

export async function deleteAccount(_: ActionResult, data: FormData): Promise<ActionResult> {
  const current = await requireUser();
  if (data.get("confirm") !== "delete") return { error: "Type delete to confirm." };
  // Running Stripe subscriptions must stop first, or the card would still be charged.
  const owned = await db.select({ sub: subscription }).from(workspace)
    .innerJoin(subscription, eq(subscription.workspaceId, workspace.id)).where(eq(workspace.ownerId, current.id));
  if (stripeEnabled) {
    for (const { sub } of owned) {
      if (sub.provider === "stripe" && sub.status !== "canceled") await cancelStripeSubscription(sub.providerSubscriptionId);
    }
  }
  const head = await headers();
  await auth.api.signOut({ headers: head }).catch(() => {});
  await db.delete(user).where(eq(user.id, current.id));
  redirect("/?deleted=1");
}

/** Makes the signed-in user the first admin, once, with the code from the server's settings. */
export async function claimAdmin(_: ActionResult, data: FormData): Promise<ActionResult> {
  const current = await requireUser();
  const expected = process.env.ADMIN_SETUP_CODE;
  if (current.role === "demo" || !expected || expected.length < 16) return { error: "Admin setup is not available." };
  if (!(await hit("claim-admin", 10, 3600)).ok) return TOO_MANY;
  if (!safeEqual(String(data.get("code") ?? "").trim(), expected)) return { error: "That code is not right." };
  const done = await db.transaction(async (tx) => {
    const [first] = await tx.select({ id: user.id }).from(user).where(eq(user.role, "admin")).limit(1);
    if (first) return false;
    await tx.update(user).set({ role: "admin" }).where(eq(user.id, current.id));
    await audit({ actor: current, action: "admin.claimed" }, tx);
    return true;
  });
  if (!done) return { error: "This service already has an admin." };
  redirect("/admin");
}
