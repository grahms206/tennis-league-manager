import "server-only";
import { and, asc, desc, eq, getTableColumns, ilike, inArray, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db, schema as s } from "@/db";
import { computeStandings, type MatchResult } from "./standings";

const home = alias(s.teams, "home");
const away = alias(s.teams, "away");

export type ScheduleRow = {
  id: string; week: number; round: string; matchDate: string; startTime: string; status: string;
  homeTeamId: string; homeName: string; awayTeamId: string; awayName: string;
  homePoints: number | null; awayPoints: number | null;
};

export async function getSchedule(seasonId: string, opts: { teamId?: string; week?: number } = {}): Promise<ScheduleRow[]> {
  const conds = [eq(s.teamMatches.seasonId, seasonId)];
  if (opts.teamId) conds.push(or(eq(s.teamMatches.homeTeamId, opts.teamId), eq(s.teamMatches.awayTeamId, opts.teamId))!);
  if (opts.week) conds.push(eq(s.teamMatches.week, opts.week));
  const rows = await db
    .select({
      id: s.teamMatches.id, week: s.teamMatches.week, round: s.teamMatches.round,
      matchDate: s.teamMatches.matchDate, startTime: s.teamMatches.startTime, status: s.teamMatches.status,
      homeTeamId: s.teamMatches.homeTeamId, homeName: teamLabel(home.id),
      awayTeamId: s.teamMatches.awayTeamId, awayName: teamLabel(away.id),
      homePoints: sql<string | null>`(select sum(home_points) from lines where team_match_id = ${s.teamMatches.id})`,
      awayPoints: sql<string | null>`(select sum(away_points) from lines where team_match_id = ${s.teamMatches.id})`,
    })
    .from(s.teamMatches)
    .innerJoin(home, eq(home.id, s.teamMatches.homeTeamId))
    .innerJoin(away, eq(away.id, s.teamMatches.awayTeamId))
    .where(and(...conds))
    .orderBy(asc(s.teamMatches.week), asc(s.teamMatches.startTime));
  return rows.map((r) => ({
    ...r,
    homePoints: r.homePoints == null ? null : Number(r.homePoints),
    awayPoints: r.awayPoints == null ? null : Number(r.awayPoints),
  }));
}

/** Team name plus captains' last names, e.g. "Overserved (Andrews/Hall)" (see the team_label SQL function). */
export const teamLabel = (id: unknown) => sql<string>`team_label(${id})`;

/** Team columns plus `label`, for selects that list teams. */
export const teamCols = () => ({ ...getTableColumns(s.teams), label: teamLabel(s.teams.id) });

/** Labels for many teams at once, keyed by team id. */
export async function teamLabels(ids: string[]): Promise<Map<string, string>> {
  const uniq = [...new Set(ids.filter(Boolean))];
  if (!uniq.length) return new Map();
  const rows = await db.select({ id: s.teams.id, label: teamLabel(s.teams.id) }).from(s.teams).where(inArray(s.teams.id, uniq));
  return new Map(rows.map((r) => [r.id, r.label]));
}

export async function getTeams(seasonId: string) {
  return db.select({ ...getTableColumns(s.teams), label: teamLabel(s.teams.id) }).from(s.teams).where(eq(s.teams.seasonId, seasonId)).orderBy(asc(s.teams.number), asc(s.teams.name));
}

export async function getStandings(seasonId: string) {
  const teams = await getTeams(seasonId);
  const lines = await db
    .select({
      matchId: s.teamMatches.id, homeTeamId: s.teamMatches.homeTeamId, awayTeamId: s.teamMatches.awayTeamId,
      line: s.lines,
    })
    .from(s.lines)
    .innerJoin(s.teamMatches, eq(s.teamMatches.id, s.lines.teamMatchId))
    .where(and(eq(s.teamMatches.seasonId, seasonId), eq(s.teamMatches.status, "confirmed"), eq(s.teamMatches.round, "regular")));
  const byMatch = new Map<string, MatchResult>();
  for (const r of lines) {
    if (!byMatch.has(r.matchId)) byMatch.set(r.matchId, { homeTeamId: r.homeTeamId, awayTeamId: r.awayTeamId, lines: [] });
    const l = r.line;
    const setW = (a: number | null, b: number | null, unfinished = false) => (a != null && b != null && !unfinished && a > b ? 1 : 0);
    byMatch.get(r.matchId)!.lines.push({
      homePoints: l.homePoints, awayPoints: l.awayPoints,
      setsHome: setW(l.set1Home, l.set1Away) + setW(l.set2Home, l.set2Away, l.set2Unfinished) + setW(l.tbHome, l.tbAway, l.tbUnfinished),
      setsAway: setW(l.set1Away, l.set1Home) + setW(l.set2Away, l.set2Home, l.set2Unfinished) + setW(l.tbAway, l.tbHome, l.tbUnfinished),
      gamesHome: (l.set1Home ?? 0) + (l.set2Home ?? 0),
      gamesAway: (l.set1Away ?? 0) + (l.set2Away ?? 0),
    });
  }
  const rows = computeStandings(teams.map((t) => t.id), [...byMatch.values()]);
  const name = new Map(teams.map((t) => [t.id, t.label]));
  return rows.map((r) => ({ ...r, teamName: name.get(r.teamId)! }));
}

export async function getMatchDetail(matchId: string) {
  const [m] = await db
    .select({ match: s.teamMatches, homeName: teamLabel(home.id), awayName: teamLabel(away.id), season: s.seasons, league: s.leagues })
    .from(s.teamMatches)
    .innerJoin(home, eq(home.id, s.teamMatches.homeTeamId))
    .innerJoin(away, eq(away.id, s.teamMatches.awayTeamId))
    .innerJoin(s.seasons, eq(s.seasons.id, s.teamMatches.seasonId))
    .innerJoin(s.leagues, eq(s.leagues.id, s.seasons.leagueId))
    .where(eq(s.teamMatches.id, matchId));
  if (!m) return null;
  const lines = await db.select().from(s.lines).where(eq(s.lines.teamMatchId, matchId)).orderBy(asc(s.lines.lineNo));
  const players = lines.length
    ? await db
        .select({ lineId: s.linePlayers.lineId, side: s.linePlayers.side, position: s.linePlayers.position, isSub: s.linePlayers.isSub, playerId: s.players.id, name: s.players.fullName })
        .from(s.linePlayers)
        .innerJoin(s.players, eq(s.players.id, s.linePlayers.playerId))
        .where(inArray(s.linePlayers.lineId, lines.map((l) => l.id)))
        .orderBy(asc(s.linePlayers.position))
    : [];
  const history = await db
    .select({ at: s.auditLog.at, action: s.auditLog.action, email: s.appUsers.email })
    .from(s.auditLog)
    .leftJoin(s.appUsers, eq(s.appUsers.id, s.auditLog.userId))
    .where(and(eq(s.auditLog.entity, "team_match"), eq(s.auditLog.entityId, matchId)))
    .orderBy(desc(s.auditLog.at));
  return {
    ...m,
    lines: lines.map((l) => ({
      ...l,
      home: players.filter((p) => p.lineId === l.id && p.side === "home"),
      away: players.filter((p) => p.lineId === l.id && p.side === "away"),
    })),
    history,
  };
}

export async function getTeamDetail(teamId: string) {
  const [team] = await db.select({ ...getTableColumns(s.teams), label: teamLabel(s.teams.id) }).from(s.teams).where(eq(s.teams.id, teamId));
  if (!team) return null;
  const roster = await db
    .select({ entry: s.rosterEntries, player: s.players })
    .from(s.rosterEntries)
    .innerJoin(s.players, eq(s.players.id, s.rosterEntries.playerId))
    .where(eq(s.rosterEntries.teamId, teamId))
    .orderBy(desc(s.rosterEntries.isCaptain), desc(s.rosterEntries.rating), asc(s.players.fullName));
  const stats = await db.execute<{ player_id: string; lines: number; points: string; wins: number }>(sql`
    select player_id, count(*)::int as lines, sum(points_for) as points, count(*) filter (where result = 'W')::int as wins
    from line_facts where team_id = ${teamId} group by player_id`);
  return { team, roster, stats: new Map(stats.map((r) => [r.player_id, { lines: r.lines, points: Number(r.points), wins: r.wins }])) };
}

export type PlayerSort = "name" | "team" | "ntrp" | "courts";

/**
 * Players list with each player's team in the given season (a regular roster spot wins over a sub spot).
 * Filter by name and team; sort by any column (players with no team this season sort last by team).
 */
export async function searchPlayers(
  q: string,
  opts: { leagueId?: string; seasonId?: string; teamId?: string; sort?: PlayerSort; dir?: "asc" | "desc"; limit?: number } = {},
) {
  const { leagueId, seasonId, teamId, sort = "name", dir = "asc", limit = 200 } = opts;
  // Fully qualified: a one-table select leaves columns unqualified, which is ambiguous inside the subqueries
  const pid = sql`"players"."id"`;
  const seasonTeam = (col: "id" | "name") => seasonId
    ? sql`(select ${sql.raw(col === "name" ? "team_label(t.id)" : "t.id")} from roster_entries re join teams t on t.id = re.team_id
          where re.player_id = ${pid} and t.season_id = ${seasonId}
          order by (re.kind = 'regular') desc, t.name limit 1)`
    : sql`null`;
  const isSub = seasonId
    ? sql<boolean>`coalesce((select re.kind = 'sub' from roster_entries re join teams t on t.id = re.team_id
          where re.player_id = ${pid} and t.season_id = ${seasonId}
          order by (re.kind = 'regular') desc, t.name limit 1), false)`
    : sql<boolean>`false`;
  const isCaptain = seasonId
    ? sql<boolean>`exists (select 1 from roster_entries re join teams t on t.id = re.team_id
          where re.player_id = ${pid} and t.season_id = ${seasonId} and re.is_captain)`
    : sql<boolean>`false`;
  const courts = sql<number>`(select count(*)::int from line_facts lf where lf.player_id = ${pid})`;
  const teamName = sql<string | null>`${seasonTeam("name")}`;

  const conds = [];
  if (leagueId) conds.push(eq(s.players.leagueId, leagueId));
  if (q) conds.push(ilike(s.players.fullName, `%${q}%`));
  if (teamId) conds.push(sql`exists (select 1 from roster_entries re where re.player_id = ${pid} and re.team_id = ${teamId})`);

  const d = dir === "desc" ? sql`desc` : sql`asc`;
  const orderBy = {
    name: [sql`${s.players.fullName} ${d}`],
    team: [sql`${teamName} ${d} nulls last`, sql`${s.players.fullName} asc`],
    ntrp: [sql`${s.players.ntrp} ${d} nulls last`, sql`${s.players.fullName} asc`],
    courts: [sql`${courts} ${d}`, sql`${s.players.fullName} asc`],
  }[sort];

  return db
    .select({
      id: s.players.id, fullName: s.players.fullName, ntrp: s.players.ntrp, lines: courts,
      teamId: sql<string | null>`${seasonTeam("id")}`, teamName, isSub, isCaptain,
    })
    .from(s.players)
    .where(conds.length ? and(...conds) : undefined)
    .orderBy(...orderBy)
    .limit(limit);
}

export type FactRow = {
  line_id: string; team_match_id: string; season_name: string; league_name: string; week: number; round: string;
  match_date: string; line_no: number; court: number | null; player_id: string; player_name: string;
  is_sub: boolean; team_id: string; opponent_team_id: string; team_name: string; partner_id: string | null; partner_name: string | null;
  opp1_name: string | null; opp2_name: string | null; opponent_team_name: string;
  points_for: string; points_against: string; sets_won: number; sets_lost: number;
  games_won: number; games_lost: number; result: "W" | "L" | "T"; forfeit: boolean; side: string;
};

export type FactFilters = {
  /** Only results from these leagues: pass the signed-in person's leagueIds */
  leagueIds: string[];
  playerId?: string; partnerId?: string; opponentId?: string; teamId?: string; seasonId?: string;
  court?: number; line?: number; result?: string; includeForfeits?: boolean;
};

export async function getFacts(f: FactFilters, limit = 5000): Promise<FactRow[]> {
  if (!f.leagueIds.length) return [];
  const conds = [sql`league_id in (${sql.join(f.leagueIds.map((id) => sql`${id}`), sql`, `)})`];
  if (f.playerId) conds.push(sql`player_id = ${f.playerId}`);
  if (f.partnerId) conds.push(sql`partner_id = ${f.partnerId}`);
  if (f.opponentId) conds.push(sql`(opp1_id = ${f.opponentId} or opp2_id = ${f.opponentId})`);
  if (f.teamId) conds.push(sql`team_id = ${f.teamId}`);
  if (f.seasonId) conds.push(sql`season_id = ${f.seasonId}`);
  if (f.court) conds.push(sql`court = ${f.court}`);
  if (f.line) conds.push(sql`line_no = ${f.line}`);
  if (f.result) conds.push(sql`result = ${f.result}`);
  if (!f.includeForfeits) conds.push(sql`not forfeit`);
  const rows = await db.execute<FactRow>(sql`
    select * from line_facts where ${sql.join(conds, sql` and `)}
    order by match_date desc, line_no, player_name limit ${limit}`);
  const labels = await teamLabels(rows.flatMap((r) => [r.team_id, r.opponent_team_id]));
  return rows.map((r) => ({ ...r, team_name: labels.get(r.team_id) ?? r.team_name, opponent_team_name: labels.get(r.opponent_team_id) ?? r.opponent_team_name }));
}

export function summarize(rows: FactRow[]) {
  const n = rows.length;
  const sum = (k: keyof FactRow) => rows.reduce((a, r) => a + Number(r[k] ?? 0), 0);
  const wins = rows.filter((r) => r.result === "W").length;
  return {
    lines: n, wins, losses: rows.filter((r) => r.result === "L").length, ties: rows.filter((r) => r.result === "T").length,
    points: sum("points_for"), pointsAgainst: sum("points_against"),
    setsWon: sum("sets_won"), setsLost: sum("sets_lost"), gamesWon: sum("games_won"), gamesLost: sum("games_lost"),
    winPct: n ? wins / n : 0, ptsPerLine: n ? sum("points_for") / n : 0,
  };
}

export function groupBy(rows: FactRow[], key: (r: FactRow) => string | number | null, label: (r: FactRow) => string) {
  const m = new Map<string | number, { label: string; rows: FactRow[] }>();
  for (const r of rows) {
    const k = key(r);
    if (k == null) continue;
    if (!m.has(k)) m.set(k, { label: label(r), rows: [] });
    m.get(k)!.rows.push(r);
  }
  return [...m.entries()].map(([k, v]) => ({ key: k, label: v.label, ...summarize(v.rows) }));
}

export async function getPlayer(id: string) {
  const [p] = await db.select().from(s.players).where(eq(s.players.id, id));
  if (!p) return null;
  const teams = await db
    .select({ team: { ...getTableColumns(s.teams), label: teamLabel(s.teams.id) }, season: s.seasons, entry: s.rosterEntries })
    .from(s.rosterEntries)
    .innerJoin(s.teams, eq(s.teams.id, s.rosterEntries.teamId))
    .innerJoin(s.seasons, eq(s.seasons.id, s.teams.seasonId))
    .where(eq(s.rosterEntries.playerId, id))
    .orderBy(desc(s.seasons.startDate));
  return { player: p, teams };
}
