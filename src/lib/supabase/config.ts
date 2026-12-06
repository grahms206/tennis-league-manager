export const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
export const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
export const supabaseEnabled = !!(supabaseUrl && supabaseAnonKey);
/** Local sign-in without email, for development only */
export const devLoginEnabled = !supabaseEnabled && process.env.DEV_LOGIN === "1" && process.env.NODE_ENV !== "production";
