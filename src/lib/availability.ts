import "server-only";
import { and, eq, inArray } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { getSchedule, teamCols, type ScheduleRow } from "./queries";
import { featuredWeek } from "./weeks";

export type AvailabilityStatus = "yes" | "maybe" | "no";

export const availabilityLabel: Record<AvailabilityStatus | "", string> = {
  yes: "Available", maybe: "Maybe", no: "Not available", "": "No reply",
};

/** The signed-in player's teams this season, each with its schedule and the player's answers by week */
export async function getMyAvailability(playerId: string, seasonId: string) {
  const entries = await db
    .select({ entry: s.rosterEntries, team: teamCols() })
    .from(s.rosterEntries).innerJoin(s.teams, eq(s.teams.id, s.rosterEntries.teamId))
    .where(and(eq(s.rosterEntries.playerId, playerId), eq(s.teams.seasonId, seasonId)));
  if (!entries.length) return [];
  const schedule = await getSchedule(seasonId);
  // "Upcoming" follows the app's current week, so a past season still shows its unplayed weeks
  const { current } = featuredWeek(schedule);
  const isUpcoming = (m: ScheduleRow) => m.status === "scheduled" && current != null && m.week >= current;
  const answers = await db.select().from(s.availability)
    .where(inArray(s.availability.rosterEntryId, entries.map((e) => e.entry.id)));
  return entries.map(({ entry, team }) => {
    const matches: ScheduleRow[] = schedule.filter((m) => m.homeTeamId === team.id || m.awayTeamId === team.id);
    const byWeek: Record<number, AvailabilityStatus> = {};
    for (const a of answers) if (a.rosterEntryId === entry.id) byWeek[a.week] = a.status;
    return { entryId: entry.id, team, matches, byWeek, upcoming: matches.filter(isUpcoming) };
  });
}

/** Every roster player on a team with their answers, for the captain's grid */
export async function getTeamAvailability(teamId: string) {
  const roster = await db
    .select({ entry: s.rosterEntries, player: s.players })
    .from(s.rosterEntries).innerJoin(s.players, eq(s.players.id, s.rosterEntries.playerId))
    .where(eq(s.rosterEntries.teamId, teamId));
  roster.sort((a, b) => (a.entry.kind === b.entry.kind ? a.player.fullName.localeCompare(b.player.fullName) : a.entry.kind === "regular" ? -1 : 1));
  const answers = roster.length
    ? await db.select().from(s.availability).where(inArray(s.availability.rosterEntryId, roster.map((r) => r.entry.id)))
    : [];
  const map = new Map(answers.map((a) => [`${a.rosterEntryId}:${a.week}`, a.status as AvailabilityStatus]));
  return {
    players: roster.map((r) => ({ entryId: r.entry.id, name: r.player.fullName, sub: r.entry.kind === "sub" })),
    answer: (entryId: string, week: number): AvailabilityStatus | "" => map.get(`${entryId}:${week}`) ?? "",
  };
}

/** Columns for the grids: short date and the opponent's name */
export function gridMatches(matches: ScheduleRow[], teamId: string) {
  return matches.map((m) => {
    const [, mo, d] = m.matchDate.split("-").map(Number);
    const home = m.homeTeamId === teamId;
    const [h, min] = m.startTime.split(":").map(Number);
    const time = `${((h + 11) % 12) + 1}:${String(min).padStart(2, "0")}`;
    return { week: m.week, date: `${mo}/${d}`, time, opponent: home ? m.awayName : m.homeName, home };
  });
}
