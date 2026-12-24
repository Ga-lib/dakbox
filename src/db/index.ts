import "server-only";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import type { SQL } from "drizzle-orm";
import { drizzle as drizzlePglite } from "drizzle-orm/pglite";
import { migrate as migratePglite } from "drizzle-orm/pglite/migrator";
import { drizzle as drizzlePostgres, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import { migrate as migratePostgres } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import * as schema from "./schema";

export type Db = PostgresJsDatabase<typeof schema>;
export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

/**
 * With DATABASE_URL the app uses that PostgreSQL server. Without it, it starts an
 * embedded PostgreSQL (PGlite), so `npm run dev` and the tests need no setup.
 */
export const usesEmbeddedDb = !process.env.DATABASE_URL;

function connect(): Db {
  if (usesEmbeddedDb) {
    const dir = process.env.PGLITE_DIR ?? "memory://";
    return drizzlePglite({ client: new PGlite(dir), schema }) as unknown as Db;
  }
  const url = new URL(process.env.DATABASE_URL!);
  const isLocal = ["localhost", "127.0.0.1", "postgres"].includes(url.hostname);
  url.search = ""; // provider extras such as channel_binding are not PostgreSQL settings
  const client = postgres(url.toString(), {
    max: 8,
    idle_timeout: 60, // let a serverless database go to sleep
    connect_timeout: 20,
    prepare: false, // works through a transaction pooler
    ssl: isLocal ? false : "verify-full",
    onnotice: () => {},
  });
  return drizzlePostgres({ client, schema });
}

const store = globalThis as unknown as { __db?: Db; __migrated?: Promise<void> };

/** Connects on first use, so building the app never opens a database. */
export const db: Db = new Proxy({} as Db, {
  get(_, key) {
    store.__db ??= connect();
    const value = Reflect.get(store.__db, key, store.__db);
    return typeof value === "function" ? value.bind(store.__db) : value;
  },
});

/** Runs a raw query. The two drivers wrap their rows differently. */
export async function query<T>(statement: SQL, on: Db | Tx = db): Promise<T[]> {
  const result = (await on.execute(statement)) as unknown;
  return (Array.isArray(result) ? [...result] : (result as { rows: unknown[] }).rows) as T[];
}

export function runMigrations(): Promise<void> {
  const migrationsFolder = path.join(process.cwd(), "drizzle");
  store.__migrated ??= (async () => {
    store.__db ??= connect();
    if (usesEmbeddedDb) await migratePglite(store.__db as never, { migrationsFolder });
    else await migratePostgres(store.__db, { migrationsFolder });
  })();
  return store.__migrated;
}
