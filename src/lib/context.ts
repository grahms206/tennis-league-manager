import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { desc, eq } from "drizzle-orm";
import { db, schema as s } from "@/db";

export const SEASON_COOKIE = "season";

export type SeasonContext = {
  season: typeof s.seasons.$inferSelect;
  league: typeof s.leagues.$inferSelect;
  all: { id: string; name: string; leagueName: string }[];
};

/** The league + season the member picked, defaulting to the newest season */
export const getSeasonContext = cache(async (): Promise<SeasonContext | null> => {
  const all = await db
    .select({ id: s.seasons.id, name: s.seasons.name, leagueName: s.leagues.name, startDate: s.seasons.startDate })
    .from(s.seasons)
    .innerJoin(s.leagues, eq(s.leagues.id, s.seasons.leagueId))
    .orderBy(desc(s.seasons.startDate));
  if (!all.length) return null;
  const picked = (await cookies()).get(SEASON_COOKIE)?.value;
  const id = all.find((x) => x.id === picked)?.id ?? all[0].id;
  const [season] = await db.select().from(s.seasons).where(eq(s.seasons.id, id));
  const [league] = await db.select().from(s.leagues).where(eq(s.leagues.id, season.leagueId));
  return { season, league, all: all.map(({ id, name, leagueName }) => ({ id, name, leagueName })) };
});
