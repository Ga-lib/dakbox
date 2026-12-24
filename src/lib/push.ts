import "server-only";
import { createECDH, hkdfSync } from "node:crypto";
import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import { sendNotification, WebPushError } from "web-push";
import { db } from "@/db";
import { member, pushDevice, session, user, type form } from "@/db/schema";
import { appUrl, authSecret } from "./env";
import { newId } from "./ids";
import { hit } from "./limits";
import { preview, sender } from "./sender";

const MAX_DEVICES = 10;

/** The key pair that signs notifications. It comes from AUTH_SECRET, so there is no extra setting to manage. */
function createKeys() {
  const curve = createECDH("prime256v1");
  curve.setPrivateKey(Buffer.from(hkdfSync("sha256", authSecret, "dakbox", "web-push-key", 32)));
  return { publicKey: curve.getPublicKey("base64url"), privateKey: curve.getPrivateKey().toString("base64url") };
}
let keys: ReturnType<typeof createKeys> | undefined;
const vapid = () => (keys ??= createKeys());
export const pushPublicKey = () => vapid().publicKey;

/** Browsers hand us the address to call. Only the real push services are accepted, never any other server. */
export function isPushService(endpoint: string) {
  let url: URL;
  try { url = new URL(endpoint); } catch { return false; }
  const host = url.hostname;
  return url.protocol === "https:" && !url.port && !url.username && (
    ["fcm.googleapis.com", "updates.push.services.mozilla.com", "web.push.apple.com"].includes(host)
    || host.endsWith(".notify.windows.com") || host.endsWith(".push.apple.com")
  );
}

type Device = { endpoint: string; p256dh: string; auth: string };

export async function addDevice(userId: string, sessionId: string, device: Device) {
  const owner = { userId, sessionId, p256dh: device.p256dh, auth: device.auth };
  await db.insert(pushDevice).values({ id: newId("dev"), endpoint: device.endpoint, ...owner })
    .onConflictDoUpdate({ target: pushDevice.endpoint, set: owner });
  const all = await db.select({ id: pushDevice.id }).from(pushDevice).where(eq(pushDevice.userId, userId)).orderBy(asc(pushDevice.createdAt));
  const extra = all.slice(0, -MAX_DEVICES).map((row) => row.id);
  if (extra.length) await db.delete(pushDevice).where(inArray(pushDevice.id, extra));
}

async function send(devices: (Device & { id: string })[], note: { title: string; body: string; url: string }) {
  await Promise.all(devices.map(async (device) => {
    try {
      await sendNotification(
        { endpoint: device.endpoint, keys: { p256dh: device.p256dh, auth: device.auth } }, JSON.stringify(note),
        { vapidDetails: { subject: appUrl.startsWith("https") ? appUrl : "https://dakbox.onrender.com", ...vapid() }, TTL: 86_400, urgency: "high", timeout: 10_000 },
      );
    } catch (error) {
      // 404 and 410 mean the person turned notifications off in the browser.
      if (error instanceof WebPushError && [404, 410].includes(error.statusCode)) {
        await db.delete(pushDevice).where(eq(pushDevice.id, device.id));
      } else {
        console.error("Notification failed", error instanceof WebPushError ? error.statusCode : "network");
      }
    }
  }));
}

const columns = { id: pushDevice.id, endpoint: pushDevice.endpoint, p256dh: pushDevice.p256dh, auth: pushDevice.auth };

/** Tells everyone in the workspace who turned notifications on. */
export async function notifyWorkspace(target: Pick<typeof form.$inferSelect, "id" | "name" | "workspaceId">, messageId: string, data: Record<string, string>) {
  const devices = await db.select(columns).from(pushDevice)
    .innerJoin(member, eq(member.userId, pushDevice.userId))
    .innerJoin(user, eq(user.id, pushDevice.userId))
    .innerJoin(session, eq(session.id, pushDevice.sessionId))
    .where(and(eq(member.workspaceId, target.workspaceId), isNull(user.suspendedAt)));
  // A busy form should not make a phone ring all day.
  if (!devices.length || !(await hit(`push:${target.workspaceId}`, 6, 60)).ok) return;
  await send(devices, {
    title: `${sender(data).slice(0, 60)}, ${target.name}`, body: preview(data).slice(0, 160),
    url: `/app/forms/${target.id}?m=${messageId}`,
  });
}

export async function sendTestNotification(userId: string) {
  const devices = await db.select(columns).from(pushDevice).where(eq(pushDevice.userId, userId));
  await send(devices, { title: "Notifications are on", body: "New messages will show up like this.", url: "/app" });
}
