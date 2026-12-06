/**
 * Finds the Supabase settings however the hosting integration named them.
 * The Vercel integration can add a prefix (e.g. STORAGE_SUPABASE_URL) or skip
 * the NEXT_PUBLIC_ names, so we match on the end of the name. Values are read
 * at run time (dynamic lookup), never baked into the build.
 */
function env(): Record<string, string | undefined> {
  return process["env"];
}

function findBySuffix(suffixes: string[]): string | undefined {
  const e = env();
  for (const s of suffixes) if (e[s]) return e[s];
  for (const s of suffixes) {
    const name = Object.keys(e).sort().find((k) => k.endsWith(`_${s}`) && e[k]);
    if (name) return e[name];
  }
  return undefined;
}

export function supabaseUrlFromEnv(): string | undefined {
  const url = findBySuffix(["NEXT_PUBLIC_SUPABASE_URL", "SUPABASE_URL"]);
  if (url) return url;
  const ref = findBySuffix(["SUPABASE_PROJECT_REF"]);
  return ref ? `https://${ref}.supabase.co` : undefined;
}

/** Public key: "publishable" (new) or "anon" (older) */
export function supabasePublicKeyFromEnv(): string | undefined {
  return findBySuffix([
    "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
    "NEXT_PUBLIC_SUPABASE_ANON_KEY",
    "SUPABASE_PUBLISHABLE_KEY",
    "SUPABASE_ANON_KEY",
  ]);
}

/** Server-only key for Storage */
export function supabaseSecretKeyFromEnv(): string | undefined {
  return findBySuffix(["SUPABASE_SECRET_KEY", "SUPABASE_SERVICE_ROLE_KEY"]);
}

/** Names (never values) of Supabase-looking settings, to help diagnose setup */
export function supabaseSettingNames(): string[] {
  return Object.keys(env()).filter((k) => k.includes("SUPABASE")).sort();
}
