import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { supabaseEnabled, devLoginEnabled } from "./supabase/config";
import { createSupabaseServerClient } from "./supabase/server";

export const DEV_USER_COOKIE = "dev_user";

export type Role = { role: "admin" | "captain" | "member"; leagueId: string; teamId: string | null };
export type CurrentUser = {
  id: string;
  email: string;
  playerId: string | null;
  isSuperAdmin: boolean;
  roles: Role[];
};

function adminEmails(): string[] {
  return (process.env.ADMIN_EMAILS ?? "").split(",").map((e) => e.trim().toLowerCase()).filter(Boolean);
}

async function loadUser(email: string, authId?: string): Promise<CurrentUser | null> {
  const lower = email.toLowerCase();
  let [u] = await db.select().from(s.appUsers).where(eq(s.appUsers.email, lower));
  const shouldBeAdmin = adminEmails().includes(lower);
  if (!u) {
    // Only invited people (or bootstrap admins) get in
    if (!shouldBeAdmin) return null;
    [u] = await db.insert(s.appUsers).values({ id: authId, email: lower, isSuperAdmin: true }).returning();
  } else if (shouldBeAdmin && !u.isSuperAdmin) {
    [u] = await db.update(s.appUsers).set({ isSuperAdmin: true }).where(eq(s.appUsers.id, u.id)).returning();
  }
  const roles = await db
    .select({ role: s.roleAssignments.role, leagueId: s.roleAssignments.leagueId, teamId: s.roleAssignments.teamId })
    .from(s.roleAssignments)
    .where(eq(s.roleAssignments.userId, u.id));
  return { id: u.id, email: u.email, playerId: u.playerId, isSuperAdmin: u.isSuperAdmin, roles };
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

/** Any signed-in club member: people who have a role somewhere, or a super admin */
export async function requireMember(): Promise<CurrentUser> {
  const u = await getCurrentUser();
  if (!u) redirect("/login");
  if (!u.isSuperAdmin && u.roles.length === 0) redirect("/login?error=no-access");
  return u;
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

export async function hasLeagueRole(userId: string, leagueId: string) {
  const rows = await db.select().from(s.roleAssignments)
    .where(and(eq(s.roleAssignments.userId, userId), eq(s.roleAssignments.leagueId, leagueId)));
  return rows.length > 0;
}
