import Link from "next/link";
import { requireLeagueAdmin } from "@/lib/auth";
import { getSeasonContext } from "@/lib/context";
import { getSchedule } from "@/lib/queries";
import { fmtDate, fmtTime } from "@/lib/format";
import { Score, StatusChip } from "@/components/bits";
import { redirect } from "next/navigation";

export const metadata = { title: "Admin" };

export default async function AdminPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const ctx = await getSeasonContext();
  if (!ctx) redirect("/");
  await requireLeagueAdmin(ctx.league.id);
  const { status } = await searchParams;
  const all = await getSchedule(ctx.season.id);
  const rows = status ? all.filter((m) => m.status === status) : all;
  const counts = all.reduce<Record<string, number>>((a, m) => ((a[m.status] = (a[m.status] ?? 0) + 1), a), {});
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div><p className="muted">League admin · {ctx.league.name} · {ctx.season.name}</p><h1>Results desk</h1></div>
        <div className="flex flex-wrap gap-2">
          <Link className="btn-outline" href="/admin/season">Season setup</Link>
          <Link className="btn-outline" href="/admin/people">People and roles</Link>
          <a className="btn" href={`/api/export/lines?season=${ctx.season.id}&forfeits=1`}>Export season CSV</a>
        </div>
      </div>
      <div className="flex flex-wrap gap-2 text-sm">
        <Link href="/admin" className={!status ? "chip-green" : "chip"}>All ({all.length})</Link>
        {["submitted", "disputed", "draft", "scheduled", "confirmed"].map((st) => (
          <Link key={st} href={`/admin?status=${st}`} className={status === st ? "chip-green" : "chip"}>{st} ({counts[st] ?? 0})</Link>
        ))}
      </div>
      <div className="card overflow-x-auto">
        <table className="tbl">
          <thead><tr><th>Wk</th><th>When</th><th>Home</th><th>Away</th><th>Score</th><th>Status</th><th></th></tr></thead>
          <tbody>
            {rows.map((m) => (
              <tr key={m.id}>
                <td>{m.week}</td>
                <td className="whitespace-nowrap">{fmtDate(m.matchDate)} {fmtTime(m.startTime)}</td>
                <td>{m.homeName}</td><td>{m.awayName}</td>
                <td><Score home={m.homePoints} away={m.awayPoints} /></td>
                <td><StatusChip status={m.status} /></td>
                <td className="whitespace-nowrap"><Link href={`/matches/${m.id}`}>View</Link> · <Link href={`/matches/${m.id}/result`}>Edit</Link></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="muted">Admins can edit any result, including published ones. Every change is logged on the match page.</p>
    </div>
  );
}
