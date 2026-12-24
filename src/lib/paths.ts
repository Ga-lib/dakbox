/** Accepts only a path on this site, so a crafted link cannot send people elsewhere after sign-in. */
export function safePath(value: unknown, fallback = "/app") {
  if (typeof value !== "string" || !value.startsWith("/")) return fallback;
  try {
    const url = new URL(value, "http://local.invalid");
    return url.origin === "http://local.invalid" ? url.pathname + url.search : fallback;
  } catch {
    return fallback;
  }
}
