import Link from "next/link";
import { notFound } from "next/navigation";
import { requireLeague, requireMember } from "@/lib/auth";
import { getFacts, getPlayer, groupBy, summarize } from "@/lib/queries";
import { getSeasonContext } from "@/lib/context";
import { fmtDate, fmtPts, signed } from "@/lib/format";
import { Stat } from "@/components/bits";
import { CourtBars } from "@/components/court-bars";

export default async function PlayerPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireMember();
  const { id } = await params;
  const d = await getPlayer(id);
  if (!d) notFound();
  requireLeague(user, d.player.leagueId);
  const ctx = await getSeasonContext();
  const facts = await getFacts({ leagueIds: user.leagueIds, playerId: id, includeForfeits: true });
  const played = facts.filter((f) => !f.forfeit);
  const sum = summarize(played);
  const partners = groupBy(played, (r) => r.partner_id, (r) => r.partner_name ?? "?").sort((a, b) => b.lines - a.lines || b.ptsPerLine - a.ptsPerLine);
  const courts = groupBy(played, (r) => r.court, (r) => String(r.court));
  const courtOrder = ctx?.league.lineCourts ?? [];
  const lines = groupBy(played, (r) => r.line_no, (r) => String(r.line_no)).sort((a, b) => Number(a.key) - Number(b.key));
  const current = d.teams[0];
  return (
    <div className="space-y-6">
      <div>
        <h1>{d.player.fullName}</h1>
        <p className="muted">
          {d.player.ntrp ? `${d.player.ntrp.toFixed(1)} NTRP` : "No rating"}
          {current && <> · <Link href={`/teams/${current.team.id}`}>{current.team.label}</Link> ({current.season.name})</>}
        </p>
      </div>
      {played.length === 0 ? <p className="card-panel muted">No confirmed results yet.</p> : (
        <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Stat value={`${sum.wins}–${sum.losses}${sum.ties ? `–${sum.ties}` : ""}`} label="courts won–lost" />
            <Stat value={`${Math.round(sum.winPct * 100)}%`} label="courts won" />
            <Stat value={fmtPts(Math.round(sum.ptsPerLine * 100) / 100)} label="points per court" />
            <Stat value={signed(sum.gamesWon - sum.gamesLost)} label={`games (${sum.gamesWon}–${sum.gamesLost})`} />
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <section className="card overflow-x-auto">
              <h2>Partners</h2>
              <table className="tbl mt-2">
                <thead><tr><th>With</th><th className="n">Courts</th><th className="n">W–L</th><th className="n">Pts/court</th><th className="n">Games ±</th></tr></thead>
                <tbody>
                  {partners.map((p) => (
                    <tr key={p.key}>
                      <td><Link href={`/stats?player=${id}&partner=${p.key}`}>{p.label}</Link></td>
                      <td className="n">{p.lines}</td><td className="n">{p.wins}–{p.losses}</td>
                      <td className="n">{fmtPts(Math.round(p.ptsPerLine * 100) / 100)}</td><td className="n">{signed(p.gamesWon - p.gamesLost)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
            <section className="card space-y-4">
              <div>
                <h2>By court number</h2>
                <CourtBars data={courtOrder.map((c) => { const g = courts.find((x) => x.key === c); return { label: String(c), lines: g?.lines ?? 0, winPct: g?.winPct ?? 0, pts: g?.ptsPerLine ?? 0 }; })} />
              </div>
              <div>
                <h3>By court</h3>
                <p className="text-sm">{lines.map((l) => `Court ${l.key}: ${l.wins}–${l.losses}`).join(" · ")}</p>
              </div>
            </section>
          </div>
        </>
      )}
      {facts.length > 0 && (
        <section className="card overflow-x-auto">
          <div className="flex items-center justify-between">
            <h2>Match history</h2>
            <Link className="btn-outline" href={`/stats?player=${id}`}>Open in stats explorer</Link>
          </div>
          <table className="tbl mt-2">
            <thead><tr><th>Date</th><th>Team</th><th>Court</th><th>Ct #</th><th>Partner</th><th>Opponents</th><th>Result</th><th className="n">Pts</th><th className="n">Games</th></tr></thead>
            <tbody>
              {facts.map((f) => (
                <tr key={f.line_id}>
                  <td className="whitespace-nowrap"><Link href={`/matches/${f.team_match_id}`}>{fmtDate(String(f.match_date).slice(0, 10), { month: "short", day: "numeric", year: "2-digit" })}</Link></td>
                  <td>{f.team_name}{f.is_sub && <span className="text-xs text-soft"> (sub)</span>}</td>
                  <td>{f.line_no}</td><td>{f.court}</td>
                  <td>{f.partner_name}</td>
                  <td className="text-soft">{f.opp1_name} / {f.opp2_name} <span className="text-xs">· {f.opponent_team_name}</span></td>
                  <td>{f.forfeit ? "Forfeit" : f.result === "W" ? "Won" : f.result === "L" ? "Lost" : "Split"}</td>
                  <td className="n">{fmtPts(Number(f.points_for))}</td>
                  <td className="n">{f.games_won}–{f.games_lost}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </div>
  );
}
