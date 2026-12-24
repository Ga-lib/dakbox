import "server-only";
import { and, count, eq } from "drizzle-orm";
import { db } from "@/db";
import { form, submission, workspace } from "@/db/schema";
import { newId } from "./ids";
import { PLANS } from "./plans";
import { HONEYPOT, looksLikeSpam } from "./spam";
import { countMessage } from "./workspaces";

const MAX_BYTES = 64 * 1024;
const MAX_FIELDS = 50;
const MAX_VALUE = 10_000;
const MAX_SPAM_KEPT = 200;

export class IntakeError extends Error {
  constructor(readonly status: number, readonly code: string, message: string) { super(message); }
}

/** Reads the body with a hard size cap, without trusting the content-length header. */
async function readBody(request: Request) {
  const chunks: Uint8Array[] = [];
  let size = 0;
  const reader = request.body?.getReader();
  if (!reader) return new Uint8Array();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > MAX_BYTES) {
      await reader.cancel();
      throw new IntakeError(413, "too_large", "A message can be at most 64 KB.");
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks);
}

export async function parseMessage(request: Request) {
  const type = request.headers.get("content-type") ?? "";
  const body = await readBody(request);
  const fields: [string, string][] = [];

  if (type.includes("application/json")) {
    let json: unknown;
    try { json = JSON.parse(Buffer.from(body).toString("utf8")); } catch { json = null; }
    if (!json || typeof json !== "object" || Array.isArray(json)) {
      throw new IntakeError(400, "invalid_body", "Send a JSON object with your form fields.");
    }
    for (const [key, value] of Object.entries(json)) {
      if (value === null || value === undefined) continue;
      fields.push([key, typeof value === "object" ? JSON.stringify(value) : String(value)]);
    }
  } else if (type.includes("application/x-www-form-urlencoded") || type.includes("multipart/form-data")) {
    let parsed: FormData;
    try {
      parsed = await new Response(new Uint8Array(body), { headers: { "content-type": type } }).formData();
    } catch {
      throw new IntakeError(400, "invalid_body", "The form data could not be read.");
    }
    for (const [key, value] of parsed) {
      if (typeof value !== "string") {
        if (value.size === 0) continue; // an empty file input
        throw new IntakeError(415, "files_not_supported", "File uploads are not supported.");
      }
      fields.push([key, value]);
    }
  } else {
    throw new IntakeError(415, "unsupported_type", "Send form data or JSON.");
  }

  if (fields.length > MAX_FIELDS) throw new IntakeError(400, "too_many_fields", `Send at most ${MAX_FIELDS} fields.`);

  const collected = new Map<string, string>();
  let honeypot: string | undefined;
  for (const [rawKey, rawValue] of fields) {
    // PostgreSQL text cannot hold NUL characters.
    const key = rawKey.replaceAll("\0", "").slice(0, 100);
    const value = rawValue.replaceAll("\0", "").slice(0, MAX_VALUE);
    if (key === HONEYPOT) honeypot = value;
    else if (key && !key.startsWith("_")) {
      const earlier = collected.get(key); // checkboxes repeat the same name
      collected.set(key, earlier ? `${earlier}, ${value}` : value);
    }
  }
  const data = Object.fromEntries(collected);
  if (!Object.values(data).some((value) => value.trim())) {
    throw new IntakeError(400, "empty", "The message is empty.");
  }
  return { data, honeypot };
}

export async function findForm(id: string) {
  const [row] = await db.select({ form, plan: workspace.plan, isDemo: workspace.isDemo }).from(form)
    .innerJoin(workspace, eq(workspace.id, form.workspaceId)).where(eq(form.id, id));
  return row;
}

export type FoundForm = NonNullable<Awaited<ReturnType<typeof findForm>>>;

export async function saveMessage(found: FoundForm, message: Awaited<ReturnType<typeof parseMessage>>, origin: string | null) {
  const plan = PLANS[found.plan];
  const base = {
    id: newId("msg"), formId: found.form.id, workspaceId: found.form.workspaceId, data: message.data,
    origin: origin?.slice(0, 200) ?? null,
  };

  const bytes = Buffer.byteLength(JSON.stringify(message.data));

  if (looksLikeSpam(message.data, message.honeypot)) {
    // Spam does not use up the monthly limit. Past the cap it is dropped, so it cannot fill the database.
    const [{ n }] = await db.select({ n: count() }).from(submission)
      .where(and(eq(submission.formId, found.form.id), eq(submission.status, "spam")));
    const fits = n < MAX_SPAM_KEPT && (await countMessage(db, found.form.workspaceId, { bytes, spam: true }, plan)) !== null;
    if (fits) await db.insert(submission).values({ ...base, status: "spam" });
    return { id: base.id, status: "spam" as const, held: false };
  }

  return db.transaction(async (tx) => {
    const used = await countMessage(tx, found.form.workspaceId, { bytes }, plan);
    if (used === null) throw new IntakeError(429, "quota_exceeded", "This form has reached its monthly limit.");
    const held = used > plan.messages;
    await tx.insert(submission).values({ ...base, held });
    return { id: base.id, status: "new" as const, held };
  });
}
