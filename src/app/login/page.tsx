import { asc } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { devLoginEnabled, supabaseEnabled } from "@/lib/supabase/config";
import { supabaseSettingNames } from "@/lib/supabase/env";
import { SIGN_IN_EMAILS_FOR_EVERYONE } from "@/lib/email-policy";
import { devSignIn, sendSignInCode, verifySignInCode } from "@/app/actions";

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
        <p className="card-panel">Your login works, but you aren&apos;t on a team in a current league. Ask your captain to add you to the roster.</p>
      )}
      {sp.error === "link" && <p role="alert" className="card-panel">That sign-in link didn&apos;t work. It may have expired, or opened in a different browser from the one you asked in. Ask for a new one below.</p>}
      {supabaseEnabled && !SIGN_IN_EMAILS_FOR_EVERYONE && (
        <p className="card-panel">This site is in demo mode, so sign-in emails only go to the site&apos;s owner for now.</p>
      )}
      {supabaseEnabled && sp.sent && (
        <form action={verifySignInCode} className="card space-y-3">
          <p>If that email belongs to someone in a league, a sign-in email is on its way. Type the code from it here. If it has a link instead, open the link in this browser.</p>
          {sp.error === "code" && <p role="alert" className="text-sm text-alert">That code didn&apos;t work. Check it, or ask for a new one below.</p>}
          <label className="block">
            <span className="label">Code</span>
            <input name="code" required inputMode="numeric" autoComplete="one-time-code" maxLength={12} autoFocus className="input mt-1 w-full text-lg tracking-widest" />
          </label>
          <button className="btn">Sign in</button>
          <p className="muted text-sm">You&apos;ll stay signed in on this device until you sign out.</p>
        </form>
      )}
      {supabaseEnabled && (
        <form action={sendSignInCode} className="card space-y-3">
          <label className="block">
            <span className="label">Email</span>
            <input name="email" type="email" required className="input mt-1 w-full" autoComplete="email" />
          </label>
          <button className={sp.sent ? "btn-outline" : "btn"}>{sp.sent ? "Email me a new code" : "Email me a code"}</button>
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
