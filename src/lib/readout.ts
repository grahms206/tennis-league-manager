import { eq, inArray } from "drizzle-orm";
import { leagueIdOfSeason } from "./league-of";
import { db, schema as s } from "@/db";
import { matchName, type Candidate } from "./names";
import { emptyDraft, type DraftResult, type DraftPlayer } from "./draft";
import type { CardReadout } from "./scorecard-reader";

type MatchRow = typeof s.teamMatches.$inferSelect;

/** Players to match handwritten names against: both rosters first, then everyone */
export async function candidatesFor(match: MatchRow) {
  const roster = await db
    .select({ teamId: s.rosterEntries.teamId, playerId: s.rosterEntries.playerId })
    .from(s.rosterEntries)
    .where(inArray(s.rosterEntries.teamId, [match.homeTeamId, match.awayTeamId]));
  const players = await db.select({ id: s.players.id, fullName: s.players.fullName }).from(s.players)
    .where(eq(s.players.leagueId, await leagueIdOfSeason(match.seasonId)));
  const aliases = await db.select().from(s.playerAliases);
  const aliasMap = new Map<string, string[]>();
  for (const a of aliases) aliasMap.set(a.playerId, [...(aliasMap.get(a.playerId) ?? []), a.alias]);
  const onTeam = (teamId: string) => new Set(roster.filter((r) => r.teamId === teamId).map((r) => r.playerId));
  const homeSet = onTeam(match.homeTeamId), awaySet = onTeam(match.awayTeamId);
  const build = (set: Set<string>): Candidate[] =>
    players.map((p) => ({ id: p.id, fullName: p.fullName, aliases: aliasMap.get(p.id), onTeam: set.has(p.id) }));
  return { home: build(homeSet), away: build(awaySet), homeSet, awaySet };
}

const pair = (a: number[]): [number, number] | null => (a.length === 2 ? [a[0], a[1]] : null);

/** Turn the photo read-out into a reviewable draft with names matched and problems flagged */
export async function readoutToDraft(readout: CardReadout, match: MatchRow, lineCourts: number[]): Promise<DraftResult> {
  const c = await candidatesFor(match);
  const draft = emptyDraft(lineCourts);
  draft.notes = [...readout.card_notes];
  for (const rl of readout.lines) {
    const line = draft.lines.find((l) => l.lineNo === rl.line);
    if (!line) continue;
    const flags: string[] = [...rl.notes];
    const toPlayers = (side: "home" | "away"): DraftPlayer[] => {
      const r = rl[side];
      return [[r.player1, r.player1_sub], [r.player2, r.player2_sub]].map(([written, sub], i) => {
        const w = String(written).trim();
        if (!w) return { written: "", playerId: null, isSub: Boolean(sub) };
        const m = matchName(w, c[side]);
        const uncertain = rl.uncertain_fields.includes(`${side}.player${i + 1}`);
        if (!m.playerId) flags.push(`${side === "home" ? "Home" : "Away"}: "${w}" isn't a known player. Pick one or add them.`);
        else if (m.confidence < 0.9 || uncertain) flags.push(`${side === "home" ? "Home" : "Away"}: check "${w}" → ${m.fullName}`);
        const set = side === "home" ? c.homeSet : c.awaySet;
        return { written: w, playerId: m.playerId, isSub: Boolean(sub) || (m.playerId ? !set.has(m.playerId) : true), confidence: m.confidence };
      });
    };
    line.home = toPlayers("home");
    line.away = toPlayers("away");
    if (rl.court != null) {
      line.court = rl.court;
      if (rl.court !== lineCourts[rl.line - 1]) flags.push(`Court written as ${rl.court}; line ${rl.line} usually plays on ${lineCourts[rl.line - 1]}`);
    }
    line.forfeitBy = rl.forfeit_by === "none" ? null : rl.forfeit_by;
    line.set1 = pair(rl.set1);
    line.set2 = pair(rl.set2);
    line.set2Unfinished = rl.set2_unfinished;
    line.tiebreak = pair(rl.tiebreak);
    if (rl.written_home_points != null && rl.written_away_points != null) {
      line.writtenPoints = { home: rl.written_home_points, away: rl.written_away_points };
    }
    for (const f of rl.uncertain_fields) if (!f.includes("player")) flags.push(`Check ${f.replace("set", "set ")}`);
    line.flags = flags;
  }
  return draft;
}

