import Link from "next/link";
import { notFound } from "next/navigation";
import { requireLeague, requireMember } from "@/lib/auth";
import { leagueIdOfSeason } from "@/lib/league-of";
import { getSchedule, getTeamDetail } from "@/lib/queries";
import { fmtDate, fmtPts, fmtTime } from "@/lib/format";
import { Score, StatusChip } from "@/components/bits";

export default async function TeamPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireMember();
  const { id } = await params;
  const d = await getTeamDetail(id);
  if (!d) notFound();
  requireLeague(user, await leagueIdOfSeason(d.team.seasonId));
  const matches = await getSchedule(d.team.seasonId, { teamId: id });
  const captains = d.roster.filter((r) => r.entry.isCaptain).map((r) => r.player.fullName);
  return (
    <div className="space-y-6">
      <div>
        <h1>{d.team.label}</h1>
        {captains.length > 0 && <p className="muted">Captains: {captains.join(", ")}</p>}
        <div className="mt-2 flex gap-2">
          <Link className="btn-outline" href={`/stats?team=${id}`}>Team stats</Link>
          <Link className="btn-outline" href={`/schedule?team=${id}`}>Schedule</Link>
        </div>
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="card overflow-x-auto">
          <h2>Roster</h2>
          <table className="tbl mt-2">
            <thead><tr><th>Player</th><th className="n">NTRP</th><th className="n">Courts</th><th className="n">Won</th><th className="n">Points</th></tr></thead>
            <tbody>
              {d.roster.map(({ entry, player }) => {
                const st = d.stats.get(player.id);
                return (
                  <tr key={entry.id}>
                    <td>
                      <Link href={`/players/${player.id}`}>{player.fullName}</Link>
                      {entry.isCaptain && <span className="chip-green ml-1">captain</span>}
                      {entry.kind === "sub" && <span className="chip ml-1">sub</span>}
                    </td>
                    <td className="n">{entry.rating?.toFixed(1) ?? "–"}</td>
                    <td className="n">{st?.lines ?? 0}</td>
                    <td className="n">{st?.wins ?? 0}</td>
                    <td className="n">{fmtPts(st?.points ?? 0)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
        <section className="card overflow-x-auto">
          <h2>Matches</h2>
          <table className="tbl mt-2">
            <thead><tr><th>Wk</th><th>Date</th><th>Opponent</th><th>Score</th><th></th></tr></thead>
            <tbody>
              {matches.map((m) => {
                const isHome = m.homeTeamId === id;
                const ours = isHome ? m.homePoints : m.awayPoints, theirs = isHome ? m.awayPoints : m.homePoints;
                return (
                  <tr key={m.id}>
                    <td>{m.week}</td>
                    <td className="whitespace-nowrap">{fmtDate(m.matchDate)} {fmtTime(m.startTime)}</td>
                    <td>{isHome ? "v" : "@"} {isHome ? m.awayName : m.homeName}</td>
                    <td><Link href={`/matches/${m.id}`}><Score home={ours} away={theirs} /></Link></td>
                    <td>{m.status !== "confirmed" && m.status !== "scheduled" && <StatusChip status={m.status} />}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
      </div>
    </div>
  );
}
