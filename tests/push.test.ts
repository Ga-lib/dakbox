import { and, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db";
import { hitCounter, pushDevice, session, usage, user } from "@/db/schema";
import { GET as usageRoute } from "@/app/api/v1/usage/route";
import { newId } from "@/lib/ids";
import { findForm, saveMessage } from "@/lib/intake";
import { PLANS, usagePeriod } from "@/lib/plans";
import { addDevice, isPushService, notifyWorkspace, pushPublicKey } from "@/lib/push";
import { replyLink } from "@/lib/sender";
import { newCustomer } from "./helpers";

const sent = vi.hoisted(() => ({ calls: [] as { endpoint: string; note: { title: string; body: string; url: string } }[], fail: 0 }));
vi.mock("web-push", async (original) => {
  const real = await original<typeof import("web-push")>();
  return {
    ...real,
    sendNotification: async (device: { endpoint: string; keys: { p256dh: string; auth: string } }, payload: string, options: never) => {
      real.generateRequestDetails(device, payload, options); // encrypts and signs for real, so bad keys fail here
      if (sent.fail) throw Object.assign(Object.create(real.WebPushError.prototype), { statusCode: sent.fail });
      sent.calls.push({ endpoint: device.endpoint, note: JSON.parse(payload) });
    },
  };
});

// A valid public key and secret, the kind a browser makes.
const { createECDH, randomBytes } = await import("node:crypto");
function browserDevice() {
  const curve = createECDH("prime256v1");
  curve.generateKeys();
  return { endpoint: `https://fcm.googleapis.com/fcm/send/${newId("d")}`, p256dh: curve.getPublicKey("base64url"), auth: randomBytes(16).toString("base64url") };
}
async function signedIn(userId: string) {
  const id = newId("s");
  await db.insert(session).values({ id, token: id, userId, expiresAt: new Date(Date.now() + 1e7) });
  return id;
}

beforeEach(() => { sent.calls = []; sent.fail = 0; });

describe("notifications", () => {
  it("only accepts real push services", () => {
    for (const ok of ["https://fcm.googleapis.com/fcm/send/x", "https://updates.push.services.mozilla.com/wpush/v2/x", "https://web.push.apple.com/x", "https://sg2p.notify.windows.com/w/?token=x"]) expect(isPushService(ok)).toBe(true);
    for (const bad of ["http://fcm.googleapis.com/x", "https://fcm.googleapis.com.evil.example/x", "https://evilnotify.windows.com/x", "https://169.254.169.254/", "https://fcm.googleapis.com:8080/x", "x"]) expect(isPushService(bad)).toBe(false);
    expect(Buffer.from(pushPublicKey(), "base64url")).toHaveLength(65);
  });

  it("reaches the workspace's people and nobody else", async () => {
    const a = await newCustomer(), b = await newCustomer();
    const device = browserDevice();
    await addDevice(a.owner.id, await signedIn(a.owner.id), device);
    await addDevice(b.owner.id, await signedIn(b.owner.id), browserDevice());
    await notifyWorkspace(a.form, "msg_1", { name: "Rina", message: "Do you make cakes?" });
    expect(sent.calls).toEqual([{ endpoint: device.endpoint, note: { title: "Rina, Contact", body: "Do you make cakes?", url: `/app/forms/${a.form.id}?m=msg_1` } }]);
  });

  it("stops after signing out, and forgets a device that is gone", async () => {
    const c = await newCustomer();
    const first = await signedIn(c.owner.id);
    await addDevice(c.owner.id, first, browserDevice());
    await db.delete(session).where(eq(session.id, first));
    await notifyWorkspace(c.form, "m", { a: "b" });
    expect(sent.calls).toHaveLength(0);

    await addDevice(c.owner.id, await signedIn(c.owner.id), browserDevice());
    sent.fail = 410;
    await notifyWorkspace(c.form, "m", { a: "b" });
    expect(await db.select().from(pushDevice).where(eq(pushDevice.userId, c.owner.id))).toHaveLength(0);
  });

  it("does not ring more than six times a minute", async () => {
    const c = await newCustomer();
    await addDevice(c.owner.id, await signedIn(c.owner.id), browserDevice());
    await db.insert(hitCounter).values({ key: `push:${c.ws.id}`, windowStart: new Date(Math.floor(Date.now() / 60_000) * 60_000), count: 6 });
    await notifyWorkspace(c.form, "m", { a: "b" });
    expect(sent.calls).toHaveLength(0);
  });
});

describe("limits that protect the service", () => {
  it("refuses text over the monthly storage, also as spam", async () => {
    const c = await newCustomer();
    const found = (await findForm(c.form.id))!;
    const big = { data: { message: "x".repeat(9_000) }, honeypot: undefined };
    await saveMessage(found, big, null);
    const mine = and(eq(usage.workspaceId, c.ws.id), eq(usage.period, usagePeriod()));
    const [first] = await db.select().from(usage).where(mine);
    expect(first).toMatchObject({ count: 1 });
    expect(first.bytes).toBeGreaterThan(9_000);
    await db.update(usage).set({ bytes: PLANS.free.storageMb * 1024 * 1024 - 100 }).where(mine);
    await expect(saveMessage(found, big, null)).rejects.toMatchObject({ code: "quota_exceeded" });
    await saveMessage(found, { ...big, honeypot: "bot" }, null);
    expect((await db.select().from(usage).where(mine))[0]).toMatchObject({ count: 1, bytes: 1024 * 1024 - 100 });
  });

  it("stops the API keys of a suspended owner", async () => {
    const c = await newCustomer();
    const call = () => usageRoute(new Request("http://localhost/x", { headers: { authorization: `Bearer ${c.key}` } }), { params: Promise.resolve({}) });
    expect((await call()).status).toBe(200);
    await db.update(user).set({ suspendedAt: new Date() }).where(eq(user.id, c.owner.id));
    expect((await call()).status).toBe(403);
  });
});

describe("reply link", () => {
  it("fills in the subject and quotes the message", () => {
    const link = new URL(replyLink({ name: "Rina", email: " rina@example.com ", message: "Hi & bye?\nLine 2" }, "Contact")!);
    expect(link.pathname).toBe("rina@example.com");
    expect(link.searchParams.get("subject")).toBe("Re: Contact");
    expect(link.searchParams.get("body")).toContain("> Hi & bye?\r\n> Line 2");
  });
  it("ignores an address that tries to add more people", () => {
    expect(replyLink({ email: "a@example.com?bcc=b@example.com" }, "x")).toBeNull();
    expect(replyLink({ email: "a@example.com,b@example.com" }, "x")).toBeNull();
    expect(replyLink({ message: "no address" }, "x")).toBeNull();
  });
});
