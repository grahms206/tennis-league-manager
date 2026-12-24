import "server-only";
import { and, eq } from "drizzle-orm";
import { db, schema as s } from "@/db";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
export type LinkResult = "linked" | "bad-email" | "email-taken" | "has-login";

/**
 * Give a player a sign-in: this email now belongs to this player. Sends nothing.
 * One email can be a player in each league, but only one player per league, and a
 * player who already has a sign-in keeps it until it's reset.
 */
export async function linkLogin(tx: Tx, rawEmail: string, playerId: string): Promise<LinkResult> {
  const email = rawEmail.trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return "bad-email";
  const [player] = await tx.select().from(s.players).where(eq(s.players.id, playerId));
  if (!player) throw new Error("Player not found");
  let [u] = await tx.select().from(s.appUsers).where(eq(s.appUsers.email, email));
  const owners = await tx.select().from(s.userPlayers).where(eq(s.userPlayers.playerId, playerId));
  if (owners.length) return u && owners.some((o) => o.userId === u.id) ? "linked" : "has-login";
  if (u) {
    const [other] = await tx.select({ id: s.players.id }).from(s.userPlayers)
      .innerJoin(s.players, eq(s.players.id, s.userPlayers.playerId))
      .where(and(eq(s.userPlayers.userId, u.id), eq(s.players.leagueId, player.leagueId)));
    if (other) return "email-taken";
  } else {
    [u] = await tx.insert(s.appUsers).values({ email }).returning();
  }
  await tx.insert(s.userPlayers).values({ userId: u.id, playerId });
  return "linked";
}
