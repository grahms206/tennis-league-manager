/** Match a handwritten name to a known player. */

export type Candidate = { id: string; fullName: string; aliases?: string[]; onTeam?: boolean };
export type NameMatch = { playerId: string | null; fullName: string | null; confidence: number; how: string };

const SUFFIX = new Set(["jr", "sr", "ii", "iii", "iv"]);
export function nameKey(s: string): string[] {
  return s.toLowerCase().replace(/[^a-z\s]/g, "").split(/\s+/).filter((w) => w && !SUFFIX.has(w));
}

function lev(a: string, b: string): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++)
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}
export function similarity(a: string, b: string): number {
  if (!a && !b) return 1;
  return 1 - lev(a, b) / Math.max(a.length, b.length);
}

export function matchName(written: string, candidates: Candidate[]): NameMatch {
  const none: NameMatch = { playerId: null, fullName: null, confidence: 0, how: "none" };
  const w = nameKey(written);
  if (!w.length) return none;
  const pools = [candidates.filter((c) => c.onTeam), candidates];
  const hit = (c: Candidate, confidence: number, how: string): NameMatch => ({ playerId: c.id, fullName: c.fullName, confidence, how });

  // Exact name or known alias
  for (const pool of pools) {
    const exact = pool.filter((c) => nameKey(c.fullName).join(" ") === w.join(" ") || c.aliases?.some((a) => nameKey(a).join(" ") === w.join(" ")));
    if (exact.length === 1) return hit(exact[0], 0.98, "exact");
  }
  const fl = (c: Candidate) => { const k = nameKey(c.fullName); return [k[0], k[k.length - 1]]; };
  // First and last name
  if (w.length >= 2) {
    for (const pool of pools) {
      const m = pool.filter((c) => { const [f, l] = fl(c); return f === w[0] && l === w[w.length - 1]; });
      if (m.length === 1) return hit(m[0], 0.95, "first-last");
    }
    // Initial + last ("J. Barnes")
    if (w[0].length === 1) {
      for (const pool of pools) {
        const m = pool.filter((c) => { const [f, l] = fl(c); return f.startsWith(w[0]) && similarity(l, w[w.length - 1]) >= 0.8; });
        if (m.length === 1) return hit(m[0], 0.8, "initial");
      }
    }
  } else {
    // Last name only ("Young"), or a short form of it
    for (const pool of pools) {
      let m = pool.filter((c) => fl(c)[1] === w[0]);
      if (!m.length) m = pool.filter((c) => fl(c)[1].startsWith(w[0]) && w[0].length >= 3);
      if (m.length === 1) return hit(m[0], 0.7, "last-name");
    }
  }
  // Fuzzy whole-name match
  let best: Candidate | null = null, bestScore = 0, onTeamBonus = 0;
  for (const c of candidates) {
    const sc = similarity(nameKey(c.fullName).join(" "), w.join(" ")) + (c.onTeam ? 0.04 : 0);
    if (sc > bestScore) { bestScore = sc; best = c; onTeamBonus = c.onTeam ? 0.04 : 0; }
  }
  if (best && bestScore - onTeamBonus >= 0.78) return hit(best, Math.min(0.9, bestScore - 0.1), "fuzzy");
  return none;
}
