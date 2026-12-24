import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { connection } from "next/server";
import { notFound, redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { accessibleLeagueIds } from "./access";
import { parseAdminEmails } from "./email-policy";
import { supabaseEnabled, devLoginEnabled } from "./supabase/config";
import { createSupabaseServerClient } from "./supabase/server";

export const DEV_USER_COOKIE = "dev_user";

export type Role = { role: "admin" | "captain" | "member"; leagueId: string; teamId: string | null };
export type CurrentUser = {
  id: string;
  email: string;
  isSuperAdmin: boolean;
  /** Roles in leagues they can open; a role in a league they've left is dropped */
  roles: Role[];
  /** The player they are in each league */
  players: { playerId: string; leagueId: string }[];
  /** Leagues they can open (rules in access.ts) */
  leagueIds: string[];
};

async function loadUser(email: string, authId?: string): Promise<CurrentUser | null> {
  const lower = email.toLowerCase();
  let [u] = await db.select().from(s.appUsers).where(eq(s.appUsers.email, lower));
  const shouldBeAdmin = parseAdminEmails(process.env.ADMIN_EMAILS).includes(lower);
  if (!u) {
    // Only invited people (or bootstrap admins) get in
    if (!shouldBeAdmin) return null;
    [u] = await db.insert(s.appUsers).values({ id: authId, email: lower, isSuperAdmin: true }).returning();
  } else if (shouldBeAdmin && !u.isSuperAdmin) {
    [u] = await db.update(s.appUsers).set({ isSuperAdmin: true }).where(eq(s.appUsers.id, u.id)).returning();
  }
  const [roles, players, rosterSeasons, seasons, leagues] = await Promise.all([
    db.select({ role: s.roleAssignments.role, leagueId: s.roleAssignments.leagueId, teamId: s.roleAssignments.teamId, seasonId: s.teams.seasonId })
      .from(s.roleAssignments).leftJoin(s.teams, eq(s.teams.id, s.roleAssignments.teamId))
      .where(eq(s.roleAssignments.userId, u.id)),
    db.select({ playerId: s.players.id, leagueId: s.players.leagueId })
      .from(s.userPlayers).innerJoin(s.players, eq(s.players.id, s.userPlayers.playerId))
      .where(eq(s.userPlayers.userId, u.id)),
    db.select({ id: s.teams.seasonId })
      .from(s.userPlayers).innerJoin(s.rosterEntries, eq(s.rosterEntries.playerId, s.userPlayers.playerId))
      .innerJoin(s.teams, eq(s.teams.id, s.rosterEntries.teamId))
      .where(eq(s.userPlayers.userId, u.id)),
    db.select({ id: s.seasons.id, leagueId: s.seasons.leagueId, startDate: s.seasons.startDate }).from(s.seasons),
    db.select({ id: s.leagues.id }).from(s.leagues),
  ]);
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "America/Los_Angeles" });
  const leagueIds = accessibleLeagueIds(
    { isSuperAdmin: u.isSuperAdmin, roles, playerLeagueIds: players.map((p) => p.leagueId), rosterSeasonIds: rosterSeasons.map((r) => r.id) },
    leagues.map((l) => l.id), seasons, today,
  );
  return {
    id: u.id, email: u.email, isSuperAdmin: u.isSuperAdmin, leagueIds,
    roles: roles.filter((r) => leagueIds.includes(r.leagueId)).map(({ role, leagueId, teamId }) => ({ role, leagueId, teamId })),
    players: players.filter((p) => leagueIds.includes(p.leagueId)),
  };
}

/** The signed-in user, or null. Cached per request. */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  await connection(); // every page depends on who is signed in: never prerender
  if (supabaseEnabled) {
    const supabase = await createSupabaseServerClient();
    const { data } = await supabase.auth.getUser();
    if (!data.user?.email) return null;
    return loadUser(data.user.email, data.user.id);
  }
  if (devLoginEnabled) {
    const email = (await cookies()).get(DEV_USER_COOKIE)?.value;
    return email ? loadUser(email) : null;
  }
  return null;
});

/** Anyone signed in who can open at least one league. Pages about one league also need requireLeague. */
export async function requireMember(): Promise<CurrentUser> {
  const u = await getCurrentUser();
  if (!u) redirect("/login");
  if (!canUseSite(u)) redirect("/login?error=no-access");
  return u;
}

export function canUseSite(u: CurrentUser | null): u is CurrentUser {
  return !!u && (u.isSuperAdmin || u.leagueIds.length > 0);
}

export function canSeeLeague(u: CurrentUser | null, leagueId: string): boolean {
  return !!u && u.leagueIds.includes(leagueId);
}

/** For pages opened by id: a league you're not in looks the same as a page that doesn't exist */
export function requireLeague(u: CurrentUser, leagueId: string) {
  if (!canSeeLeague(u, leagueId)) notFound();
}

/** The player this person is in one league, if any */
export function playerIdIn(u: CurrentUser | null, leagueId: string): string | null {
  return u?.players.find((p) => p.leagueId === leagueId)?.playerId ?? null;
}

export function isLeagueAdmin(u: CurrentUser | null, leagueId: string): boolean {
  if (!u) return false;
  return u.isSuperAdmin || u.roles.some((r) => r.role === "admin" && r.leagueId === leagueId);
}

export function captainTeamIds(u: CurrentUser | null): string[] {
  if (!u) return [];
  return u.roles.filter((r) => r.role === "captain" && r.teamId).map((r) => r.teamId!);
}

export function isCaptainOf(u: CurrentUser | null, teamId: string): boolean {
  return captainTeamIds(u).includes(teamId);
}

export async function requireLeagueAdmin(leagueId: string): Promise<CurrentUser> {
  const u = await requireMember();
  if (!isLeagueAdmin(u, leagueId)) redirect("/");
  return u;
}
