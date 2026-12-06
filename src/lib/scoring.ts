/**
 * Line scoring for STC Team Men's Night (fixed-time format).
 *
 * Team A is the side that won the first set.
 *   A wins both sets                              1    / 0
 *   A won set 1, leads set 2 by 2+ at the horn    1    / 0
 *   A won set 1, set 2 tied or within 1 game      0.75 / 0.25
 *   A won set 1, B leads set 2 by 2+              0.5  / 0.5
 *   Sets split, match tiebreak not finished       0.5  / 0.5
 *   Sets split, match tiebreak won                1    / 0.5 (winner / loser)
 *   Forfeit                                        0 for the forfeiting side, 1 for the other
 */

export type Side = "home" | "away";
export type Score = [number, number] | null; // [home, away]

export interface LineScoreInput {
  set1: Score;
  set2: Score;
  /** Set 2 stopped by the horn. Inferred when the score is not a finished set. */
  set2Unfinished?: boolean;
  /** Match tiebreak to 10 in place of a third set */
  tiebreak: Score;
  tiebreakUnfinished?: boolean;
  forfeitBy?: Side | null;
}

export interface LinePoints {
  home: number;
  away: number;
  /** Things a reviewer should look at; empty when the line is clean */
  warnings: string[];
  /** Whether set 2 / tiebreak were treated as unfinished */
  set2Unfinished: boolean;
  tiebreakUnfinished: boolean;
}

/** A finished set: 6+ games with a 2-game lead, or 7-6 */
export function isFinishedSet(a: number, b: number): boolean {
  const hi = Math.max(a, b), lo = Math.min(a, b);
  return (hi >= 6 && hi - lo >= 2) || (hi === 7 && lo === 6);
}

/** A finished match tiebreak: 10+ points with a 2-point lead */
export function isFinishedTiebreak(a: number, b: number): boolean {
  const hi = Math.max(a, b), lo = Math.min(a, b);
  return hi >= 10 && hi - lo >= 2;
}

function forSide(aSide: Side, aPts: number, bPts: number) {
  return aSide === "home" ? { home: aPts, away: bPts } : { home: bPts, away: aPts };
}

export function computeLinePoints(input: LineScoreInput): LinePoints {
  const warnings: string[] = [];
  let set2Unfinished = !!input.set2Unfinished;
  let tiebreakUnfinished = !!input.tiebreakUnfinished;

  if (input.forfeitBy) {
    const r = input.forfeitBy === "home" ? { home: 0, away: 1 } : { home: 1, away: 0 };
    return { ...r, warnings, set2Unfinished: false, tiebreakUnfinished: false };
  }

  const s1 = input.set1;
  if (!s1) {
    return { home: 0, away: 0, warnings: ["No first-set score"], set2Unfinished, tiebreakUnfinished };
  }
  if (s1[0] === s1[1] || !isFinishedSet(s1[0], s1[1])) {
    warnings.push(
      "First set isn't a finished set. The rules don't cover time running out in set 1, so check this court.",
    );
    if (s1[0] === s1[1]) {
      return { home: 0.5, away: 0.5, warnings, set2Unfinished, tiebreakUnfinished };
    }
  }
  const aSide: Side = s1[0] > s1[1] ? "home" : "away";
  const a = (s: [number, number]) => (aSide === "home" ? s[0] : s[1]);
  const b = (s: [number, number]) => (aSide === "home" ? s[1] : s[0]);

  const s2 = input.set2 ?? [0, 0];
  if (!input.set2) warnings.push("No second-set score; treated as 0-0 when play ended");
  if (!set2Unfinished && !isFinishedSet(s2[0], s2[1])) set2Unfinished = true;

  const diff = a(s2) - b(s2);

  if (set2Unfinished) {
    if (input.tiebreak) warnings.push("A tiebreak score is recorded but set 2 wasn't finished");
    if (diff >= 2) return { ...forSide(aSide, 1, 0), warnings, set2Unfinished, tiebreakUnfinished };
    if (diff >= -1) return { ...forSide(aSide, 0.75, 0.25), warnings, set2Unfinished, tiebreakUnfinished };
    return { ...forSide(aSide, 0.5, 0.5), warnings, set2Unfinished, tiebreakUnfinished };
  }

  // Set 2 finished
  if (diff > 0) {
    if (input.tiebreak) warnings.push("A tiebreak score is recorded but the same side won both sets");
    return { ...forSide(aSide, 1, 0), warnings, set2Unfinished, tiebreakUnfinished };
  }

  // Sets split: the match tiebreak decides the bonus
  const tb = input.tiebreak;
  if (!tb) return { home: 0.5, away: 0.5, warnings, set2Unfinished, tiebreakUnfinished: true };
  if (!tiebreakUnfinished && !isFinishedTiebreak(tb[0], tb[1])) tiebreakUnfinished = true;
  if (tiebreakUnfinished || tb[0] === tb[1]) {
    return { home: 0.5, away: 0.5, warnings, set2Unfinished, tiebreakUnfinished: true };
  }
  return tb[0] > tb[1]
    ? { home: 1, away: 0.5, warnings, set2Unfinished, tiebreakUnfinished }
    : { home: 0.5, away: 1, warnings, set2Unfinished, tiebreakUnfinished };
}

export function formatScore(input: LineScoreInput): string {
  if (input.forfeitBy) return `${input.forfeitBy === "home" ? "Home" : "Away"} forfeit`;
  const parts: string[] = [];
  if (input.set1) parts.push(`${input.set1[0]}-${input.set1[1]}`);
  if (input.set2) parts.push(`${input.set2[0]}-${input.set2[1]}${input.set2Unfinished ? "*" : ""}`);
  if (input.tiebreak) parts.push(`[${input.tiebreak[0]}-${input.tiebreak[1]}${input.tiebreakUnfinished ? "*" : ""}]`);
  return parts.join(" ");
}

export function formatPoints(n: number): string {
  if (Number.isInteger(n)) return String(n);
  return String(n).replace(/^0\./, ".");
}
