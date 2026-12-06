import { describe, it, expect } from "vitest";
import { computeLinePoints } from "./scoring";

const pts = (i: Parameters<typeof computeLinePoints>[0]) => {
  const r = computeLinePoints(i);
  return [r.home, r.away];
};

describe("line scoring", () => {
  it("both sets to one side", () => {
    expect(pts({ set1: [6, 4], set2: [6, 3], tiebreak: null })).toEqual([1, 0]);
    expect(pts({ set1: [2, 6], set2: [1, 6], tiebreak: null })).toEqual([0, 1]);
  });
  it("set 1 winner leads unfinished set 2 by 2+", () => {
    expect(pts({ set1: [6, 4], set2: [4, 2], tiebreak: null })).toEqual([1, 0]);
  });
  it("set 1 winner level or within one in set 2", () => {
    expect(pts({ set1: [6, 4], set2: [3, 3], tiebreak: null })).toEqual([0.75, 0.25]);
    expect(pts({ set1: [5, 7], set2: [3, 4], tiebreak: null })).toEqual([0.25, 0.75]);
    expect(pts({ set1: [6, 4], set2: [2, 3], tiebreak: null })).toEqual([0.75, 0.25]);
  });
  it("set 1 loser leads set 2 by 2+", () => {
    expect(pts({ set1: [6, 4], set2: [1, 4], tiebreak: null })).toEqual([0.5, 0.5]);
  });
  it("split sets, tiebreak unfinished or not played", () => {
    expect(pts({ set1: [6, 4], set2: [4, 6], tiebreak: null })).toEqual([0.5, 0.5]);
    expect(pts({ set1: [6, 4], set2: [4, 6], tiebreak: [7, 5] })).toEqual([0.5, 0.5]);
  });
  it("split sets, tiebreak won", () => {
    expect(pts({ set1: [6, 2], set2: [2, 6], tiebreak: [3, 10] })).toEqual([0.5, 1]);
    expect(pts({ set1: [6, 4], set2: [5, 7], tiebreak: [11, 9] })).toEqual([1, 0.5]);
  });
  it("forfeits", () => {
    expect(pts({ set1: null, set2: null, tiebreak: null, forfeitBy: "home" })).toEqual([0, 1]);
    expect(pts({ set1: null, set2: null, tiebreak: null, forfeitBy: "away" })).toEqual([1, 0]);
  });
  it("matches the March 17, 2025 card: 3.5 to 4", () => {
    const card = [
      { set1: [6, 4], set2: [6, 3], tiebreak: null },
      { set1: [6, 2], set2: [2, 6], tiebreak: [3, 10] },
      { set1: [2, 6], set2: [1, 6], tiebreak: null },
      { set1: [6, 4], set2: [5, 7], tiebreak: [11, 9] },
      { set1: [7, 5], set2: [4, 6], tiebreak: [10, 5] },
      { set1: null, set2: null, tiebreak: null, forfeitBy: "home" as const },
    ] as Parameters<typeof computeLinePoints>[0][];
    const total = card.map(computeLinePoints).reduce((s, p) => [s[0] + p.home, s[1] + p.away], [0, 0]);
    expect(total).toEqual([3.5, 4]);
  });
  it("flags an unfinished first set", () => {
    expect(computeLinePoints({ set1: [4, 3], set2: null, tiebreak: null }).warnings.length).toBeGreaterThan(0);
  });
});
