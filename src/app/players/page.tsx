import Link from "next/link";
import { requireMember } from "@/lib/auth";
import { searchPlayers } from "@/lib/queries";

export const metadata = { title: "Players" };

export default async function PlayersPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  await requireMember();
  const { q = "" } = await searchParams;
  const rows = await searchPlayers(q.trim());
  return (
    <div className="space-y-4">
      <h1>Players</h1>
      <form className="flex gap-2">
        <input name="q" defaultValue={q} placeholder="Search by name" className="input w-72" />
        <button className="btn-outline">Search</button>
      </form>
      <div className="card overflow-x-auto">
        <table className="tbl">
          <thead><tr><th>Player</th><th className="n">NTRP</th><th className="n">Courts played</th></tr></thead>
          <tbody>
            {rows.map((p) => (
              <tr key={p.id}>
                <td><Link href={`/players/${p.id}`}>{p.fullName}</Link></td>
                <td className="n">{p.ntrp?.toFixed(1) ?? "–"}</td>
                <td className="n">{p.lines}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {rows.length === 200 && <p className="muted mt-2">Showing the first 200. Search to narrow down.</p>}
      </div>
    </div>
  );
}
