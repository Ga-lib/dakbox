import "server-only";
import { sql } from "drizzle-orm";
import { addMonths } from "@/lib/billing/dates";
import { newId } from "@/lib/ids";
import { hardLimit, PLANS, usagePeriod, type PlanId } from "@/lib/plans";
import { db, query } from "./index";
import { auditLog, billingEvent, form, invoice, jobRun, member, submission, subscription, usage, user, workspace } from "./schema";

/**
 * Made-up customers for the public demo of the admin dashboard. They are marked is_sample,
 * real admins never see them, and demo visitors never see anything else.
 */
const NAMES = [
  "Maple Street Dental", "Northwind Cycles", "Rosewater Bakery", "Harbor Yoga", "Pixel & Pine", "Lantern Tours",
  "Oakline Joinery", "Blue Kettle Tea", "Studio Meridian", "Fernhill Vets", "Copper Pot Catering", "Tidewater Surf School",
  "Juniper Florists", "Redbrick Legal", "Summit Tutors", "Little Finch Nursery", "Paper Crane Press", "Bright Bay Cleaning",
  "Willow Physio", "Granite Gym", "Saffron Kitchen", "Hilltop Camping", "Velvet Row Salon", "Anchor Marine Repair",
  "Clover Lettings", "Moonrise Candles", "Stonebridge Builders", "Quill Translations", "Marigold Events", "Eastgate Motors",
  "Pebble Ceramics", "Oxbow Farm Shop", "Tangerine Films", "Beacon Accounting", "Mossy Path Gardens", "Silver Spoke Couriers",
];
const DAY = 86_400_000;

function random(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

async function insertAll<T>(rows: T[], insert: (chunk: T[]) => Promise<unknown>) {
  for (let i = 0; i < rows.length; i += 200) await insert(rows.slice(i, i + 200));
}

export async function seedSampleData() {
  // Claiming the name first means two servers that start together do not both seed.
  const claimed = await db.insert(jobRun).values({ name: "sample-data" }).onConflictDoNothing().returning();
  if (!claimed.length) return;

  const rand = random(7);
  const now = Date.now();
  const users: (typeof user.$inferInsert)[] = [];
  const workspaces: (typeof workspace.$inferInsert)[] = [];
  const members: (typeof member.$inferInsert)[] = [];
  const forms: (typeof form.$inferInsert)[] = [];
  const messages: (typeof submission.$inferInsert)[] = [];
  const usages: (typeof usage.$inferInsert)[] = [];
  const subs: (typeof subscription.$inferInsert)[] = [];
  const invoices: (typeof invoice.$inferInsert)[] = [];
  const events: (typeof billingEvent.$inferInsert)[] = [];
  const logs: (typeof auditLog.$inferInsert)[] = [];

  NAMES.forEach((name, i) => {
    // More of them joined recently, so the charts show growth.
    const joined = new Date(now - Math.floor(rand() ** 1.6 * 110 + 1) * DAY - rand() * DAY * 0.4);
    const plan: PlanId = i % 9 === 0 ? "business" : i % 3 === 0 ? "pro" : "free";
    const userId = newId("u");
    const workspaceId = newId("ws");
    const formId = newId("f", 12);
    const slug = name.toLowerCase().replace(/[^a-z]+/g, "-");
    users.push({ id: userId, name, email: `hello@${slug}.example`, isSample: true, createdAt: joined, updatedAt: joined, suspendedAt: i === 23 ? new Date(now - 4 * DAY) : null });
    workspaces.push({ id: workspaceId, name, ownerId: userId, plan, isSample: true, createdAt: joined });
    members.push({ workspaceId, userId, role: "owner", createdAt: joined });
    forms.push({ id: formId, workspaceId, name: "Contact", webhookSecret: "sample", createdAt: joined });
    logs.push({ id: newId("log"), actorName: name, workspaceId, action: "form.created", detail: "Contact", createdAt: joined });

    const perDay = plan === "business" ? 3 : plan === "pro" ? 1.6 : 0.7;
    for (let at = Math.max(joined.getTime(), now - 32 * DAY); at < now; at += (DAY / perDay) * (0.3 + rand() * 1.4)) {
      messages.push({ id: newId("msg"), formId, workspaceId, data: { message: "Sample message" }, status: rand() < 0.12 ? "spam" : "read", createdAt: new Date(at) });
    }
    const share = [0.31, 0.92, 0.12, 0.55, 1.1, 0.24, 0.84, 0.07][i % 8];
    usages.push({ workspaceId, period: usagePeriod(), count: Math.min(hardLimit(PLANS[plan]), Math.round(PLANS[plan].messages * share)) });

    if (plan !== "free") {
      const failing = i === 6;
      let start = joined;
      while (addMonths(start, 1).getTime() < now) start = addMonths(start, 1);
      const subscriptionId = newId("sub");
      for (let d = joined, n = 0; d.getTime() <= start.getTime(); d = addMonths(joined, ++n)) {
        invoices.push({ id: newId("in"), workspaceId, providerInvoiceId: `sample_${subscriptionId}_${n}`, plan, amountCents: PLANS[plan].priceCents, status: "paid", createdAt: d });
        events.push({ id: `sample:${subscriptionId}_${n}`, provider: "sandbox", type: "invoice.paid", workspaceId, summary: `$${PLANS[plan].priceCents / 100} for ${PLANS[plan].name}`, createdAt: d });
      }
      subs.push({ workspaceId, provider: "sandbox", providerSubscriptionId: subscriptionId, plan, status: failing ? "past_due" : "active", periodStart: start, periodEnd: addMonths(start, 1), cancelAtPeriodEnd: i === 15, lastEventAt: start, createdAt: joined });
      logs.push({ id: newId("log"), actorName: "System", workspaceId, action: "plan.changed", detail: `Free to ${PLANS[plan].name}`, createdAt: new Date(joined.getTime() + 60_000) });
    }
  });

  await insertAll(users, (rows) => db.insert(user).values(rows));
  await insertAll(workspaces, (rows) => db.insert(workspace).values(rows));
  await insertAll(members, (rows) => db.insert(member).values(rows));
  await insertAll(forms, (rows) => db.insert(form).values(rows));
  await insertAll(messages, (rows) => db.insert(submission).values(rows));
  await insertAll(usages, (rows) => db.insert(usage).values(rows));
  await insertAll(subs, (rows) => db.insert(subscription).values(rows));
  await insertAll(invoices, (rows) => db.insert(invoice).values(rows));
  await insertAll(events, (rows) => db.insert(billingEvent).values(rows));
  await insertAll(logs, (rows) => db.insert(auditLog).values(rows));
}

/** Moves the sample dates forward, so the demo charts always end today. */
export async function refreshSampleData() {
  const [row] = await query<{ days: number | null }>(sql`
    select floor(extract(epoch from now() - max(s.created_at)) / 86400)::int as days
    from ${submission} s join ${workspace} w on w.id = s.workspace_id where w.is_sample`);
  const days = Number(row?.days ?? 0);
  if (days < 1) return;
  const shift = sql`make_interval(days => ${days}::int)`;
  const samples = sql`(select id from ${workspace} where is_sample)`;
  await db.transaction(async (tx) => {
    for (const table of [submission, invoice, billingEvent, auditLog]) {
      await tx.execute(sql`update ${table} set created_at = created_at + ${shift} where workspace_id in ${samples}`);
    }
    await tx.execute(sql`update ${subscription} set period_start = period_start + ${shift}, period_end = period_end + ${shift}, created_at = created_at + ${shift} where workspace_id in ${samples}`);
    await tx.execute(sql`update ${usage} set period = ${usagePeriod()} where workspace_id in ${samples}`);
    await tx.execute(sql`update ${user} set created_at = created_at + ${shift} where is_sample`);
    await tx.execute(sql`update ${workspace} set created_at = created_at + ${shift} where is_sample`);
  });
}
