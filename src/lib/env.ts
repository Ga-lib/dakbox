import "server-only";

export const appUrl = (process.env.APP_URL ?? process.env.RENDER_EXTERNAL_URL ?? "http://localhost:3000").replace(/\/$/, "");

const DEV_SECRET = "development-only-secret-do-not-use-in-production";
export const authSecret = process.env.AUTH_SECRET ?? DEV_SECRET;

/** Stops a production server that would run with a known secret. */
export function checkEnv() {
  if (process.env.NODE_ENV !== "production") return;
  if (authSecret === DEV_SECRET || authSecret.length < 32) {
    throw new Error("Set AUTH_SECRET to a random value of at least 32 characters.");
  }
  if (process.env.STRIPE_SECRET_KEY && !process.env.STRIPE_WEBHOOK_SECRET) {
    throw new Error("STRIPE_WEBHOOK_SECRET is needed together with STRIPE_SECRET_KEY.");
  }
}
