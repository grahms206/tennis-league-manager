/**
 * Database URL. Locally: DATABASE_URL. On Vercel with the Supabase
 * integration: POSTGRES_URL (pooled, for the app) and
 * POSTGRES_URL_NON_POOLING (direct, for migrations).
 */
export function databaseUrl(kind: "app" | "migrate" = "app"): string | undefined {
  const raw = process.env.DATABASE_URL
    ?? (kind === "migrate" ? process.env.POSTGRES_URL_NON_POOLING ?? process.env.POSTGRES_URL : process.env.POSTGRES_URL ?? process.env.POSTGRES_URL_NON_POOLING);
  if (!raw) return undefined;
  // Supabase adds parameters (e.g. supa=base-pooler.x) that Postgres clients reject; keep only sslmode
  const u = new URL(raw);
  for (const k of [...u.searchParams.keys()]) if (k !== "sslmode") u.searchParams.delete(k);
  return u.toString();
}
