export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { checkEnv } = await import("./lib/env");
  checkEnv();
  const { runMigrations } = await import("./db");
  await runMigrations();
  const { seedSampleData } = await import("./db/sample");
  await seedSampleData();
}
