import {
  pgTable, pgEnum, uuid, text, integer, numeric, boolean, date, time,
  timestamp, jsonb, uniqueIndex, unique, index, primaryKey,
} from "drizzle-orm/pg-core";

/* Enums */
export const roleEnum = pgEnum("role", ["admin", "captain", "member"]);
export const rosterKindEnum = pgEnum("roster_kind", ["regular", "sub"]);
export const availabilityEnum = pgEnum("availability_status", ["yes", "no", "maybe"]);
export const roundEnum = pgEnum("round", ["regular", "quarterfinal", "semifinal", "final"]);
export const matchStatusEnum = pgEnum("match_status", [
  "scheduled", // nothing entered yet
  "draft", // home captain is reviewing a read-out or typed result
  "submitted", // sent to the away captain
  "disputed", // away captain sent it back with a note
  "confirmed", // both captains agree: counts in standings and stats
]);
export const sideEnum = pgEnum("side", ["home", "away"]);

const now = () => timestamp({ withTimezone: true }).notNull().defaultNow();

/* Organisation */
export const clubs = pgTable("clubs", {
  id: uuid().primaryKey().defaultRandom(),
  name: text().notNull(),
  createdAt: now(),
});

export const leagues = pgTable("leagues", {
  id: uuid().primaryKey().defaultRandom(),
  clubId: uuid().notNull().references(() => clubs.id),
  name: text().notNull(),
  slug: text().notNull().unique(),
  /** Physical court for each line, index 0 = line 1. Men's Night: 17,18,19,14,15,16 */
  lineCourts: integer().array().notNull(),
  /** What the league calls a line on screen ("set" at STC Men's Night). */
  lineWord: text().notNull().default("line"),
  scoringRule: text().notNull().default("stc-fixed-time-v1"),
  /** Sub and lineup rules. Empty for now; shape decided when the league sets rules. */
  lineupRules: jsonb().notNull().default({}),
  matchNight: text().notNull().default("Monday"),
  startTimes: time().array().notNull(),
  createdAt: now(),
});

export const seasons = pgTable("seasons", {
  id: uuid().primaryKey().defaultRandom(),
  leagueId: uuid().notNull().references(() => leagues.id),
  name: text().notNull(),
  startDate: date().notNull(),
  regularWeeks: integer().notNull(),
  createdAt: now(),
}, (t) => [uniqueIndex().on(t.leagueId, t.name)]);

export const teams = pgTable("teams", {
  id: uuid().primaryKey().defaultRandom(),
  seasonId: uuid().notNull().references(() => seasons.id),
  name: text().notNull(),
  /** Draft slot / team number used by the posted schedule */
  number: integer(),
  createdAt: now(),
}, (t) => [uniqueIndex().on(t.seasonId, t.name)]);

/* People */
/** A player belongs to one league: Men's Night and Women's Night keep separate player lists */
export const players = pgTable("players", {
  id: uuid().primaryKey().defaultRandom(),
  leagueId: uuid().notNull().references(() => leagues.id),
  fullName: text().notNull(),
  email: text(),
  phone: text(),
  /** Current USTA NTRP rating */
  ntrp: numeric({ precision: 2, scale: 1, mode: "number" }),
  createdAt: now(),
}, (t) => [index().on(t.fullName), index().on(t.leagueId, t.fullName)]);

/** Other spellings seen on cards and sheets ("J. Barnes", "Marquez") */
export const playerAliases = pgTable("player_aliases", {
  alias: text().primaryKey(),
  playerId: uuid().notNull().references(() => players.id, { onDelete: "cascade" }),
});

/** A login. id matches the Supabase Auth user id in production. */
export const appUsers = pgTable("app_users", {
  id: uuid().primaryKey().defaultRandom(),
  email: text().notNull().unique(),
  /** Unused: replaced by user_players. Left in place so a deploy or rollback can't break sign-in; drop later. */
  playerId: uuid().references(() => players.id),
  isSuperAdmin: boolean().notNull().default(false),
  createdAt: now(),
});

/** Which player a login is. Players are per league, so someone in both leagues has two rows. */
export const userPlayers = pgTable("user_players", {
  userId: uuid().notNull().references(() => appUsers.id, { onDelete: "cascade" }),
  playerId: uuid().notNull().references(() => players.id, { onDelete: "cascade" }),
  createdAt: now(),
}, (t) => [primaryKey({ columns: [t.userId, t.playerId] }), index().on(t.playerId)]);

/** admin: whole league. captain: one team in a season. member: a viewer who doesn't play (players get in through the roster). */
export const roleAssignments = pgTable("role_assignments", {
  id: uuid().primaryKey().defaultRandom(),
  userId: uuid().notNull().references(() => appUsers.id, { onDelete: "cascade" }),
  role: roleEnum().notNull(),
  leagueId: uuid().notNull().references(() => leagues.id),
  teamId: uuid().references(() => teams.id),
  createdAt: now(),
}, (t) => [unique().on(t.userId, t.role, t.leagueId, t.teamId).nullsNotDistinct()]);

export const rosterEntries = pgTable("roster_entries", {
  id: uuid().primaryKey().defaultRandom(),
  teamId: uuid().notNull().references(() => teams.id, { onDelete: "cascade" }),
  playerId: uuid().notNull().references(() => players.id),
  /** Rating used this season (USTA NTRP) */
  rating: numeric({ precision: 2, scale: 1, mode: "number" }),
  kind: rosterKindEnum().notNull().default("regular"),
  isCaptain: boolean().notNull().default(false),
  createdAt: now(),
}, (t) => [uniqueIndex().on(t.teamId, t.playerId)]);

/* Schedule and results */
export const teamMatches = pgTable("team_matches", {
  id: uuid().primaryKey().defaultRandom(),
  seasonId: uuid().notNull().references(() => seasons.id),
  week: integer().notNull(),
  round: roundEnum().notNull().default("regular"),
  matchDate: date().notNull(),
  startTime: time().notNull(),
  homeTeamId: uuid().notNull().references(() => teams.id),
  awayTeamId: uuid().notNull().references(() => teams.id),
  status: matchStatusEnum().notNull().default("scheduled"),
  photoPath: text(),
  /** Raw read-out of the scorecard photo, kept for audit */
  extraction: jsonb(),
  submittedBy: uuid().references(() => appUsers.id),
  submittedAt: timestamp({ withTimezone: true }),
  confirmedBy: uuid().references(() => appUsers.id),
  confirmedAt: timestamp({ withTimezone: true }),
  disputeNote: text(),
  createdAt: now(),
}, (t) => [index().on(t.seasonId, t.week)]);

export const availability = pgTable("availability", {
  rosterEntryId: uuid().notNull().references(() => rosterEntries.id, { onDelete: "cascade" }),
  week: integer().notNull(),
  status: availabilityEnum().notNull(),
  updatedAt: now(),
}, (t) => [primaryKey({ columns: [t.rosterEntryId, t.week] })]);

/** Captain's planned lineup for a match (before it is played) */
export const lineupSlots = pgTable("lineup_slots", {
  teamMatchId: uuid().notNull().references(() => teamMatches.id, { onDelete: "cascade" }),
  teamId: uuid().notNull().references(() => teams.id),
  lineNo: integer().notNull(),
  position: integer().notNull(), // 1 or 2
  playerId: uuid().notNull().references(() => players.id),
  publishedAt: timestamp({ withTimezone: true }),
}, (t) => [primaryKey({ columns: [t.teamMatchId, t.teamId, t.lineNo, t.position] })]);

/**
 * One doubles line. Scores are stored home-first. Set 2 may be unfinished
 * when the horn sounds; set3 is the match tiebreak to 10.
 */
export const lines = pgTable("lines", {
  id: uuid().primaryKey().defaultRandom(),
  teamMatchId: uuid().notNull().references(() => teamMatches.id, { onDelete: "cascade" }),
  lineNo: integer().notNull(),
  court: integer(),
  set1Home: integer(), set1Away: integer(),
  set2Home: integer(), set2Away: integer(),
  set2Unfinished: boolean().notNull().default(false),
  tbHome: integer(), tbAway: integer(),
  tbUnfinished: boolean().notNull().default(false),
  forfeitBy: sideEnum(),
  latePenalty: text(),
  homePoints: numeric({ precision: 4, scale: 2, mode: "number" }).notNull().default(0),
  awayPoints: numeric({ precision: 4, scale: 2, mode: "number" }).notNull().default(0),
  /** Points as written on the card, to flag disagreements */
  writtenHomePoints: numeric({ precision: 4, scale: 2, mode: "number" }),
  writtenAwayPoints: numeric({ precision: 4, scale: 2, mode: "number" }),
  note: text(),
}, (t) => [uniqueIndex().on(t.teamMatchId, t.lineNo)]);

export const linePlayers = pgTable("line_players", {
  lineId: uuid().notNull().references(() => lines.id, { onDelete: "cascade" }),
  side: sideEnum().notNull(),
  position: integer().notNull(), // 1 or 2
  playerId: uuid().notNull().references(() => players.id),
  isSub: boolean().notNull().default(false),
}, (t) => [primaryKey({ columns: [t.lineId, t.side, t.position] }), index().on(t.playerId)]);

/** Every change to a submitted or published result */
export const auditLog = pgTable("audit_log", {
  id: uuid().primaryKey().defaultRandom(),
  at: now(),
  userId: uuid().references(() => appUsers.id),
  entity: text().notNull(),
  entityId: uuid().notNull(),
  action: text().notNull(),
  detail: jsonb(),
}, (t) => [index().on(t.entity, t.entityId)]);
