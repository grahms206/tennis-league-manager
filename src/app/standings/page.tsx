import Link from "next/link";
import { requireMember } from "@/lib/auth";
import { getSeasonContext } from "@/lib/context";
import { getStandings } from "@/lib/queries";
import { firstRoundPlan } from "@/lib/playoffs";
import { fmtPts, signed } from "@/lib/format";
import { Empty } from "@/components/bits";

export const metadata = { title: "Standings" };

export default async function StandingsPage() {
  await requireMember();
  const ctx = await getSeasonContext();
  if (!ctx) return <Empty>No season yet.</Empty>;
  const rows = await getStandings(ctx.season.id);
  const n = rows.length;
  const plan = n >= 2 && n <= 8 ? firstRoundPlan(n) : null;
  const seedName = (seed: number) => rows[seed - 1]?.teamName ?? `Seed ${seed}`;
  return (
    <div className="space-y-6">
      <div><p className="muted">{ctx.league.name} · {ctx.season.name}</p><h1>Standings</h1></div>
      <div className="card overflow-x-auto">
        <table className="tbl">
          <thead>
            <tr>
              <th rowSpan={2} className="align-bottom">#</th><th rowSpan={2} className="align-bottom">Team</th>
              <th rowSpan={2} className="n align-bottom">Played</th><th rowSpan={2} className="n align-bottom">W–L–T</th>
              <th rowSpan={2} className="n align-bottom">Points</th><th rowSpan={2} className="n align-bottom">Courts won</th>
              <th colSpan={3} className="border-l border-rule text-center">Sets</th>
              <th colSpan={3} className="border-l border-rule text-center">Games</th>
            </tr>
            <tr>
              <th className="n border-l border-rule" title="Won">W</th><th className="n" title="Lost">L</th><th className="n" title="Difference">Dif</th>
              <th className="n border-l border-rule" title="Won">W</th><th className="n" title="Lost">L</th><th className="n" title="Difference">Dif</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.teamId}>
                <td>{r.rank}</td>
                <td><Link href={`/teams/${r.teamId}`}>{r.teamName}</Link>{r.tiebreakNote && <div className="text-xs text-soft">{r.tiebreakNote}</div>}</td>
                <td className="n">{r.played}</td>
                <td className="n">{r.matchWins}–{r.matchLosses}–{r.matchTies}</td>
                <td className="n font-bold">{fmtPts(r.points)}</td>
                <td className="n">{r.linesWon}</td>
                <td className="n border-l border-rule">{r.setsWon}</td>
                <td className="n">{r.setsLost}</td>
                <td className="n">{signed(r.setsWon - r.setsLost)}</td>
                <td className="n border-l border-rule">{r.gamesWon}</td>
                <td className="n">{r.gamesLost}</td>
                <td className="n">{signed(r.gamesWon - r.gamesLost)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="muted mt-3">Ranked by total points from results both captains confirmed. Ties go to head-to-head points, then courts won. W = won, L = lost, Dif = difference.</p>
      </div>

      {plan && (
        <section className="card-panel space-y-3">
          <h2>Playoff picture</h2>
          <p className="muted">If the season ended today. Every team qualifies; the higher seed plays the lowest seed left. Three matches fit in a night, so a round of four runs over two Mondays.</p>
          {plan.byes.length > 0 && <p className="text-sm">Bye to the next round: {plan.byes.map((b) => `${b}. ${seedName(b)}`).join(", ")}</p>}
          <div className="grid gap-3 sm:grid-cols-2">
            {plan.nights.map((night, i) => (
              <div key={i} className="card">
                <h3>{plan.name === "quarterfinal" ? "Quarterfinals" : plan.name === "semifinal" ? "Semifinals" : "Final"}{plan.nights.length > 1 && `, night ${i + 1}`}</h3>
                <ul className="mt-1 text-sm">
                  {night.map((p) => <li key={p.high}>({p.high}) {seedName(p.high)} v ({p.low}) {seedName(p.low)}</li>)}
                </ul>
              </div>
            ))}
          </div>
          {plan.name === "quarterfinal" && (
            <p className="muted">Semifinals re-seed: the top seed left plays the lowest seed left, and the other two meet. Re-seeding is still to be confirmed with the league.</p>
          )}
        </section>
      )}
    </div>
  );
}
