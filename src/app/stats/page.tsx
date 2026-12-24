import Link from "next/link";
import { notFound } from "next/navigation";
import { asc, desc, eq, inArray } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { requireMember } from "@/lib/auth";
import { getSeasonContext } from "@/lib/context";
import { getFacts, groupBy, summarize, type FactFilters, type FactRow, teamCols } from "@/lib/queries";
import { fmtDate, fmtPts, signed } from "@/lib/format";
import { Stat } from "@/components/bits";
import { leagueIdOfSeason } from "@/lib/league-of";

export const metadata = { title: "Stats explorer" };

const GROUPS: Record<string, { label: string; key: (r: FactRow) => string | number | null; name: (r: FactRow) => string }> = {
  player: { label: "Player", key: (r) => r.player_id, name: (r) => r.player_name },
  partner: { label: "Partner", key: (r) => r.partner_id, name: (r) => r.partner_name ?? "?" },
  pair: { label: "Pair", key: (r) => [r.player_id, r.partner_id].sort().join("+"), name: (r) => [r.player_name, r.partner_name].sort().join(" / ") },
  line: { label: "Court", key: (r) => r.line_no, name: (r) => `Court ${r.line_no}` },
  team: { label: "Team", key: (r) => r.team_name, name: (r) => r.team_name },
  opponent_team: { label: "Opponent team", key: (r) => r.opponent_team_name, name: (r) => r.opponent_team_name },
  week: { label: "Week", key: (r) => `${r.season_name} ${r.week}`, name: (r) => `${r.season_name}, week ${r.week}` },
  season: { label: "Season", key: (r) => r.season_name, name: (r) => r.season_name },
};

type Group = ReturnType<typeof groupBy>[number];
/** Sortable columns of the summary table (name sorts by label) */
const SORTS: Record<string, (g: Group) => number> = {
  name: () => 0,
  matches: (g) => g.lines, wlt: (g) => g.wins - g.losses + g.ties / 1000, win: (g) => g.winPct, pts: (g) => g.ptsPerLine,
  setsW: (g) => g.setsWon, setsL: (g) => g.setsLost, setsD: (g) => g.setsWon - g.setsLost,
  gamesW: (g) => g.gamesWon, gamesL: (g) => g.gamesLost, gamesD: (g) => g.gamesWon - g.gamesLost,
};

export default async function StatsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const user = await requireMember();
  const sp = await searchParams;
  const ctx = await getSeasonContext();
  const seasons = await db.select({ id: s.seasons.id, name: s.seasons.name, league: s.leagues.name }).from(s.seasons)
    .innerJoin(s.leagues, eq(s.leagues.id, s.seasons.leagueId))
    .where(inArray(s.leagues.id, user.leagueIds)).orderBy(desc(s.seasons.startDate));
  if (sp.season && sp.season !== "all" && !seasons.some((x) => x.id === sp.season)) notFound();
  const seasonId = sp.season === "all" ? undefined : sp.season ?? ctx?.season.id;
  const teams = seasonId ? await db.select(teamCols()).from(s.teams).where(eq(s.teams.seasonId, seasonId)).orderBy(asc(s.teams.name)) : [];
  // Player pickers list the chosen season's league (or the current league for "All seasons")
  const leagueId = seasonId ? await leagueIdOfSeason(seasonId) : ctx?.league.id;
  const players = await db.select({ id: s.players.id, name: s.players.fullName }).from(s.players)
    .where(leagueId ? eq(s.players.leagueId, leagueId) : undefined).orderBy(asc(s.players.fullName));

  const f: FactFilters = {
    leagueIds: user.leagueIds,
    seasonId, teamId: sp.team || undefined, playerId: sp.player || undefined, partnerId: sp.partner || undefined,
    opponentId: sp.opponent || undefined,
    line: sp.line ? Number(sp.line) : undefined, result: sp.result || undefined, includeForfeits: sp.forfeits === "1",
  };
  const rows = await getFacts(f);
  // Each line appears once per player; whole-line counts use distinct lines
  const sum = summarize(rows);
  const by = GROUPS[sp.group ?? (f.playerId ? "partner" : "player")] ?? GROUPS.player;
  const sortCol = sp.sort && sp.sort in SORTS ? sp.sort : null;
  const sortDir = sp.dir === "asc" ? 1 : -1;
  const grouped = groupBy(rows, by.key, by.name).sort((a, b) => {
    if (sortCol === "name") return sortDir * a.label.localeCompare(b.label);
    if (sortCol) return sortDir * (SORTS[sortCol](a) - SORTS[sortCol](b)) || a.label.localeCompare(b.label);
    return b.lines - a.lines || b.ptsPerLine - a.ptsPerLine;
  });
  const qs = new URLSearchParams(Object.entries({ ...sp, season: sp.season ?? seasonId ?? "all" }).filter(([, v]) => v) as [string, string][]);

  // Column header link: first click sorts highest first (names A to Z), next click flips it
  const sortLink = (col: string, label: string) => {
    const active = sortCol === col;
    const dir = active ? (sp.dir === "asc" ? "desc" : "asc") : col === "name" ? "asc" : "desc";
    const p = new URLSearchParams(Object.entries({ ...sp, sort: col, dir }).filter(([, v]) => v) as [string, string][]);
    return (
      <Link href={`/stats?${p}`} scroll={false} className={`hover:no-underline ${active ? "text-ink" : "text-soft hover:text-ink"}`}>
        {label}{active ? (sp.dir === "asc" ? " ▲" : " ▼") : ""}
      </Link>
    );
  };
  const ariaSort = (col: string) => (sortCol === col ? (sp.dir === "asc" ? "ascending" : "descending") : undefined);

  const sel = (name: string, label: string, opts: { v: string; l: string }[], all = "Any") => (
    <label className="flex flex-col gap-1">
      <span className="label">{label}</span>
      <select name={name} defaultValue={sp[name] ?? ""} className="input">
        <option value="">{all}</option>
        {opts.map((o) => <option key={o.v} value={o.v}>{o.l}</option>)}
      </select>
    </label>
  );
  const playerOpts = players.map((p) => ({ v: p.id, l: p.name }));

  return (
    <div className="space-y-5">
      <div>
        <h1>Stats explorer</h1>
        <p className="muted">Every confirmed match result, one row per player. Filter, group, and download what you see as a spreadsheet.</p>
      </div>
      <form className="card grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        <label className="flex flex-col gap-1">
          <span className="label">Season</span>
          <select name="season" defaultValue={sp.season ?? seasonId ?? "all"} className="input">
            <option value="all">All seasons</option>
            {seasons.map((x) => <option key={x.id} value={x.id}>{x.league} · {x.name}</option>)}
          </select>
        </label>
        {sel("team", "Team", teams.map((t) => ({ v: t.id, l: t.label })))}
        {sel("player", "Player", playerOpts)}
        {sel("partner", "Partner", playerOpts)}
        {sel("opponent", "Opponent", playerOpts)}
        {sel("line", "Court", [1, 2, 3, 4, 5, 6].map((c) => ({ v: String(c), l: String(c) })))}
        {sel("result", "Result", [{ v: "W", l: "Won" }, { v: "L", l: "Lost" }, { v: "T", l: "Split" }])}
        <label className="flex flex-col gap-1">
          <span className="label">Group by</span>
          <select name="group" defaultValue={sp.group ?? (f.playerId ? "partner" : "player")} className="input">
            {Object.entries(GROUPS).map(([k, g]) => <option key={k} value={k}>{g.label}</option>)}
          </select>
        </label>
        <div className="flex flex-col justify-end gap-2">
          <label className="flex items-center gap-1 text-sm"><input type="checkbox" name="forfeits" value="1" defaultChecked={sp.forfeits === "1"} /> include forfeits</label>
          <div className="flex gap-2"><button className="btn">Apply</button><Link href="/stats" className="btn-outline">Reset</Link></div>
        </div>
      </form>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        <Stat value={sum.lines} label="matches" />
        <Stat value={`${sum.wins}–${sum.losses}${sum.ties ? `–${sum.ties}` : ""}`} label="won–lost" />
        <Stat value={fmtPts(Math.round(sum.ptsPerLine * 100) / 100)} label="points per match" />
        <Stat value={`${sum.setsWon}–${sum.setsLost}`} label="sets" />
        <Stat value={`${sum.gamesWon}–${sum.gamesLost}`} label="games" />
      </div>

      <section className="card overflow-x-auto">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2>By {by.label.toLowerCase()}</h2>
          <a className="btn-outline" href={`/api/export/lines?${qs.toString()}`}>Download CSV</a>
        </div>
        <table className="tbl mt-2 min-w-[52rem] table-fixed">
          <colgroup>
            <col className="w-56" /><col /><col /><col /><col />
            {[0, 1, 2, 3, 4, 5].map((i) => <col key={i} className="w-16" />)}
          </colgroup>
          <thead>
            <tr>
              <th rowSpan={2} className="align-bottom" aria-sort={ariaSort("name")}>{sortLink("name", by.label)}</th>
              <th rowSpan={2} className="n align-bottom !text-center" aria-sort={ariaSort("matches")}>{sortLink("matches", "Matches")}</th>
              <th rowSpan={2} className="n align-bottom !text-center" aria-sort={ariaSort("wlt")}>{sortLink("wlt", "W–L–T")}</th>
              <th rowSpan={2} className="n align-bottom !text-center" aria-sort={ariaSort("win")}>{sortLink("win", "Win %")}</th>
              <th rowSpan={2} className="n align-bottom !text-center" aria-sort={ariaSort("pts")}>{sortLink("pts", "Pts/match")}</th>
              <th colSpan={3} className="text-center">Sets</th>
              <th colSpan={3} className="text-center">Games</th>
            </tr>
            <tr>
              {(["sets", "games"] as const).map((k) => [
                <th key={k + "W"} className="n border-l border-rule" title="Won" aria-sort={ariaSort(k + "W")}>{sortLink(k + "W", "W")}</th>,
                <th key={k + "L"} className="n" title="Lost" aria-sort={ariaSort(k + "L")}>{sortLink(k + "L", "L")}</th>,
                <th key={k + "D"} className="n" title="Difference" aria-sort={ariaSort(k + "D")}>{sortLink(k + "D", "Dif")}</th>,
              ])}
            </tr>
          </thead>
          <tbody>
            {grouped.map((g) => (
              <tr key={String(g.key)}>
                <td className="break-words">{g.label}</td><td className="n !text-center">{g.lines}</td><td className="n !text-center">{g.wins}–{g.losses}–{g.ties}</td>
                <td className="n !text-center">{Math.round(g.winPct * 100)}%</td><td className="n !text-center">{fmtPts(Math.round(g.ptsPerLine * 100) / 100)}</td>
                <td className="n border-l border-l-rule">{g.setsWon}</td><td className="n">{g.setsLost}</td><td className="n">{signed(g.setsWon - g.setsLost)}</td>
                <td className="n border-l border-l-rule">{g.gamesWon}</td><td className="n">{g.gamesLost}</td><td className="n">{signed(g.gamesWon - g.gamesLost)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!grouped.length && <p className="muted mt-2">No confirmed match results match these filters.</p>}
      </section>

      {rows.length > 0 && (
        <details className="card overflow-x-auto">
          <summary className="cursor-pointer font-semibold">Every row ({rows.length})</summary>
          <table className="tbl mt-2">
            <thead><tr><th>Date</th><th>Player</th><th>Partner</th><th>Team</th><th>Court</th><th>Ct #</th><th>Opponents</th><th>Result</th><th className="n">Pts</th><th className="n">Games</th></tr></thead>
            <tbody>
              {rows.slice(0, 500).map((r) => (
                <tr key={r.line_id + r.player_id}>
                  <td className="whitespace-nowrap"><Link href={`/matches/${r.team_match_id}`}>{fmtDate(String(r.match_date).slice(0, 10), { month: "short", day: "numeric", year: "2-digit" })}</Link></td>
                  <td>{r.player_name}</td><td>{r.partner_name}</td><td>{r.team_name}</td><td>{r.line_no}</td><td>{r.court}</td>
                  <td className="text-soft">{r.opp1_name} / {r.opp2_name}</td><td>{r.result}</td>
                  <td className="n">{fmtPts(Number(r.points_for))}</td><td className="n">{r.games_won}–{r.games_lost}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {rows.length > 500 && <p className="muted mt-2">Showing 500 of {rows.length}. Download the CSV for all of them.</p>}
        </details>
      )}
    </div>
  );
}
