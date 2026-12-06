/**
 * Standings: total line points over confirmed regular-season matches.
 * Ties: head-to-head points between the tied teams, then courts won.
 */

export interface MatchResult {
  homeTeamId: string;
  awayTeamId: string;
  lines: {
    homePoints: number;
    awayPoints: number;
    setsHome: number;
    setsAway: number;
    gamesHome: number;
    gamesAway: number;
  }[];
}

export interface StandingRow {
  teamId: string;
  played: number;
  matchWins: number;
  matchLosses: number;
  matchTies: number;
  points: number;
  linesWon: number;
  linesLost: number;
  setsWon: number;
  setsLost: number;
  gamesWon: number;
  gamesLost: number;
  rank: number;
  /** Set when the team is level on points with a neighbour: the rule that split them */
  tiebreakNote?: string;
}

const r2 = (n: number) => Math.round(n * 100) / 100;

export function computeStandings(teamIds: string[], results: MatchResult[]): StandingRow[] {
  const rows = new Map<string, StandingRow>();
  for (const id of teamIds) {
    rows.set(id, {
      teamId: id, played: 0, matchWins: 0, matchLosses: 0, matchTies: 0, points: 0,
      linesWon: 0, linesLost: 0, setsWon: 0, setsLost: 0, gamesWon: 0, gamesLost: 0, rank: 0,
    });
  }
  // head-to-head points: h2h[a][b] = points a scored against b
  const h2h = new Map<string, Map<string, number>>();
  const addH2h = (a: string, b: string, pts: number) => {
    if (!h2h.has(a)) h2h.set(a, new Map());
    h2h.get(a)!.set(b, (h2h.get(a)!.get(b) ?? 0) + pts);
  };

  for (const m of results) {
    const h = rows.get(m.homeTeamId), a = rows.get(m.awayTeamId);
    if (!h || !a) continue;
    let hp = 0, ap = 0;
    for (const l of m.lines) {
      hp += l.homePoints; ap += l.awayPoints;
      if (l.homePoints > l.awayPoints) { h.linesWon++; a.linesLost++; }
      else if (l.awayPoints > l.homePoints) { a.linesWon++; h.linesLost++; }
      h.setsWon += l.setsHome; h.setsLost += l.setsAway;
      a.setsWon += l.setsAway; a.setsLost += l.setsHome;
      h.gamesWon += l.gamesHome; h.gamesLost += l.gamesAway;
      a.gamesWon += l.gamesAway; a.gamesLost += l.gamesHome;
    }
    h.played++; a.played++;
    h.points = r2(h.points + hp); a.points = r2(a.points + ap);
    if (hp > ap) { h.matchWins++; a.matchLosses++; }
    else if (ap > hp) { a.matchWins++; h.matchLosses++; }
    else { h.matchTies++; a.matchTies++; }
    addH2h(m.homeTeamId, m.awayTeamId, hp);
    addH2h(m.awayTeamId, m.homeTeamId, ap);
  }

  const list = [...rows.values()];
  // group by points, then order within each group
  const groups = new Map<number, StandingRow[]>();
  for (const r of list) {
    if (!groups.has(r.points)) groups.set(r.points, []);
    groups.get(r.points)!.push(r);
  }
  const ordered: StandingRow[] = [];
  for (const pts of [...groups.keys()].sort((x, y) => y - x)) {
    const g = groups.get(pts)!;
    if (g.length === 1) { ordered.push(g[0]); continue; }
    const ids = new Set(g.map((r) => r.teamId));
    const h2hPts = (id: string) => {
      let s = 0;
      for (const [opp, p] of h2h.get(id) ?? []) if (ids.has(opp)) s += p;
      return r2(s);
    };
    g.sort((x, y) => h2hPts(y.teamId) - h2hPts(x.teamId) || y.linesWon - x.linesWon || x.teamId.localeCompare(y.teamId));
    for (let i = 0; i < g.length; i++) {
      const r = g[i];
      const others = g.filter((o) => o !== r);
      const h2hSplit = others.every((o) => h2hPts(o.teamId) !== h2hPts(r.teamId));
      const linesSplit = others.every((o) => o.linesWon !== r.linesWon);
      r.tiebreakNote = h2hSplit
        ? `Level on points; ordered by head-to-head (${h2hPts(r.teamId)} pts)`
        : linesSplit
          ? `Level on points and head-to-head; ordered by ${r.linesWon} courts won`
          : "Level on points, head-to-head and courts won";
    }
    ordered.push(...g);
  }
  ordered.forEach((r, i) => (r.rank = i + 1));
  return ordered;
}
