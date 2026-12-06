import type { ScheduleRow } from "./queries";

/** The week to feature on the home page: the next unplayed week, or the last one */
export function featuredWeek(rows: ScheduleRow[], today = new Date().toISOString().slice(0, 10)) {
  const weeks = [...new Set(rows.map((r) => r.week))].sort((a, b) => a - b);
  if (!weeks.length) return { current: null, previous: null };
  const dateOf = (w: number) => rows.find((r) => r.week === w)!.matchDate;
  let current = weeks.find((w) => dateOf(w) >= today);
  if (current == null) {
    // Past season: first week after the last week with any result
    const played = rows.filter((r) => r.status !== "scheduled").map((r) => r.week);
    const last = played.length ? Math.max(...played) : 0;
    current = weeks.find((w) => w > last) ?? weeks[weeks.length - 1];
  }
  const idx = weeks.indexOf(current);
  return { current, previous: idx > 0 ? weeks[idx - 1] : null };
}
