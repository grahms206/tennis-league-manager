import Link from "next/link";
import { canUseSite, getCurrentUser, isLeagueAdmin, captainTeamIds, playerIdIn } from "@/lib/auth";
import { getSeasonContext } from "@/lib/context";
import { pickSeason, signOut } from "@/app/actions";
import { NavLinks } from "./nav-links";
import { SeasonPicker } from "./season-picker";

export async function Nav() {
  const user = await getCurrentUser();
  const ctx = user ? await getSeasonContext() : null;
  const admin = ctx ? isLeagueAdmin(user, ctx.league.id) : false;
  const captain = captainTeamIds(user).length > 0;
  const links: [string, string][] = [
    ["/", "This week"], ["/availability", "Schedule & Availability"], ["/standings", "Standings"],
    ["/players", "Players"], ["/stats", "Stats"],
  ];
  if ((ctx && playerIdIn(user, ctx.league.id)) || captain || admin) links.splice(2, 0, ["/lineup", "Lineup"]);
  if (captain) links.push(["/my-team", "My team"]);
  if (admin) links.push(["/admin", "Admin"]);
  const picker = ctx && (
    <SeasonPicker action={pickSeason} value={ctx.season.id}
      options={ctx.all.map((x) => ({ id: x.id, label: `${x.leagueName}, ${x.name}` }))} />
  );
  return (
    <header className="bg-court-dark text-white">
      <div className="mx-auto flex max-w-6xl items-center gap-4 px-4 pt-4 pb-3">
        <Link href="/" className="flex min-w-0 items-center gap-2.5 text-white hover:no-underline">
          <svg aria-hidden viewBox="0 0 24 24" className="h-7 w-7 shrink-0">
            <circle cx="12" cy="12" r="11" fill="#dceb3a" />
            <path d="M3.5 6.5c4 2.5 4 8.5 0 11M20.5 6.5c-4 2.5-4 8.5 0 11" fill="none" stroke="#0f2e22" strokeOpacity=".35" strokeWidth="1.4" />
          </svg>
          <span className="truncate font-display text-lg font-bold tracking-tight sm:text-2xl">STC Men&apos;s &amp; Women&apos;s Nights</span>
        </Link>
        <div className="ml-auto flex shrink-0 items-center gap-3 text-sm">
          {picker && <div className="hidden sm:block">{picker}</div>}
          {user ? (
            <form action={signOut}><button className="whitespace-nowrap text-white/75 hover:text-white">Sign out</button></form>
          ) : (
            <Link href="/login" className="text-white">Sign in</Link>
          )}
        </div>
      </div>
      {picker && <div className="px-4 pb-3 sm:hidden">{picker}</div>}
      {canUseSite(user) && (
        <div className="border-t border-white/10">
          <div className="mx-auto max-w-6xl px-4">
            <NavLinks links={links} />
          </div>
        </div>
      )}
    </header>
  );
}
