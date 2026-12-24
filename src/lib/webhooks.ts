import "server-only";
import { lookup } from "node:dns";
import { request } from "node:https";
import { BlockList, isIP, type LookupFunction } from "node:net";
import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { form, submission, webhookDelivery } from "@/db/schema";
import { hmac, newId } from "./ids";

/* Customers choose these URLs, so a delivery must never reach a private network. */
const blocked = new BlockList();
for (const [net, bits] of [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12],
  ["192.0.0.0", 24], ["192.0.2.0", 24], ["192.88.99.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15],
  ["198.51.100.0", 24], ["203.0.113.0", 24], ["224.0.0.0", 4], ["240.0.0.0", 4],
] as const) blocked.addSubnet(net, bits, "ipv4");
const publicV6 = new BlockList();
publicV6.addSubnet("2000::", 3, "ipv6");
// Ranges inside 2000::/3 that can carry or stand for other addresses.
for (const [net, bits] of [["2001::", 23], ["2001:db8::", 32], ["2002::", 16]] as const) blocked.addSubnet(net, bits, "ipv6");

export function isPublicAddress(address: string) {
  const family = isIP(address);
  if (family === 4) return !blocked.check(address, "ipv4");
  if (family === 6) return publicV6.check(address, "ipv6") && !blocked.check(address, "ipv6");
  return false;
}

/** Returns the cleaned URL, or null when it is not a plain public https address. */
export function parseWebhookUrl(value: string) {
  let url: URL;
  try { url = new URL(value); } catch { return null; }
  const host = url.hostname;
  if (url.protocol !== "https:" || url.username || url.password || url.port) return null;
  if (isIP(host.replace(/^\[|\]$/g, "")) || !host.includes(".") || /\.(local|internal|localhost)$/i.test(host)) return null;
  return url.toString();
}

/** Checks the address that the connection really uses, so a DNS change after saving cannot get past it. */
const publicLookup: LookupFunction = (hostname, options, callback) => {
  lookup(hostname, { ...options, all: true }, (error, addresses) => {
    if (error) return callback(error, "", 0);
    if (!addresses.length || addresses.some(({ address }) => !isPublicAddress(address))) {
      return callback(new Error("Address is not public"), "", 0);
    }
    if (options.all) return (callback as unknown as (e: null, a: typeof addresses) => void)(null, addresses);
    callback(null, addresses[0].address, addresses[0].family);
  });
};

function post(url: string, body: string, headers: Record<string, string>): Promise<number> {
  return new Promise((resolve, reject) => {
    const req = request(url, {
      method: "POST", lookup: publicLookup, signal: AbortSignal.timeout(8_000),
      headers: { ...headers, "content-type": "application/json", "content-length": Buffer.byteLength(body), "user-agent": "Dakbox-Webhook/1" },
    }, (res) => {
      res.destroy(); // only the status matters; redirects are not followed
      resolve(res.statusCode ?? 0);
    });
    req.on("error", reject);
    req.end(body);
  });
}

export function signWebhook(secret: string, body: string, timestamp = Math.floor(Date.now() / 1000)) {
  return `t=${timestamp},v1=${hmac(secret, `${timestamp}.${body}`)}`;
}

const RETRY_DELAYS = [0, 2_000, 10_000];

/** Sends one message to the form's webhook, with up to three tries, and records the result. */
export async function deliverWebhook(submissionId: string) {
  const [row] = await db.select({ submission, form }).from(submission)
    .innerJoin(form, eq(form.id, submission.formId)).where(eq(submission.id, submissionId));
  if (!row?.form.webhookUrl || row.submission.held) return;

  const id = newId("whd");
  await db.insert(webhookDelivery).values({ id, formId: row.form.id, submissionId });
  const body = JSON.stringify({
    id, type: "message.received", form_id: row.form.id,
    message: { id: row.submission.id, created_at: row.submission.createdAt, fields: row.submission.data },
  });

  for (const delay of RETRY_DELAYS) {
    if (delay) await new Promise((resolve) => setTimeout(resolve, delay));
    let code: number | null = null;
    let error: string | null = null;
    try {
      code = await post(row.form.webhookUrl, body, { "dakbox-signature": signWebhook(row.form.webhookSecret, body) });
      if (code < 200 || code > 299) error = `The server answered ${code}`;
    } catch (cause) {
      error = cause instanceof Error && cause.message === "Address is not public" ? cause.message : "Could not connect";
    }
    await db.update(webhookDelivery).set({
      status: error ? "failed" : "delivered", attempts: sql`${webhookDelivery.attempts} + 1`, responseCode: code, error,
    }).where(eq(webhookDelivery.id, id));
    if (!error) return;
  }
}
