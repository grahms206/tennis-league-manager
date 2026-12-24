import Link from "next/link";
import { redirect } from "next/navigation";
import { requireMember, isCaptainOf, isLeagueAdmin, playerIdIn } from "@/lib/auth";
import { getSeasonContext } from "@/lib/context";
import { getMyAvailability, getTeamAvailability, gridMatches } from "@/lib/availability";
import { fmtDate } from "@/lib/format";
import { MyAvailabilityGrid } from "@/components/my-availability-grid";
import { TeamAvailabilityGrid } from "@/components/team-availability-grid";

export const metadata = { title: "Schedule & Availability" };

export default async function AvailabilityPage() {
  const user = await requireMember();
  const ctx = await getSeasonContext();
  if (!ctx) redirect("/");
  const header = (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div>
        <p className="muted">{ctx.league.name}, {ctx.season.name}</p>
        <h1>Schedule &amp; Availability</h1>
      </div>
      <Link href="/schedule" className="btn-outline">League Schedule</Link>
    </div>
  );
  const playerId = playerIdIn(user, ctx.league.id);
  if (!playerId) {
    return (
      <div className="space-y-3">
        {header}
        <p className="card-panel">Your sign-in isn&apos;t linked to a player in this league, so there&apos;s no team schedule to show yet (League Schedule above has every match). Ask your captain to add your email on their team page. A league admin can also link you under Admin, People &amp; roles: enter your email, pick your name under &ldquo;Is this player&rdquo;, and add.</p>
      </div>
    );
  }
  const teams = await getMyAvailability(playerId, ctx.season.id);

  return (
    <div className="mx-auto max-w-3xl space-y-8">
      {header}
      {!teams.length && <p className="card-panel">You aren&apos;t on a team roster for {ctx.season.name}.</p>}
      {await Promise.all(teams.map(async ({ entryId, team, matches, byWeek, upcoming }) => {
        const past = matches.filter((m) => !upcoming.includes(m));
        const captain = isCaptainOf(user, team.id) || isLeagueAdmin(user, ctx.league.id);
        const teamGrid = upcoming.length ? await getTeamAvailability(team.id) : null;
        return (
          <div key={team.id} className="space-y-8">
            <section className="card space-y-3">
              <h2>My availability · {team.label}</h2>
              {upcoming.length
                ? <MyAvailabilityGrid entryId={entryId} matches={gridMatches(upcoming, team.id)} initial={byWeek} />
                : <p className="muted">No upcoming matches on the schedule.</p>}
              {past.length > 0 && (
                <details>
                  <summary className="cursor-pointer text-sm font-semibold">Earlier matches ({past.length})</summary>
                  <ul className="mt-2 space-y-1 text-sm">
                    {past.map((m) => (
                      <li key={m.id} className="flex justify-between gap-2">
                        <Link href={`/matches/${m.id}`}>{fmtDate(m.matchDate, { month: "short", day: "numeric" })} · {m.homeTeamId === team.id ? `v ${m.awayName}` : `@ ${m.homeName}`}</Link>
                        <span className="text-soft">{byWeek[m.week] === "yes" ? "Yes" : byWeek[m.week] === "maybe" ? "Maybe" : byWeek[m.week] === "no" ? "No" : "–"}</span>
                      </li>
                    ))}
                  </ul>
                </details>
              )}
            </section>
            {teamGrid && (
              <section className="card space-y-3">
                <h2>Team availability · {team.label}</h2>
                <TeamAvailabilityGrid teamId={team.id} matches={gridMatches(upcoming, team.id)} players={teamGrid.players} answer={teamGrid.answer} editable={captain} />
              </section>
            )}
          </div>
        );
      }))}
    </div>
  );
}
