import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";
import { databaseUrl } from "./url";

// Connects lazily: a missing URL only fails when a query runs, so the app can
// still build before the database is attached.
const url = databaseUrl("app") ?? "postgres://not-configured@localhost:1/none";
const isLocal = /@(localhost|127\.0\.0\.1)[:/]/.test(url);

// Reuse one client across hot reloads in dev
const g = globalThis as unknown as { __pg?: ReturnType<typeof postgres> };
// prepare:false keeps us compatible with Supabase's transaction pooler
const client = g.__pg ?? postgres(url, { prepare: false, max: 5, ssl: isLocal ? false : "require" });
if (process.env.NODE_ENV !== "production") g.__pg = client;

export const db = drizzle(client, { schema, casing: "snake_case" });
export type DB = typeof db;
export { schema };
