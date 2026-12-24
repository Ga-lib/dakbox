import { beforeAll, vi } from "vitest";

// Each test file gets its own in-memory PostgreSQL, unless TEST_DATABASE_URL points at a real one.
if (process.env.TEST_DATABASE_URL) process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
else delete process.env.DATABASE_URL;
process.env.STRIPE_SECRET_KEY = "sk_test_placeholder";
process.env.STRIPE_WEBHOOK_SECRET = "whsec_test";
vi.mock("next/server", async (original) => ({ ...(await original<object>()), after: () => {} }));

beforeAll(async () => {
  const { runMigrations } = await import("@/db");
  await runMigrations();
});
