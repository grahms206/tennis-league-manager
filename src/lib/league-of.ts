import { eq } from "drizzle-orm";
import { db, schema as s } from "@/db";

/** Each league keeps its own players; these find which league a season or team belongs to */
export async function leagueIdOfSeason(seasonId: string): Promise<string> {
  const [row] = await db.select({ id: s.seasons.leagueId }).from(s.seasons).where(eq(s.seasons.id, seasonId));
  return row.id;
}

export async function leagueIdOfTeam(teamId: string): Promise<string> {
  const [row] = await db.select({ id: s.seasons.leagueId }).from(s.teams)
    .innerJoin(s.seasons, eq(s.seasons.id, s.teams.seasonId)).where(eq(s.teams.id, teamId));
  return row.id;
}
