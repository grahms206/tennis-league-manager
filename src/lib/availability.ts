import "server-only";
import { and, eq, inArray } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { getSchedule, type ScheduleRow } from "./queries";
import { featuredWeek } from "./weeks";

export type AvailabilityStatus = "yes" | "maybe" | "no";

export const availabilityLabel: Record<AvailabilityStatus | "", string> = {
  yes: "Available", maybe: "Maybe", no: "Not available", "": "No reply",
};

/** The signed-in player's teams this season, each with its schedule and the player's answers by week */
export async function getMyAvailability(playerId: string, seasonId: string) {
  const entries = await db
    .select({ entry: s.rosterEntries, team: s.teams })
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
