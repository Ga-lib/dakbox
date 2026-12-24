import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { db } from "@/db";
import { hitCounter, submission, user, workspace } from "@/db/schema";
import { refreshSampleData, seedSampleData } from "@/db/sample";
import { GET as listForms, POST as makeForm } from "@/app/api/v1/forms/route";
import { GET as listMessagesRoute } from "@/app/api/v1/forms/[id]/messages/route";
import { DELETE as removeMessage, PATCH as patchMessage } from "@/app/api/v1/messages/[id]/route";
import { GET as usageRoute } from "@/app/api/v1/usage/route";
import { newId } from "@/lib/ids";
import { runDailyJob } from "@/lib/jobs";
import { adminActivity, adminStats, adminUsers, adminWorkspaces } from "@/lib/stats";
import { acceptInvite, createForm, createInvite } from "@/lib/workspaces";
import { newCustomer } from "./helpers";

const call = (route: (r: Request, c: never) => Promise<Response>, key: string, options: { id?: string; query?: string; method?: string; body?: unknown } = {}) =>
  route(new Request(`http://localhost/x${options.query ?? ""}`, {
    method: options.method ?? "GET", headers: { authorization: `Bearer ${key}` }, body: options.body ? JSON.stringify(options.body) : undefined,
  }), { params: Promise.resolve({ id: options.id }) } as never);
const add = async (c: Awaited<ReturnType<typeof newCustomer>>, over: Partial<typeof submission.$inferInsert> = {}) => {
  const [row] = await db.insert(submission).values({ id: newId("msg"), formId: c.form.id, workspaceId: c.ws.id, data: { message: "Hello" }, ...over }).returning();
  return row;
};

describe("public API", () => {
  it("needs a valid key", async () => {
    expect((await listForms(new Request("http://localhost/x"), { params: Promise.resolve({}) })).status).toBe(401);
    expect((await call(listForms, "dk_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa")).status).toBe(401);
  });

  it("never crosses into another workspace", async () => {
    const a = await newCustomer(), b = await newCustomer();
    const secret = await add(b);
    expect((await (await call(listForms, a.key)).json()).data.map((f: { id: string }) => f.id)).toEqual([a.form.id]);
    expect((await call(listMessagesRoute, a.key, { id: b.form.id })).status).toBe(404);
    expect((await call(removeMessage, a.key, { id: secret.id, method: "DELETE" })).status).toBe(404);
    expect((await call(patchMessage, a.key, { id: secret.id, method: "PATCH", body: { status: "spam" } })).status).toBe(404);
    expect((await call(removeMessage, b.key, { id: secret.id, method: "DELETE" })).status).toBe(204);
  });

  it("pages through every message once, also when times are equal", async () => {
    const c = await newCustomer();
    const createdAt = new Date();
    const ids = new Set<string>();
    for (let i = 0; i < 7; i++) ids.add((await add(c, { createdAt })).id);
    const seen: string[] = [];
    let cursor: string | null = "";
    while (cursor !== null) {
      const page: { data: { id: string }[]; next_cursor: string | null } =
        await (await call(listMessagesRoute, c.key, { id: c.form.id, query: `?limit=3${cursor && `&cursor=${cursor}`}` })).json();
      seen.push(...page.data.map((m) => m.id));
      cursor = page.next_cursor;
    }
    expect(seen).toHaveLength(7);
    expect(new Set(seen)).toEqual(ids);
  });

  it("searches values literally and hides locked messages", async () => {
    const c = await newCustomer();
    await add(c, { data: { message: "100% cotton" } });
    await add(c, { data: { message: "Locked 100% text" }, held: true });
    const find = async (q: string) => (await (await call(listMessagesRoute, c.key, { id: c.form.id, query: `?search=${encodeURIComponent(q)}` })).json()).data.length;
    expect(await find("100%")).toBe(1);
    expect(await find("1%n")).toBe(0);
    expect((await call(listMessagesRoute, c.key, { id: c.form.id, query: "?limit=0" })).status).toBe(400);
    expect((await call(listMessagesRoute, c.key, { id: c.form.id, query: "?cursor=bad" })).status).toBe(400);
  });

  it("applies plan limits to forms and calls", async () => {
    const c = await newCustomer();
    expect((await call(makeForm, c.key, { method: "POST", body: { name: "Second" } })).status).toBe(201);
    expect((await call(makeForm, c.key, { method: "POST", body: { name: "Third" } })).status).toBe(402);
    const answer = await call(usageRoute, c.key);
    expect(answer.headers.get("x-ratelimit-limit")).toBe("30");
    expect((await answer.json()).forms).toEqual({ used: 2, limit: 2 });
    await db.update(hitCounter).set({ count: 1000 }).where(eq(hitCounter.key, `api:${c.ws.id}`));
    expect((await call(usageRoute, c.key)).status).toBe(429);
  });
});

describe("teams", () => {
  it("counts forms correctly when two are created at once", async () => {
    const c = await newCustomer();
    const results = await Promise.all([createForm(c.ws.id, "A", c.owner), createForm(c.ws.id, "B", c.owner)]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
  });
  it("needs a paid plan, and an invite works once", async () => {
    const free = await newCustomer();
    expect((await createInvite(free.ws.id, free.owner)).ok).toBe(false);
    const pro = await newCustomer("pro"), x = await newCustomer(), y = await newCustomer();
    const made = await createInvite(pro.ws.id, pro.owner);
    if (!made.ok) throw new Error(made.message);
    const results = await Promise.all([acceptInvite(made.token, x.owner), acceptInvite(made.token, y.owner)]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
  });
});

describe("admin and upkeep", () => {
  it("never mixes real, sample and demo customers", async () => {
    const real = await newCustomer("pro");
    const demo = await newCustomer();
    await db.update(workspace).set({ isDemo: true }).where(eq(workspace.id, demo.ws.id));
    await db.update(user).set({ role: "demo" }).where(eq(user.id, demo.owner.id));
    await seedSampleData();
    await seedSampleData();
    const sample = await adminWorkspaces(true, "", 1, 100);
    expect(sample.rows).toHaveLength(36);
    expect(sample.rows.map((r) => r.id)).not.toContain(real.ws.id);
    const reals = (await adminWorkspaces(false, "", 1, 100)).rows.map((r) => r.id);
    expect(reals).toContain(real.ws.id);
    expect(reals).not.toContain(demo.ws.id);
    expect((await adminUsers(true, "", 1, 100)).rows.every((r) => r.email.endsWith(".example"))).toBe(true);
    const stats = await adminStats(true);
    expect(stats.messageDays).toHaveLength(30);
    expect(stats.mrrCents).toBeGreaterThan(0);
    expect((await adminActivity(true)).logs.every((r) => r.name)).toBe(true);
    await refreshSampleData();
  });

  it("deletes old messages and old demos, and runs once an hour", async () => {
    const free = await newCustomer(), business = await newCustomer("business"), demo = await newCustomer();
    const createdAt = new Date(Date.now() - 31 * 86_400_000);
    const old = await add(free, { createdAt }), fresh = await add(free), kept = await add(business, { createdAt });
    await db.update(user).set({ role: "demo", createdAt }).where(eq(user.id, demo.owner.id));
    expect(await runDailyJob()).toBe(true);
    expect(await runDailyJob()).toBe(false);
    const left = (await db.select({ id: submission.id }).from(submission)).map((r) => r.id);
    expect(left).not.toContain(old.id);
    expect(left).toEqual(expect.arrayContaining([fresh.id, kept.id]));
    expect(await db.select().from(workspace).where(eq(workspace.id, demo.ws.id))).toHaveLength(0);
  });
});
