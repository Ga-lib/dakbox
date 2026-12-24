import { and, eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { db } from "@/db";
import { form, submission, usage } from "@/db/schema";
import { POST } from "@/app/f/[id]/route";
import { usagePeriod } from "@/lib/plans";
import { newCustomer } from "./helpers";

let ip = 0;
const send = (id: string, body: BodyInit, headers: Record<string, string> = {}) =>
  POST(new Request(`http://localhost/f/${id}`, { method: "POST", body, headers: { "x-forwarded-for": `198.51.100.${++ip % 250}`, ...headers } }), { params: Promise.resolve({ id }) });
const sendJson = (id: string, data: unknown, headers = {}) => send(id, JSON.stringify(data), { "content-type": "application/json", ...headers });
const rows = (formId: string) => db.select().from(submission).where(eq(submission.formId, formId));
const used = async (id: string) => (await db.select().from(usage).where(and(eq(usage.workspaceId, id), eq(usage.period, usagePeriod()))))[0]?.count ?? 0;

describe("receiving messages", () => {
  it("saves JSON and HTML form posts", async () => {
    const { form: f, ws } = await newCustomer();
    expect((await sendJson(f.id, { name: "Rina", message: "Hello", __proto__x: 1 })).status).toBe(201);
    const html = await send(f.id, new URLSearchParams([["topic", "a"], ["topic", "b"], ["message", "Hi"]]));
    expect(html.status).toBe(303);
    expect(html.headers.get("location")).toMatch(/\/thanks$/);
    const saved = await rows(f.id);
    expect(saved).toHaveLength(2);
    expect(saved.map((r) => r.data)).toContainEqual({ topic: "a, b", message: "Hi" });
    expect(await used(ws.id)).toBe(2);
  });

  it("answers problems with a clear code", async () => {
    const { form: f } = await newCustomer();
    const code = async (response: Response) => [response.status, (await response.json()).error.code];
    expect(await code(await sendJson("f_missing", { a: "b" }))).toEqual([404, "form_not_found"]);
    expect(await code(await sendJson(f.id, { message: "  " }))).toEqual([400, "empty"]);
    expect(await code(await sendJson(f.id, [1]))).toEqual([400, "invalid_body"]);
    expect(await code(await sendJson(f.id, { message: "x".repeat(70_000) }))).toEqual([413, "too_large"]);
    expect(await code(await send(f.id, "hi", { "content-type": "text/plain", accept: "application/json" }))).toEqual([415, "unsupported_type"]);
    const upload = new FormData();
    upload.set("file", new File(["data"], "a.txt"));
    expect(await code(await send(f.id, upload, { accept: "application/json" }))).toEqual([415, "files_not_supported"]);
  });

  it("respects a closed form and the allowed website", async () => {
    const { form: f } = await newCustomer();
    await db.update(form).set({ allowedOrigin: "https://shop.example" }).where(eq(form.id, f.id));
    expect((await sendJson(f.id, { a: "1" }, { origin: "https://other.example" })).status).toBe(403);
    expect((await sendJson(f.id, { a: "1" }, { origin: "https://shop.example" })).status).toBe(201);
    await db.update(form).set({ active: false }).where(eq(form.id, f.id));
    expect((await sendJson(f.id, { a: "1" }, { origin: "https://shop.example" })).status).toBe(403);
  });

  it("files spam without using the limit", async () => {
    const { form: f, ws } = await newCustomer();
    expect((await sendJson(f.id, { message: "hi", _gotcha: "bot" })).status).toBe(201);
    expect((await rows(f.id))[0].status).toBe("spam");
    expect(await used(ws.id)).toBe(0);
  });

  it("slows down one address", async () => {
    const { form: f } = await newCustomer();
    const results = [];
    for (let i = 0; i < 12; i++) results.push((await sendJson(f.id, { i }, { "cf-connecting-ip": "203.0.113.9" })).status);
    expect(results.filter((s) => s === 201).length).toBeLessThanOrEqual(11); // 10 per window; the window may turn once
    expect(results).toContain(429);
  });

  it("holds messages over the limit, then refuses, even when they arrive together", async () => {
    const { form: f, ws } = await newCustomer();
    await db.insert(usage).values({ workspaceId: ws.id, period: usagePeriod(), count: 48 });
    const results = await Promise.all(Array.from({ length: 20 }, (_, i) => sendJson(f.id, { i })));
    const statuses = results.map((r) => r.status);
    expect(statuses.filter((s) => s === 201)).toHaveLength(12); // 60 allowed in total
    expect(statuses.filter((s) => s === 429)).toHaveLength(8);
    const saved = await rows(f.id);
    expect(saved.filter((r) => !r.held)).toHaveLength(2);
    expect(saved.filter((r) => r.held)).toHaveLength(10);
    expect(await used(ws.id)).toBe(60);
  });
});
