import Link from "next/link";
import { requireMember } from "@/lib/auth";
import { getSeasonContext } from "@/lib/context";
import { getTeams, searchPlayers, type PlayerSort } from "@/lib/queries";

export const metadata = { title: "Players" };

type Params = { q?: string; team?: string; sort?: string; dir?: string };
const SORTS: PlayerSort[] = ["name", "team", "ntrp", "courts"];

export default async function PlayersPage({ searchParams }: { searchParams: Promise<Params> }) {
  await requireMember();
  const sp = await searchParams;
  const q = sp.q?.trim() ?? "";
  const team = sp.team || undefined;
  const sort: PlayerSort = SORTS.includes(sp.sort as PlayerSort) ? (sp.sort as PlayerSort) : "name";
  const dir = sp.dir === "desc" ? "desc" : "asc";
  const ctx = await getSeasonContext();
  const [rows, teams] = await Promise.all([
    searchPlayers(q, { seasonId: ctx?.season.id, teamId: team, sort, dir }),
    ctx ? getTeams(ctx.season.id) : Promise.resolve([]),
  ]);

  /** Header link: tap once to sort by that column, again to flip the order */
  const sortHead = (col: PlayerSort, label: string, num = false) => {
    const active = sort === col;
    const nextDir = active ? (dir === "asc" ? "desc" : "asc") : col === "name" || col === "team" ? "asc" : "desc";
    const qs = new URLSearchParams({ ...(q && { q }), ...(team && { team }), sort: col, dir: nextDir });
    return (
      <th key={col} className={num ? "n" : undefined} aria-sort={active ? (dir === "asc" ? "ascending" : "descending") : undefined}>
        <Link href={`/players?${qs}`} className={active ? "text-ink" : "text-soft"}>
          {label}{active ? (dir === "asc" ? " ▲" : " ▼") : ""}
        </Link>
      </th>
    );
  };

  return (
    <div className="space-y-4">
      <h1>Players</h1>
      <form className="flex flex-wrap gap-2">
        <input name="q" defaultValue={q} placeholder="Search by name" className="input w-60" />
        <select name="team" defaultValue={team ?? ""} className="input">
          <option value="">All teams</option>
          {teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
        </select>
        <input type="hidden" name="sort" value={sort} />
        <input type="hidden" name="dir" value={dir} />
        <button className="btn-outline">Filter</button>
        {(q || team) && <Link href="/players" className="self-center text-sm">Clear</Link>}
      </form>
      <div className="card overflow-x-auto">
        <table className="tbl">
          <thead>
            <tr>
              {sortHead("name", "Player")}
              {sortHead("team", ctx ? `Team (${ctx.season.name})` : "Team")}
              {sortHead("ntrp", "NTRP", true)}
              {sortHead("courts", "Courts played", true)}
            </tr>
          </thead>
          <tbody>
            {rows.map((p) => (
              <tr key={p.id}>
                <td><Link href={`/players/${p.id}`}>{p.fullName}</Link></td>
                <td>
                  {p.teamId ? <Link href={`/teams/${p.teamId}`}>{p.teamName}</Link> : <span className="text-soft">–</span>}
                  {p.isCaptain && <span className="text-xs text-soft"> (captain)</span>}
                  {p.isSub && <span className="text-xs text-soft"> (sub)</span>}
                </td>
                <td className="n">{p.ntrp?.toFixed(1) ?? "–"}</td>
                <td className="n">{p.lines}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!rows.length && <p className="muted mt-2">No players match.</p>}
        {rows.length === 200 && <p className="muted mt-2">Showing the first 200. Search or pick a team to narrow down.</p>}
      </div>
    </div>
  );
}
