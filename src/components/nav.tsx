import Link from "next/link";
import { getCurrentUser, isLeagueAdmin, captainTeamIds } from "@/lib/auth";
import { getSeasonContext } from "@/lib/context";
import { pickSeason, signOut } from "@/app/actions";
import { NavLinks } from "./nav-links";

export async function Nav() {
  const user = await getCurrentUser();
  const ctx = user ? await getSeasonContext() : null;
  const admin = ctx ? isLeagueAdmin(user, ctx.league.id) : false;
  const captain = captainTeamIds(user).length > 0;
  const links: [string, string][] = [
    ["/", "This week"], ["/availability", "Schedule & Availability"], ["/standings", "Standings"],
    ["/players", "Players"], ["/stats", "Stats"],
  ];
  if (user?.playerId || captain || admin) links.splice(2, 0, ["/lineup", "Lineup"]);
  if (captain) links.push(["/my-team", "My team"]);
  if (admin) links.push(["/admin", "Admin"]);
  return (
    <header className="relative overflow-hidden border-b-2 border-gold/70 bg-gradient-to-br from-court-dark via-court to-court-dark text-white shadow-md">
      <div className="relative mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-4">
        <Link href="/" className="flex items-center gap-2 text-white hover:no-underline">
          <svg aria-hidden viewBox="0 0 24 24" className="h-7 w-7">
            <circle cx="12" cy="12" r="11" fill="#e3f03c" />
            <path d="M3.5 6.5c4 2.5 4 8.5 0 11M20.5 6.5c-4 2.5-4 8.5 0 11" fill="none" stroke="white" strokeWidth="1.6" />
          </svg>
          <span className="font-display text-2xl font-bold tracking-tight">STC Men&apos;s &amp; Women&apos;s Nights</span>
        </Link>
        {user && (
          <NavLinks links={links} />
        )}
        <div className="ml-auto flex items-center gap-3 text-sm">
          {ctx && (
            <form action={pickSeason}>
              <select name="season" defaultValue={ctx.season.id} className="rounded-md bg-white/10 px-2 py-1 text-white"
                aria-label="League and season">
                {ctx.all.map((x) => (
                  <option key={x.id} value={x.id} className="text-ink">{x.leagueName} · {x.name}</option>
                ))}
              </select>
              <button className="ml-1 rounded bg-white/15 px-2 py-1 text-xs">Go</button>
            </form>
          )}
          {user ? (
            <form action={signOut}><button className="text-white/80 hover:text-white">Sign out</button></form>
          ) : (
            <Link href="/login" className="text-white">Sign in</Link>
          )}
        </div>
      </div>
    </header>
  );
}
