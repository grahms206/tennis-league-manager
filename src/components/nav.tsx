import Link from "next/link";
import { getCurrentUser, isLeagueAdmin, captainTeamIds } from "@/lib/auth";
import { getSeasonContext } from "@/lib/context";
import { pickSeason, signOut } from "@/app/actions";

export async function Nav() {
  const user = await getCurrentUser();
  const ctx = user ? await getSeasonContext() : null;
  const admin = ctx ? isLeagueAdmin(user, ctx.league.id) : false;
  const captain = captainTeamIds(user).length > 0;
  const links: [string, string][] = [
    ["/", "This week"], ["/schedule", "Schedule"], ["/standings", "Standings"], ["/teams", "Teams"],
    ["/players", "Players"], ["/stats", "Stats"],
  ];
  if (user?.playerId) links.push(["/availability", "Availability"]);
  if (captain) links.push(["/my-team", "My team"]);
  if (admin) links.push(["/admin", "Admin"]);
  return (
    <header className="bg-court text-white">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-5 gap-y-2 px-4 py-3">
        <Link href="/" className="text-lg font-extrabold text-white hover:no-underline">STC Leagues</Link>
        {user && (
          <nav className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
            {links.map(([href, label]) => (
              <Link key={href} href={href} className="text-white/90 hover:text-white">{label}</Link>
            ))}
          </nav>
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
