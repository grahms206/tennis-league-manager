import { asc } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { devLoginEnabled, supabaseEnabled } from "@/lib/supabase/config";
import { supabaseSettingNames } from "@/lib/supabase/env";
import { devSignIn, sendMagicLink } from "@/app/actions";

export const metadata = { title: "Sign in" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const sp = await searchParams;
  const devUsers = devLoginEnabled
    ? await db.select({ email: s.appUsers.email }).from(s.appUsers).orderBy(asc(s.appUsers.email))
    : [];
  return (
    <div className="mx-auto max-w-md space-y-6">
      <h1>Sign in</h1>
      {sp.error === "no-access" && (
        <p className="card-panel">Your login works, but you haven&apos;t been added to a league yet. Ask your league admin to add you.</p>
      )}
      {sp.sent && <p className="card-panel">If that email belongs to a club member, a sign-in link is on its way. Check your inbox.</p>}
      {supabaseEnabled && (
        <form action={sendMagicLink} className="card space-y-3">
          <label className="block">
            <span className="label">Email</span>
            <input name="email" type="email" required className="input mt-1 w-full" autoComplete="email" />
          </label>
          <button className="btn">Email me a sign-in link</button>
        </form>
      )}
      {devLoginEnabled && (
        <form action={devSignIn} className="card space-y-3">
          <p className="muted">Local development: sign in as any seeded user, no email needed.</p>
          <select name="email" className="input w-full">
            {devUsers.map((u) => <option key={u.email}>{u.email}</option>)}
          </select>
          <button className="btn">Sign in</button>
        </form>
      )}
      {!supabaseEnabled && !devLoginEnabled && (
        <div className="card-panel space-y-2">
          <p>Sign-in isn&apos;t configured. Set the Supabase environment variables.</p>
          <p className="muted text-sm">Supabase settings found: {supabaseSettingNames().join(", ") || "none"}</p>
        </div>
      )}
    </div>
  );
}
