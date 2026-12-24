import "server-only";
import { and, eq, inArray } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { fmtDate, fmtTime } from "./format";
import { featuredWeek } from "./weeks";
import type { ScheduleRow } from "./queries";

/**
 * Lineup emails are a preview only. There is no code that sends one, and Grahm
 * wants it kept that way (2026-12-24): the app must have no way to email a team.
 * This flag only changes wording on My team. See email-policy.ts.
 */
export const LINEUP_EMAIL_SENDING_ENABLED = false;

export type LineupCourt = { court: number; physical: number | undefined; players: string[] };

/** The team's next match still to be played (the one captains set a lineup for) */
export function nextMatchFor(all: ScheduleRow[], teamId: string): ScheduleRow | undefined {
  const { current } = featuredWeek(all);
  return all.find((m) => (m.homeTeamId === teamId || m.awayTeamId === teamId) && current != null && m.week >= current && m.status === "scheduled");
}

/** Court-by-court lineup for one team in one match, and whether it has been published */
export async function getLineup(teamId: string, matchId: string, lineCourts: number[]) {
  const slots = await db
    .select({ lineNo: s.lineupSlots.lineNo, position: s.lineupSlots.position, publishedAt: s.lineupSlots.publishedAt, name: s.players.fullName, playerId: s.players.id })
    .from(s.lineupSlots).innerJoin(s.players, eq(s.players.id, s.lineupSlots.playerId))
    .where(and(eq(s.lineupSlots.teamId, teamId), eq(s.lineupSlots.teamMatchId, matchId)));
  const courts: LineupCourt[] = [1, 2, 3, 4, 5, 6].map((court) => ({
    court, physical: lineCourts[court - 1],
    players: slots.filter((x) => x.lineNo === court).sort((a, b) => a.position - b.position).map((x) => x.name),
  }));
  const publishedAt = slots.find((x) => x.publishedAt)?.publishedAt ?? null;
  return { courts, publishedAt, playerIds: slots.map((x) => x.playerId), filled: slots.length };
}

export type EmailScope = "players" | "team";

/** Who a lineup email would go to: names, and whether we have an address for each (addresses stay server-side) */
export async function lineupRecipients(teamId: string, lineupPlayerIds: string[], scope: EmailScope) {
  const roster = await db
    .select({ id: s.players.id, name: s.players.fullName, playerEmail: s.players.email })
    .from(s.rosterEntries).innerJoin(s.players, eq(s.players.id, s.rosterEntries.playerId))
    .where(eq(s.rosterEntries.teamId, teamId));
  const people = scope === "team" ? roster : roster.filter((p) => lineupPlayerIds.includes(p.id));
  const accounts = people.length
    ? await db.select({ playerId: s.userPlayers.playerId, email: s.appUsers.email }).from(s.userPlayers)
        .innerJoin(s.appUsers, eq(s.appUsers.id, s.userPlayers.userId)).where(inArray(s.userPlayers.playerId, people.map((p) => p.id)))
    : [];
  return people
    .map((p) => ({ name: p.name, email: accounts.find((a) => a.playerId === p.id)?.email ?? p.playerEmail ?? null }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** Plain-text lineup email, the same for every recipient */
export function lineupEmail(teamName: string, match: ScheduleRow, teamId: string, courts: LineupCourt[]) {
  const opponent = match.homeTeamId === teamId ? `v ${match.awayName}` : `@ ${match.homeName}`;
  const when = `${fmtDate(match.matchDate, { weekday: "long", month: "long", day: "numeric" })} at ${fmtTime(match.startTime)}`;
  const subject = `${teamName} lineup: week ${match.week} ${opponent}`;
  const body = [
    `${teamName} ${opponent}, ${when}.`,
    "",
    ...courts.map((c) => `Court ${c.court}${c.physical ? ` (#${c.physical})` : ""}: ${c.players.length ? c.players.join(" & ") : "TBD"}`),
    "",
    "See the full lineup any time on the Lineup page.",
  ].join("\n");
  return { subject, body };
}
