import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

const ALPHABET = "23456789abcdefghjkmnpqrstuvwxyz"; // no look-alike characters

export function newId(prefix: string, length = 16) {
  let id = "";
  while (id.length < length) {
    for (const byte of randomBytes(length)) {
      // Bytes above the last full multiple are skipped to keep every character equally likely.
      if (byte < 248 && id.length < length) id += ALPHABET[byte % 31];
    }
  }
  return `${prefix}_${id}`;
}

export const newSecret = (prefix: string) => `${prefix}_${randomBytes(24).toString("base64url")}`;
export const sha256 = (value: string) => createHash("sha256").update(value).digest("hex");
export const hmac = (secret: string, value: string) => createHmac("sha256", secret).update(value).digest("hex");

export function safeEqual(a: string, b: string) {
  // Hashing first gives both sides the same length.
  return timingSafeEqual(Buffer.from(sha256(a)), Buffer.from(sha256(b)));
}
