import Link from "next/link";
import { requireMember } from "@/lib/auth";
import { getSeasonContext } from "@/lib/context";
import { getSchedule, getTeams } from "@/lib/queries";
import { fmtDate, fmtTime, roundLabel } from "@/lib/format";
import { Empty, Score, StatusChip } from "@/components/bits";

export const metadata = { title: "League schedule" };

export default async function SchedulePage({ searchParams }: { searchParams: Promise<{ team?: string }> }) {
  await requireMember();
  const ctx = await getSeasonContext();
  if (!ctx) return <Empty>No season yet.</Empty>;
  const { team } = await searchParams;
  const [rows, teams] = await Promise.all([getSchedule(ctx.season.id, { teamId: team }), getTeams(ctx.season.id)]);
  const weeks = [...new Set(rows.map((r) => r.week))];
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div><p className="muted">{ctx.league.name}, {ctx.season.name}</p><h1>League schedule</h1><Link href="/availability" className="text-sm">← Schedule &amp; Availability</Link></div>
        <form className="flex gap-2">
          <select name="team" defaultValue={team ?? ""} className="input">
            <option value="">All teams</option>
            {teams.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
          </select>
          <button className="btn-outline">Filter</button>
        </form>
      </div>
      {!rows.length && <Empty>No matches scheduled.</Empty>}
      {weeks.map((w) => {
        const ms = rows.filter((r) => r.week === w);
        const playing = new Set(ms.flatMap((m) => [m.homeTeamId, m.awayTeamId]));
        const byes = team ? [] : teams.filter((t) => !playing.has(t.id));
        return (
          <section key={w} className="card">
            <h3>Week {w} <span className="font-normal text-soft">· {fmtDate(ms[0].matchDate)}{ms[0].round !== "regular" && ` · ${roundLabel[ms[0].round]}`}</span></h3>
            <div className="overflow-x-auto">
              <table className="tbl mt-2 min-w-[40rem] table-fixed">
                <colgroup>
                  <col className="w-20" />
                  <col />
                  <col />
                  <col className="w-24" />
                  <col className="w-52" />
                </colgroup>
                <thead><tr><th>Time</th><th>Home</th><th>Away</th><th>Score</th><th>Status</th></tr></thead>
                <tbody>
                  {ms.map((m) => (
                    <tr key={m.id}>
                      <td className="whitespace-nowrap">{fmtTime(m.startTime)}</td>
                      <td className="break-words">{m.homeName}</td>
                      <td className="break-words">{m.awayName}</td>
                      <td className="whitespace-nowrap"><Link href={`/matches/${m.id}`}><Score home={m.homePoints} away={m.awayPoints} /></Link></td>
                      <td><StatusChip status={m.status} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {byes.length > 0 && <p className="muted mt-2">Bye: {byes.map((t) => t.label).join(", ")}</p>}
          </section>
        );
      })}
    </div>
  );
}
