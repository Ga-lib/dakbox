import "server-only";
import { and, eq, lt, sql } from "drizzle-orm";
import { db } from "@/db";
import { refreshSampleData } from "@/db/sample";
import { checkout, hitCounter, invite, jobRun, session, submission, user, verification, workspace } from "@/db/schema";
import { settleSandbox } from "./billing/sandbox";
import { PLAN_LIST } from "./plans";

const HOUR = 3_600_000;

/**
 * Housekeeping. Every step only touches what is already due, and the claim below lets it run
 * at most once an hour, so the public address that triggers it needs no secret.
 */
export async function runDailyJob() {
  const [claimed] = await db.insert(jobRun).values({ name: "daily", lastRunAt: new Date() })
    .onConflictDoUpdate({ target: jobRun.name, set: { lastRunAt: new Date() }, setWhere: lt(jobRun.lastRunAt, new Date(Date.now() - HOUR)) })
    .returning();
  if (!claimed) return false;

  await settleSandbox();
  for (const plan of PLAN_LIST) {
    if (plan.retentionDays === null) continue;
    await db.delete(submission).where(and(
      lt(submission.createdAt, new Date(Date.now() - plan.retentionDays * 24 * HOUR)),
      sql`${submission.workspaceId} in (select id from ${workspace} where plan = ${plan.id} and not is_sample)`,
    ));
  }
  await deleteOldDemos();
  await db.delete(hitCounter).where(lt(hitCounter.windowStart, new Date(Date.now() - 2 * HOUR)));
  const now = new Date();
  await db.delete(session).where(lt(session.expiresAt, now));
  await db.delete(verification).where(lt(verification.expiresAt, now));
  await db.delete(checkout).where(lt(checkout.expiresAt, now));
  await db.delete(invite).where(lt(invite.expiresAt, now));
  await refreshSampleData();
  return true;
}

export async function deleteOldDemos() {
  await db.delete(user).where(and(eq(user.role, "demo"), lt(user.createdAt, new Date(Date.now() - 24 * HOUR))));
}
