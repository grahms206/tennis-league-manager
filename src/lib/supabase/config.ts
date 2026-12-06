export const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
/** Public key: "publishable" from the Vercel integration, or the older "anon" key */
export const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
export const supabaseEnabled = !!(supabaseUrl && supabaseAnonKey);
/** Local sign-in without email, for development only */
export const devLoginEnabled = !supabaseEnabled && process.env.DEV_LOGIN === "1" && process.env.NODE_ENV !== "production";
/** Where sign-in links send people back to */
export function siteUrl(fallbackOrigin: string): string {
  if (process.env.SITE_URL) return process.env.SITE_URL;
  if (process.env.VERCEL_PROJECT_PRODUCTION_URL) return `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`;
  return fallbackOrigin;
}
