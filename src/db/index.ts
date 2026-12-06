import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is not set");

// Reuse one client across hot reloads in dev
const g = globalThis as unknown as { __pg?: ReturnType<typeof postgres> };
// prepare:false keeps us compatible with Supabase's transaction pooler
const client = g.__pg ?? postgres(url, { prepare: false, max: 5 });
if (process.env.NODE_ENV !== "production") g.__pg = client;

export const db = drizzle(client, { schema, casing: "snake_case" });
export type DB = typeof db;
export { schema };
