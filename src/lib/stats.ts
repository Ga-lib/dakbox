import "server-only";
import { and, count, desc, eq, gte, ilike, or, sql } from "drizzle-orm";
import type { PgColumn } from "drizzle-orm/pg-core";
import { db, query } from "@/db";
import { auditLog, billingEvent, form, submission, subscription, usage, user, workspace } from "@/db/schema";
import { PLANS, usagePeriod, type PaidPlanId } from "./plans";

export type DayCount = { day: string; count: number };

const daily = (table: typeof submission | typeof user, where: ReturnType<typeof sql>, days: number) => query<DayCount>(sql`
  select to_char(d.day, 'YYYY-MM-DD') as day, count(t.id)::int as count
  from generate_series((now() at time zone 'utc')::date - ${days - 1}::int, (now() at time zone 'utc')::date, interval '1 day') as d(day)
  left join ${table} t on (t.created_at at time zone 'utc')::date = d.day::date and ${where}
  group by d.day order by d.day`);

export async function workspaceStats(workspaceId: string) {
  const [days, byForm, [totals]] = await Promise.all([
    daily(submission, sql`t.workspace_id = ${workspaceId} and t.status <> 'spam'`, 30),
    db.select({
      id: form.id, name: form.name, active: form.active,
      total: sql<number>`count(${submission.id}) filter (where ${submission.status} <> 'spam')::int`,
      unread: sql<number>`count(${submission.id}) filter (where ${submission.status} = 'new' and not ${submission.held})::int`,
      last: sql<string | null>`max(${submission.createdAt})`,
    }).from(form).leftJoin(submission, eq(submission.formId, form.id))
      .where(eq(form.workspaceId, workspaceId)).groupBy(form.id).orderBy(form.createdAt),
    db.select({
      unread: sql<number>`count(*) filter (where ${submission.status} = 'new' and not ${submission.held})::int`,
      held: sql<number>`count(*) filter (where ${submission.held})::int`,
      spam: sql<number>`count(*) filter (where ${submission.status} = 'spam')::int`,
    }).from(submission).where(eq(submission.workspaceId, workspaceId)),
  ]);
  return { days, forms: byForm, ...totals };
}

/** Real customers, or only the made-up ones. Demo workspaces are left out of both. */
const scope = (sample: boolean) => and(eq(workspace.isSample, sample), eq(workspace.isDemo, false));

export async function adminStats(sample: boolean) {
  const month = new Date(Date.now() - 30 * 86_400_000);
  const inScope = sql`t.workspace_id in (select id from ${workspace} where is_sample = ${sample} and not is_demo)`;
  const [messageDays, signupDays, plans, paying, [people], [canceled]] = await Promise.all([
    daily(submission, sql`t.status <> 'spam' and ${inScope}`, 30),
    daily(user, sql`t.is_sample = ${sample} and t.role <> 'demo'`, 30),
    db.select({ plan: workspace.plan, n: count() }).from(workspace).where(scope(sample)).groupBy(workspace.plan),
    db.select({ plan: subscription.plan, status: subscription.status, n: count() }).from(subscription)
      .innerJoin(workspace, eq(workspace.id, subscription.workspaceId))
      .where(scope(sample)).groupBy(subscription.plan, subscription.status),
    db.select({ total: count(), recent: sql<number>`count(*) filter (where ${user.createdAt} >= ${month.toISOString()})::int` })
      .from(user).where(and(eq(user.isSample, sample), sql`${user.role} <> 'demo'`)),
    db.select({ n: count() }).from(subscription).innerJoin(workspace, eq(workspace.id, subscription.workspaceId))
      .where(and(scope(sample), eq(subscription.status, "canceled"), gte(subscription.lastEventAt, month))),
  ]);
  const active = paying.filter((row) => row.status === "active");
  return {
    messageDays, signupDays,
    planCounts: Object.fromEntries(plans.map((row) => [row.plan, row.n])) as Partial<Record<keyof typeof PLANS, number>>,
    mrrCents: active.reduce((sum, row) => sum + PLANS[row.plan as PaidPlanId].priceCents * row.n, 0),
    payingCount: active.reduce((sum, row) => sum + row.n, 0),
    pastDue: paying.filter((row) => row.status === "past_due").reduce((sum, row) => sum + row.n, 0),
    users: people.total, newUsers: people.recent, canceled: canceled.n,
  };
}

export async function adminWorkspaces(sample: boolean, search: string, page: number, size: number, nearLimit = false) {
  const limits = sql`case ${workspace.plan} when 'free' then ${PLANS.free.messages}::int when 'pro' then ${PLANS.pro.messages}::int else ${PLANS.business.messages}::int end`;
  const share = sql<number>`coalesce(${usage.count}, 0)::float / ${limits}`;
  const rows = await db.select({
    id: workspace.id, name: workspace.name, plan: workspace.plan, createdAt: workspace.createdAt,
    ownerEmail: user.email, used: sql<number>`coalesce(${usage.count}, 0)::int`, share: sql<number>`${share}`.as("share"),
    status: subscription.status, cancelAtPeriodEnd: subscription.cancelAtPeriodEnd,
  }).from(workspace)
    .innerJoin(user, eq(user.id, workspace.ownerId))
    .leftJoin(usage, and(eq(usage.workspaceId, workspace.id), eq(usage.period, usagePeriod())))
    .leftJoin(subscription, eq(subscription.workspaceId, workspace.id))
    .where(and(scope(sample), match(search, workspace.name, user.email), nearLimit ? sql`${share} >= 0.8` : undefined))
    .orderBy(nearLimit ? sql`share desc` : desc(workspace.createdAt), workspace.id)
    .limit(size + 1).offset((page - 1) * size);
  return { rows: rows.slice(0, size), hasMore: rows.length > size };
}

export async function adminUsers(sample: boolean, search: string, page: number, size: number) {
  const rows = await db.select({
    id: user.id, name: user.name, email: user.email, role: user.role, suspendedAt: user.suspendedAt, createdAt: user.createdAt,
  }).from(user)
    .where(and(eq(user.isSample, sample), sql`${user.role} <> 'demo'`, match(search, user.name, user.email)))
    .orderBy(desc(user.createdAt), user.id).limit(size + 1).offset((page - 1) * size);
  return { rows: rows.slice(0, size), hasMore: rows.length > size };
}

export async function adminActivity(sample: boolean) {
  const [events, logs] = await Promise.all([
    db.select({ event: billingEvent, name: workspace.name }).from(billingEvent)
      .innerJoin(workspace, eq(workspace.id, billingEvent.workspaceId)).where(scope(sample))
      .orderBy(desc(billingEvent.createdAt)).limit(50),
    db.select({ log: auditLog, name: workspace.name }).from(auditLog)
      .leftJoin(workspace, eq(workspace.id, auditLog.workspaceId))
      .where(or(scope(sample), sample ? undefined : sql`${auditLog.workspaceId} is null`))
      .orderBy(desc(auditLog.createdAt)).limit(50),
  ]);
  return { events, logs };
}

function match(search: string, ...columns: PgColumn[]) {
  if (!search) return undefined;
  const pattern = `%${search.replace(/[\\%_]/g, "\\$&")}%`;
  return or(...columns.map((column) => ilike(column, pattern)));
}
