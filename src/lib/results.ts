import "server-only";
import { and, eq, inArray, asc } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { computeLinePoints } from "./scoring";
import { leagueIdOfSeason } from "./league-of";
import { emptyDraft, type DraftResult, type DraftLine } from "./draft";
export { readoutToDraft } from "./readout";
import { isCaptainOf, isLeagueAdmin, type CurrentUser } from "./auth";

export type MatchRow = typeof s.teamMatches.$inferSelect;

export async function getMatchWithLeague(matchId: string) {
  const [row] = await db
    .select({ match: s.teamMatches, season: s.seasons, league: s.leagues })
    .from(s.teamMatches)
    .innerJoin(s.seasons, eq(s.seasons.id, s.teamMatches.seasonId))
    .innerJoin(s.leagues, eq(s.leagues.id, s.seasons.leagueId))
    .where(eq(s.teamMatches.id, matchId));
  return row ?? null;
}

/** Who may do what to a match's result */
export function permissions(u: CurrentUser | null, match: MatchRow, leagueId: string) {
  const admin = isLeagueAdmin(u, leagueId);
  const home = isCaptainOf(u, match.homeTeamId);
  const away = isCaptainOf(u, match.awayTeamId);
  return {
    admin,
    canEdit: admin || (home && ["scheduled", "draft", "disputed"].includes(match.status)),
    canConfirm: (away || admin) && match.status === "submitted",
    isHomeCaptain: home,
    isAwayCaptain: away,
  };
}

/** Existing result, or a stored read-out, or an empty form */
export async function loadDraft(match: MatchRow, lineCourts: number[]): Promise<DraftResult> {
  // A fresh photo read-out wins over anything saved before it
  if (match.extraction) return match.extraction as DraftResult;
  const lines = await db.select().from(s.lines).where(eq(s.lines.teamMatchId, match.id)).orderBy(asc(s.lines.lineNo));
  if (!lines.length) return emptyDraft(lineCourts);
  const lp = await db
    .select({ lp: s.linePlayers, name: s.players.fullName })
    .from(s.linePlayers)
    .innerJoin(s.players, eq(s.players.id, s.linePlayers.playerId))
    .where(inArray(s.linePlayers.lineId, lines.map((l) => l.id)));
  const draft = emptyDraft(lineCourts);
  const pairOf = (h: number | null, a: number | null): [number, number] | null => (h == null || a == null ? null : [h, a]);
  draft.lines = lines.map((l): DraftLine => {
    const side = (sd: "home" | "away") => [1, 2].map((pos) => {
      const x = lp.find((r) => r.lp.lineId === l.id && r.lp.side === sd && r.lp.position === pos);
      return x ? { written: x.name, playerId: x.lp.playerId, isSub: x.lp.isSub } : { written: "", playerId: null, isSub: false };
    });
    return {
      lineNo: l.lineNo, court: l.court, home: side("home"), away: side("away"),
      set1: pairOf(l.set1Home, l.set1Away), set2: pairOf(l.set2Home, l.set2Away), set2Unfinished: l.set2Unfinished,
      tiebreak: pairOf(l.tbHome, l.tbAway), tiebreakUnfinished: l.tbUnfinished, forfeitBy: l.forfeitBy,
      writtenPoints: l.writtenHomePoints != null && l.writtenAwayPoints != null ? { home: l.writtenHomePoints, away: l.writtenAwayPoints } : null,
      flags: [],
    };
  });
  return draft;
}

/** Problems that block sending the result to the other captain, one message per court */
export function validateDraft(d: DraftResult, word = "Court"): string[] {
  const errs: string[] = [];
  for (const l of d.lines) {
    if (l.forfeitBy) continue;
    const missing = [...l.home, ...l.away].filter((p) => !p.playerId && !p.newName?.trim()).length;
    const parts: string[] = [];
    if (missing) parts.push(missing === 4 ? "pick the four players" : `pick ${missing} more player${missing > 1 ? "s" : ""}`);
    if (!l.set1) parts.push("enter the first-set score");
    if (parts.length) errs.push(`${word} ${l.lineNo}: ${parts.join(" and ")}`);
  }
  return errs;
}

async function audit(userId: string | null, entityId: string, action: string, detail?: unknown) {
  await db.insert(s.auditLog).values({ userId, entity: "team_match", entityId, action, detail: detail ?? null });
}

/** Write the draft's lines and players, replacing what was there */
export async function writeLines(match: MatchRow, d: DraftResult) {
  const leagueId = await leagueIdOfSeason(match.seasonId); // new names join this league's players
  await db.transaction(async (tx) => {
    await tx.delete(s.lines).where(eq(s.lines.teamMatchId, match.id));
    for (const l of d.lines) {
      const pts = computeLinePoints({
        set1: l.set1, set2: l.set2, set2Unfinished: l.set2Unfinished,
        tiebreak: l.tiebreak, tiebreakUnfinished: l.tiebreakUnfinished, forfeitBy: l.forfeitBy,
      });
      const [row] = await tx.insert(s.lines).values({
        teamMatchId: match.id, lineNo: l.lineNo, court: l.court,
        set1Home: l.set1?.[0] ?? null, set1Away: l.set1?.[1] ?? null,
        set2Home: l.set2?.[0] ?? null, set2Away: l.set2?.[1] ?? null,
        set2Unfinished: pts.set2Unfinished,
        tbHome: l.tiebreak?.[0] ?? null, tbAway: l.tiebreak?.[1] ?? null,
        tbUnfinished: l.tiebreak ? pts.tiebreakUnfinished : false,
        forfeitBy: l.forfeitBy,
        homePoints: pts.home, awayPoints: pts.away,
        writtenHomePoints: l.writtenPoints?.home ?? null, writtenAwayPoints: l.writtenPoints?.away ?? null,
      }).returning();
      for (const [side, ps] of [["home", l.home], ["away", l.away]] as const) {
        for (let i = 0; i < ps.length; i++) {
          const p = ps[i];
          let playerId = p.playerId;
          if (!playerId && p.newName?.trim()) {
            const [np] = await tx.insert(s.players).values({ leagueId, fullName: p.newName.trim() }).returning();
            playerId = np.id;
          }
          if (!playerId) continue;
          await tx.insert(s.linePlayers).values({ lineId: row.id, side, position: i + 1, playerId, isSub: p.isSub });
          if (p.written && p.written !== p.newName && p.written.length > 1) {
            const [pl] = await tx.select().from(s.players).where(eq(s.players.id, playerId));
            if (pl && pl.fullName !== p.written) {
              await tx.insert(s.playerAliases).values({ alias: p.written, playerId }).onConflictDoNothing();
            }
          }
        }
      }
    }
  });
}

export async function saveResult(u: CurrentUser, matchId: string, d: DraftResult, submit: boolean) {
  const ctx = await getMatchWithLeague(matchId);
  if (!ctx) throw new Error("Match not found");
  const perm = permissions(u, ctx.match, ctx.league.id);
  if (!perm.canEdit) throw new Error("You can't change this result");
  if (submit) {
    const errs = validateDraft(d);
    if (errs.length) return { ok: false as const, errors: errs };
  }
  await writeLines(ctx.match, d);
  const wasConfirmed = ctx.match.status === "confirmed";
  // An admin editing a published result keeps it published; otherwise it moves along the flow
  const status = wasConfirmed ? "confirmed" : submit ? "submitted" : "draft";
  await db.update(s.teamMatches).set({
    status,
    extraction: null,
    ...(submit && !wasConfirmed ? { submittedBy: u.id, submittedAt: new Date(), disputeNote: null } : {}),
  }).where(eq(s.teamMatches.id, matchId));
  await audit(u.id, matchId, wasConfirmed ? "edited-published" : submit ? "submitted" : "saved-draft", d);
  return { ok: true as const, status };
}

export async function confirmResult(u: CurrentUser, matchId: string) {
  const ctx = await getMatchWithLeague(matchId);
  if (!ctx) throw new Error("Match not found");
  if (!permissions(u, ctx.match, ctx.league.id).canConfirm) throw new Error("You can't confirm this result");
  await db.update(s.teamMatches).set({ status: "confirmed", confirmedBy: u.id, confirmedAt: new Date() })
    .where(and(eq(s.teamMatches.id, matchId), eq(s.teamMatches.status, "submitted")));
  await audit(u.id, matchId, "confirmed");
}

export async function disputeResult(u: CurrentUser, matchId: string, note: string) {
  const ctx = await getMatchWithLeague(matchId);
  if (!ctx) throw new Error("Match not found");
  if (!permissions(u, ctx.match, ctx.league.id).canConfirm) throw new Error("You can't dispute this result");
  await db.update(s.teamMatches).set({ status: "disputed", disputeNote: note })
    .where(and(eq(s.teamMatches.id, matchId), eq(s.teamMatches.status, "submitted")));
  await audit(u.id, matchId, "disputed", { note });
}

export async function storeReadout(u: CurrentUser, match: MatchRow, photoPath: string, draft: DraftResult | null) {
  const matchId = match.id;
  await db.update(s.teamMatches).set({
    photoPath, extraction: draft, status: match.status === "confirmed" ? "confirmed" : "draft",
  }).where(eq(s.teamMatches.id, matchId));
  await audit(u.id, matchId, "photo-uploaded", { photoPath, read: !!draft });
}
