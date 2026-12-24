import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { desc, eq, inArray } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { getCurrentUser } from "./auth";

export const SEASON_COOKIE = "season";

export type SeasonContext = {
  season: typeof s.seasons.$inferSelect;
  league: typeof s.leagues.$inferSelect;
  all: { id: string; name: string; leagueName: string }[];
};

/** The league + season the member picked, among the leagues they can open; otherwise the newest season they play in, else the newest season */
export const getSeasonContext = cache(async (): Promise<SeasonContext | null> => {
  const user = await getCurrentUser();
  if (!user?.leagueIds.length) return null;
  const all = await db
    .select({ id: s.seasons.id, name: s.seasons.name, leagueName: s.leagues.name, startDate: s.seasons.startDate })
    .from(s.seasons)
    .innerJoin(s.leagues, eq(s.leagues.id, s.seasons.leagueId))
    .where(inArray(s.leagues.id, user.leagueIds)) // only leagues this person can open
    .orderBy(desc(s.seasons.startDate));
  if (!all.length) return null;
  const picked = (await cookies()).get(SEASON_COOKIE)?.value;
  let id = all.find((x) => x.id === picked)?.id;
  if (!id) {
    if (user.players.length) {
      const mine = await db.select({ id: s.teams.seasonId }).from(s.rosterEntries)
        .innerJoin(s.teams, eq(s.teams.id, s.rosterEntries.teamId))
        .where(inArray(s.rosterEntries.playerId, user.players.map((p) => p.playerId)));
      id = all.find((x) => mine.some((m) => m.id === x.id))?.id;
    }
  }
  id ??= all[0].id;
  const [season] = await db.select().from(s.seasons).where(eq(s.seasons.id, id));
  const [league] = await db.select().from(s.leagues).where(eq(s.leagues.id, season.leagueId));
  return { season, league, all: all.map(({ id, name, leagueName }) => ({ id, name, leagueName })) };
});
