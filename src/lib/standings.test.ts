import { describe, it, expect } from "vitest";
import { computeStandings, type MatchResult } from "./standings";
import { firstRound, nextRound, splitIntoNights } from "./playoffs";

const line = (h: number, a: number) => ({ homePoints: h, awayPoints: a, setsHome: 0, setsAway: 0, gamesHome: 0, gamesAway: 0 });
const match = (home: string, away: string, pts: [number, number][]): MatchResult => ({
  homeTeamId: home, awayTeamId: away, lines: pts.map(([h, a]) => line(h, a)),
});

describe("standings", () => {
  it("ranks by total points", () => {
    const s = computeStandings(["A", "B", "C"], [
      match("A", "B", [[1, 0], [1, 0], [1, 0], [0, 1], [0, 1], [1, 0]]),
      match("B", "C", [[1, 0], [1, 0], [1, 0], [1, 0], [1, 0], [1, 0]]),
    ]);
    expect(s.map((r) => r.teamId)).toEqual(["B", "A", "C"]);
    expect(s[0].points).toBe(8);
  });
  it("breaks a points tie on head-to-head", () => {
    // A and B both finish on 8; B beat A head to head
    const s = computeStandings(["A", "B", "C"], [
      match("A", "B", [[0, 1], [0, 1], [0, 1], [0, 1], [1, 0], [1, 0]]), // A 2, B 4
      match("A", "C", [[1, 0], [1, 0], [1, 0], [1, 0], [1, 0], [1, 0]]), // A 6
      match("B", "C", [[1, 0], [1, 0], [1, 0], [1, 0], [0, 1], [0, 1]]), // B 4
    ]);
    expect(s[0].teamId).toBe("B");
    expect(s[1].teamId).toBe("A");
    expect(s[0].tiebreakNote).toMatch(/head-to-head/);
  });
});

describe("playoffs", () => {
  it("8 teams: 1v8, 2v7, 3v6, 4v5 over two nights", () => {
    const r = firstRound(8);
    expect(r.byes).toEqual([]);
    expect(r.pairings).toEqual([{ high: 1, low: 8 }, { high: 2, low: 7 }, { high: 3, low: 6 }, { high: 4, low: 5 }]);
    expect(splitIntoNights(r.pairings).map((n) => n.length)).toEqual([2, 2]);
  });
  it("7 teams: seed 1 bye", () => {
    const r = firstRound(7);
    expect(r.byes).toEqual([1]);
    expect(r.pairings).toEqual([{ high: 2, low: 7 }, { high: 3, low: 6 }, { high: 4, low: 5 }]);
  });
  it("6 teams: seeds 1 and 2 bye", () => {
    const r = firstRound(6);
    expect(r.byes).toEqual([1, 2]);
    expect(r.pairings).toEqual([{ high: 3, low: 6 }, { high: 4, low: 5 }]);
  });
  it("semifinals re-seed", () => {
    expect(nextRound([1, 2, 6, 4])).toEqual([{ high: 1, low: 6 }, { high: 2, low: 4 }]);
  });
});
