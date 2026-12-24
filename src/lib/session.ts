import "server-only";
import { and, asc, eq } from "drizzle-orm";
import { cookies, headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import { db } from "@/db";
import { member, workspace } from "@/db/schema";
import { auth } from "./auth";
import type { Workspace } from "./workspaces";

export const WORKSPACE_COOKIE = "dakbox_workspace";

const getSession = cache(async () => {
  const session = await auth.api.getSession({ headers: await headers() });
  return session && !session.user.suspendedAt ? session : null;
});

export const getUser = async () => (await getSession())?.user ?? null;

export async function requireSession() {
  return (await getSession()) ?? redirect("/login");
}

export async function requireUser() {
  return (await getUser()) ?? redirect("/login");
}

export const getMemberships = cache(async (userId: string) =>
  db.select({ workspace, role: member.role }).from(member)
    .innerJoin(workspace, eq(workspace.id, member.workspaceId))
    .where(eq(member.userId, userId))
    .orderBy(asc(member.createdAt)));

/**
 * The signed-in user and the workspace they are working in. Every page and action goes
 * through here: the cookie only picks among workspaces the user is a member of.
 */
export const requireWorkspace = cache(async (): Promise<{
  user: Awaited<ReturnType<typeof requireUser>>; workspace: Workspace; isOwner: boolean;
}> => {
  const user = await requireUser();
  const memberships = await getMemberships(user.id);
  if (!memberships.length) redirect("/app/account");
  const wanted = (await cookies()).get(WORKSPACE_COOKIE)?.value;
  const current = memberships.find((m) => m.workspace.id === wanted) ?? memberships[0];
  return { user, workspace: current.workspace, isOwner: current.role === "owner" };
});

/** Admins see real customers. Demo visitors may look around, but only at sample customers. */
export async function requireAdminView() {
  const user = await requireUser();
  if (user.role !== "admin" && user.role !== "demo") notFound();
  return { user, canEdit: user.role === "admin", sample: user.role === "demo" };
}

export async function isMember(userId: string, workspaceId: string) {
  const [row] = await db.select({ role: member.role }).from(member)
    .where(and(eq(member.userId, userId), eq(member.workspaceId, workspaceId)));
  return Boolean(row);
}
