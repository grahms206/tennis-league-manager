import Link from "next/link";
import { asc, eq } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { captainTeamIds, isCaptainOf, isLeagueAdmin, playerIdIn, requireMember } from "@/lib/auth";
import { getSeasonContext } from "@/lib/context";
import { getSchedule, teamCols } from "@/lib/queries";
import { getLineup, nextMatchFor } from "@/lib/lineup";
import { fmtDate, fmtTime } from "@/lib/format";
import { Empty } from "@/components/bits";

export const metadata = { title: "Lineup" };

/** The full court-by-court lineup for your team's next match, once the captain publishes it */
export default async function LineupPage({ searchParams }: { searchParams: Promise<{ team?: string }> }) {
  const user = await requireMember();
  const ctx = await getSeasonContext();
  if (!ctx) return <Empty>No season yet.</Empty>;
  const admin = isLeagueAdmin(user, ctx.league.id);
  const seasonTeams = await db.select(teamCols()).from(s.teams).where(eq(s.teams.seasonId, ctx.season.id)).orderBy(asc(s.teams.name));
  const playerId = playerIdIn(user, ctx.league.id);
  const playerTeamIds = playerId
    ? (await db.select({ teamId: s.rosterEntries.teamId }).from(s.rosterEntries).where(eq(s.rosterEntries.playerId, playerId))).map((r) => r.teamId)
    : [];
  const myTeams = seasonTeams.filter((t) => playerTeamIds.includes(t.id) || captainTeamIds(user).includes(t.id));
  const { team: teamParam } = await searchParams;
  // Admins can look at any team; everyone else sees their own team(s)
  const shown = admin && teamParam ? seasonTeams.filter((t) => t.id === teamParam) : myTeams.length ? myTeams : admin ? seasonTeams.slice(0, 1) : [];
  const all = await getSchedule(ctx.season.id);

  const sections = await Promise.all(shown.map(async (team) => {
    const match = nextMatchFor(all, team.id);
    const lineup = match ? await getLineup(team.id, match.id, ctx.league.lineCourts) : null;
    return { team, match, lineup, canSeeDraft: admin || isCaptainOf(user, team.id) };
  }));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div><p className="muted">{ctx.league.name}, {ctx.season.name}</p><h1>Lineup</h1></div>
        {admin && (
          <form className="flex gap-2">
            <select name="team" defaultValue={teamParam ?? shown[0]?.id ?? ""} className="input">
              {seasonTeams.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
            </select>
            <button className="btn-outline">Show</button>
          </form>
        )}
      </div>
      {!sections.length && <Empty>You aren&apos;t on a team in {ctx.season.name} yet.</Empty>}
      {sections.map(({ team, match, lineup, canSeeDraft }) => {
        const published = !!lineup?.publishedAt;
        const visible = lineup && lineup.filled > 0 && (published || canSeeDraft);
        return (
          <section key={team.id} className="card space-y-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2>{team.label}</h2>
              {match && (
                <p className="text-sm text-soft">
                  Week {match.week} · {match.homeTeamId === team.id ? `v ${match.awayName}` : `@ ${match.homeName}`} · {fmtDate(match.matchDate)} · {fmtTime(match.startTime)}
                </p>
              )}
            </div>
            {!match && <p className="muted">No upcoming match.</p>}
            {match && !visible && <p className="muted">The captain hasn&apos;t published the lineup for this match yet.</p>}
            {match && visible && (
              <>
                {!published && <p className="chip-ball">Draft: only captains can see this until it&apos;s published</p>}
                <ol className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {lineup!.courts.map((c) => (
                    <li key={c.court} className="rounded-xl border border-rule bg-panel/60 p-3">
                      <div className="flex items-baseline justify-between">
                        <span className="font-display text-lg font-bold text-court-dark">Court {c.court}</span>
                        {c.physical && <span className="text-xs text-soft">Ct #{c.physical}</span>}
                      </div>
                      <p className="mt-1 text-sm">{c.players.length ? c.players.join(" & ") : <span className="text-soft">Not set</span>}</p>
                    </li>
                  ))}
                </ol>
                {canSeeDraft && <p className="text-sm"><Link href={`/my-team?team=${team.id}#lineup`}>Edit lineup on My team</Link></p>}
              </>
            )}
          </section>
        );
      })}
    </div>
  );
}
