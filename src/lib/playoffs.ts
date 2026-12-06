/**
 * Playoffs: every team qualifies, seeded by final standings.
 * 8 teams: 1v8, 2v7, 3v6, 4v5. 7 teams: seed 1 bye. 6 teams: seeds 1 and 2 bye.
 * Later rounds: highest remaining seed plays the lowest remaining seed.
 * At most three team matches fit in one night, so a round of four spans two weeks.
 */

export interface Pairing { high: number; low: number }
export interface Round { name: string; pairings: Pairing[]; byes: number[]; nights: Pairing[][] }

export const MATCHES_PER_NIGHT = 3;

function roundName(teamsLeft: number): string {
  if (teamsLeft <= 2) return "final";
  if (teamsLeft <= 4) return "semifinal";
  return "quarterfinal";
}

/** First-round pairings and byes for n seeds (n from 2 to 8) */
export function firstRound(n: number): { pairings: Pairing[]; byes: number[] } {
  if (n < 2 || n > 8) throw new Error("Playoffs support 2 to 8 teams");
  // Bracket size is the next power of two; top seeds fill the gap with byes
  const size = n <= 2 ? 2 : n <= 4 ? 4 : 8;
  const byeCount = size - n;
  const byes = Array.from({ length: byeCount }, (_, i) => i + 1);
  const playing = Array.from({ length: n - byeCount }, (_, i) => i + 1 + byeCount);
  const pairings: Pairing[] = [];
  for (let i = 0; i < playing.length / 2; i++) {
    pairings.push({ high: playing[i], low: playing[playing.length - 1 - i] });
  }
  return { pairings, byes };
}

/** Re-seeded next round: highest remaining v lowest remaining */
export function nextRound(remainingSeeds: number[]): Pairing[] {
  const s = [...remainingSeeds].sort((a, b) => a - b);
  const out: Pairing[] = [];
  for (let i = 0; i < s.length / 2; i++) out.push({ high: s[i], low: s[s.length - 1 - i] });
  return out;
}

export function splitIntoNights(pairings: Pairing[], perNight = MATCHES_PER_NIGHT): Pairing[][] {
  if (pairings.length <= perNight) return [pairings];
  // Spread evenly: 4 matches -> 2 + 2, matching how Spring 2024 ran its quarterfinals
  const nights = Math.ceil(pairings.length / perNight);
  const per = Math.ceil(pairings.length / nights);
  const out: Pairing[][] = [];
  for (let i = 0; i < pairings.length; i += per) out.push(pairings.slice(i, i + per));
  return out;
}

export function firstRoundPlan(n: number): Round {
  const { pairings, byes } = firstRound(n);
  return { name: roundName(n), pairings, byes, nights: splitIntoNights(pairings) };
}
