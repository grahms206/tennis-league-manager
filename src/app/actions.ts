"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { and, eq, ilike, or } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { DEV_USER_COOKIE, getCurrentUser, isCaptainOf, isLeagueAdmin, requireMember } from "@/lib/auth";
import { SEASON_COOKIE } from "@/lib/context";
import { leagueIdOfTeam } from "@/lib/league-of";
import { devLoginEnabled, siteUrl, supabaseEnabled } from "@/lib/supabase/config";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { draftResultSchema, type DraftResult } from "@/lib/draft";
import {
  confirmResult, disputeResult, getMatchWithLeague, permissions, readoutToDraft, saveResult, storeReadout,
} from "@/lib/results";
import { savePhoto } from "@/lib/storage";
import { readScorecard, readerEnabled } from "@/lib/scorecard-reader";

/* ---------- Session ---------- */

export async function pickSeason(form: FormData) {
  (await cookies()).set(SEASON_COOKIE, String(form.get("season")), { path: "/", maxAge: 60 * 60 * 24 * 365 });
  revalidatePath("/", "layout");
}

export async function signOut() {
  if (supabaseEnabled) await (await createSupabaseServerClient()).auth.signOut();
  (await cookies()).delete(DEV_USER_COOKIE);
  redirect("/login");
}

export async function devSignIn(form: FormData) {
  if (!devLoginEnabled) throw new Error("Dev sign-in is off");
  (await cookies()).set(DEV_USER_COOKIE, String(form.get("email")), { path: "/", httpOnly: true, sameSite: "lax" });
  redirect("/");
}

export async function sendMagicLink(form: FormData) {
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  if (!email) redirect("/login?error=email");
  const [u] = await db.select().from(s.appUsers).where(eq(s.appUsers.email, email));
  const bootstrap = (process.env.ADMIN_EMAILS ?? "").toLowerCase().split(",").map((x) => x.trim()).includes(email);
  // Don't reveal who is a member: same message either way
  if (u || bootstrap) {
    const h = await headers();
    const origin = siteUrl(`${h.get("x-forwarded-proto") ?? "http"}://${h.get("host")}`);
    const sb = await createSupabaseServerClient();
    await sb.auth.signInWithOtp({ email, options: { emailRedirectTo: `${origin}/auth/callback` } });
  }
  redirect("/login?sent=1");
}

/* ---------- Results ---------- */

export async function uploadScorecard(matchId: string, form: FormData): Promise<{ error?: string }> {
  const u = await requireMember();
  const ctx = await getMatchWithLeague(matchId);
  if (!ctx) return { error: "Match not found" };
  if (!permissions(u, ctx.match, ctx.league.id).canEdit) return { error: "Only the home captain can upload this card" };
  const file = form.get("photo");
  if (!(file instanceof File) || file.size === 0) return { error: "Choose a photo first" };
  const type = file.type === "image/png" ? "image/png" : file.type === "image/webp" ? "image/webp" : "image/jpeg";
  const ext = type.split("/")[1].replace("jpeg", "jpg");
  const bytes = Buffer.from(await file.arrayBuffer());
  const key = `${ctx.season.id}/${matchId}-${Date.now()}.${ext}`;
  await savePhoto(key, bytes, type);
  let draft: DraftResult | null = null;
  let error: string | undefined;
  if (readerEnabled()) {
    try {
      const readout = await readScorecard(bytes, type);
      draft = await readoutToDraft(readout, ctx.match, ctx.league.lineCourts);
    } catch (e) {
      error = e instanceof Error ? e.message : "The photo couldn't be read";
    }
  } else {
    error = "Photo saved. Automatic reading is not switched on yet, so enter the scores by hand.";
  }
  await storeReadout(u, ctx.match, key, draft);
  revalidatePath(`/matches/${matchId}`);
  return { error };
}

export async function saveDraft(matchId: string, draftJson: string, submit: boolean): Promise<{ errors?: string[]; ok?: boolean }> {
  const u = await requireMember();
  const parsed = draftResultSchema.safeParse(JSON.parse(draftJson));
  if (!parsed.success) return { errors: ["Some scores aren't valid numbers"] };
  try {
    const r = await saveResult(u, matchId, parsed.data, submit);
    if (!r.ok) return { errors: r.errors };
  } catch (e) {
    return { errors: [e instanceof Error ? e.message : "Couldn't save"] };
  }
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function confirmMatch(matchId: string) {
  const u = await requireMember();
  await confirmResult(u, matchId);
  revalidatePath("/", "layout");
  redirect(`/matches/${matchId}`);
}

export async function disputeMatch(matchId: string, form: FormData) {
  const u = await requireMember();
  const note = String(form.get("note") ?? "").trim() || "No note given";
  await disputeResult(u, matchId, note);
  revalidatePath("/", "layout");
  redirect(`/matches/${matchId}`);
}

/* ---------- Captains ---------- */

async function requireCaptain(teamId: string) {
  const u = await requireMember();
  const [team] = await db.select({ t: s.teams, leagueId: s.seasons.leagueId }).from(s.teams)
    .innerJoin(s.seasons, eq(s.seasons.id, s.teams.seasonId)).where(eq(s.teams.id, teamId));
  if (!team || !(isCaptainOf(u, teamId) || isLeagueAdmin(u, team.leagueId))) throw new Error("Captains only");
  return u;
}

export async function setAvailability(rosterEntryId: string, teamId: string, week: number, status: "yes" | "no" | "maybe") {
  await requireCaptain(teamId);
  const [entry] = await db.select().from(s.rosterEntries).where(and(eq(s.rosterEntries.id, rosterEntryId), eq(s.rosterEntries.teamId, teamId)));
  if (!entry) throw new Error("Not on this team");
  await db.insert(s.availability).values({ rosterEntryId, week, status })
    .onConflictDoUpdate({ target: [s.availability.rosterEntryId, s.availability.week], set: { status, updatedAt: new Date() } });
  revalidatePath("/my-team");
}

/** A player answers for themselves: only their own roster entry, only weeks their team plays */
export async function setMyAvailability(rosterEntryId: string, week: number, status: "yes" | "no" | "maybe") {
  const u = await requireMember();
  if (!["yes", "no", "maybe"].includes(status)) throw new Error("Bad answer");
  const [entry] = await db.select().from(s.rosterEntries).where(eq(s.rosterEntries.id, rosterEntryId));
  if (!entry || !u.playerId || entry.playerId !== u.playerId) throw new Error("Not your roster spot");
  const [plays] = await db.select({ id: s.teamMatches.id }).from(s.teamMatches)
    .where(and(eq(s.teamMatches.week, week), or(eq(s.teamMatches.homeTeamId, entry.teamId), eq(s.teamMatches.awayTeamId, entry.teamId))));
  if (!plays) throw new Error("Your team doesn't play that week");
  await db.insert(s.availability).values({ rosterEntryId, week, status })
    .onConflictDoUpdate({ target: [s.availability.rosterEntryId, s.availability.week], set: { status, updatedAt: new Date() } });
  revalidatePath("/availability");
  revalidatePath("/my-team");
  revalidatePath("/");
}

/** A captain invites one of their roster players by email, as a member linked to that player */
export async function inviteRosterPlayer(teamId: string, rosterEntryId: string, form: FormData) {
  await requireCaptain(teamId);
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return;
  const [entry] = await db.select().from(s.rosterEntries).where(and(eq(s.rosterEntries.id, rosterEntryId), eq(s.rosterEntries.teamId, teamId)));
  if (!entry) throw new Error("Not on this team");
  const [t] = await db.select({ leagueId: s.seasons.leagueId }).from(s.teams)
    .innerJoin(s.seasons, eq(s.seasons.id, s.teams.seasonId)).where(eq(s.teams.id, teamId));
  let [u] = await db.select().from(s.appUsers).where(eq(s.appUsers.email, email));
  if (!u) [u] = await db.insert(s.appUsers).values({ email, playerId: entry.playerId }).returning();
  else if (!u.playerId) await db.update(s.appUsers).set({ playerId: entry.playerId }).where(eq(s.appUsers.id, u.id));
  else if (u.playerId !== entry.playerId) throw new Error("That email already belongs to another player");
  await db.insert(s.roleAssignments).values({ userId: u.id, role: "member", leagueId: t.leagueId, teamId: null }).onConflictDoNothing();
  revalidatePath("/my-team");
}

export async function saveLineup(teamId: string, matchId: string, form: FormData) {
  await requireCaptain(teamId);
  const publish = form.get("publish") === "1";
  const picks: { line: number; position: number; playerId: string }[] = [];
  for (let line = 1; line <= 6; line++) {
    for (const position of [1, 2]) {
      const playerId = String(form.get(`l${line}p${position}`) ?? "");
      if (playerId) picks.push({ line, position, playerId });
    }
  }
  // Tell the captain what happened on the page instead of failing silently
  const back = (q: string) => redirect(`/my-team?team=${teamId}&${q}#lineup`);
  if (publish && !picks.length) back("lineup=empty");
  if (new Set(picks.map((x) => x.playerId)).size !== picks.length) back("lineup=dup");
  await db.transaction(async (tx) => {
    await tx.delete(s.lineupSlots).where(and(eq(s.lineupSlots.teamMatchId, matchId), eq(s.lineupSlots.teamId, teamId)));
    const at = publish ? new Date() : null;
    for (const x of picks) {
      await tx.insert(s.lineupSlots).values({ teamMatchId: matchId, teamId, lineNo: x.line, position: x.position, playerId: x.playerId, publishedAt: at });
    }
  });
  revalidatePath("/my-team");
  revalidatePath("/");
  back(`lineup=${publish ? "published" : "saved"}${picks.length < 12 ? `&filled=${picks.length}` : ""}`);
}

export async function addRosterPlayer(teamId: string, form: FormData) {
  await requireCaptain(teamId);
  const existing = String(form.get("playerId") ?? "");
  const name = String(form.get("name") ?? "").trim();
  const rating = form.get("rating") ? Number(form.get("rating")) : null;
  const kind = form.get("kind") === "sub" ? "sub" : "regular";
  let playerId = existing;
  if (!playerId) {
    if (!name) return;
    // Reuse a player in this league with the same name (case-insensitive) rather than creating a duplicate
    const leagueId = await leagueIdOfTeam(teamId);
    const [same] = await db.select().from(s.players)
      .where(and(eq(s.players.leagueId, leagueId), ilike(s.players.fullName, name.replace(/[%_]/g, ""))));
    if (same) playerId = same.id;
    else {
      const [p] = await db.insert(s.players).values({ leagueId, fullName: name, ntrp: rating }).returning();
      playerId = p.id;
    }
  }
  await db.insert(s.rosterEntries).values({ teamId, playerId, rating, kind }).onConflictDoNothing();
  revalidatePath("/my-team");
}

export async function updateRosterEntry(teamId: string, entryId: string, form: FormData) {
  await requireCaptain(teamId);
  const rating = form.get("rating") ? Number(form.get("rating")) : null;
  const kind = form.get("kind") === "sub" ? "sub" : "regular";
  await db.update(s.rosterEntries).set({ rating, kind }).where(and(eq(s.rosterEntries.id, entryId), eq(s.rosterEntries.teamId, teamId)));
  revalidatePath("/my-team");
}

/* ---------- League admin ---------- */

async function requireAdmin(leagueId: string) {
  const u = await getCurrentUser();
  if (!isLeagueAdmin(u, leagueId)) throw new Error("League admins only");
  return u!;
}

export async function invitePerson(leagueId: string, form: FormData) {
  await requireAdmin(leagueId);
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  const role = String(form.get("role")) as "admin" | "captain" | "member";
  const teamId = String(form.get("teamId") ?? "") || null;
  if (teamId) {
    const [t] = await db.select({ leagueId: s.seasons.leagueId }).from(s.teams)
      .innerJoin(s.seasons, eq(s.seasons.id, s.teams.seasonId)).where(eq(s.teams.id, teamId));
    if (!t || t.leagueId !== leagueId) throw new Error("Team not in this league");
  }
  const playerId = String(form.get("playerId") ?? "") || null;
  if (!email || !["admin", "captain", "member"].includes(role)) return;
  if (role === "captain" && !teamId) return;
  let [u] = await db.select().from(s.appUsers).where(eq(s.appUsers.email, email));
  if (!u) [u] = await db.insert(s.appUsers).values({ email, playerId }).returning();
  else if (playerId && !u.playerId) await db.update(s.appUsers).set({ playerId }).where(eq(s.appUsers.id, u.id));
  await db.insert(s.roleAssignments).values({ userId: u.id, role, leagueId, teamId: role === "captain" ? teamId : null }).onConflictDoNothing();
  revalidatePath("/admin/people");
}

export async function removeRole(leagueId: string, roleId: string) {
  await requireAdmin(leagueId);
  await db.delete(s.roleAssignments).where(and(eq(s.roleAssignments.id, roleId), eq(s.roleAssignments.leagueId, leagueId)));
  revalidatePath("/admin/people");
}

async function requireSeasonInLeague(leagueId: string, seasonId: string) {
  const [x] = await db.select().from(s.seasons).where(and(eq(s.seasons.id, seasonId), eq(s.seasons.leagueId, leagueId)));
  if (!x) throw new Error("Season not in this league");
}

export async function addTeam(leagueId: string, seasonId: string, form: FormData) {
  await requireAdmin(leagueId);
  await requireSeasonInLeague(leagueId, seasonId);
  const name = String(form.get("name") ?? "").trim();
  if (!name) return;
  await db.insert(s.teams).values({ seasonId, name, number: form.get("number") ? Number(form.get("number")) : null }).onConflictDoNothing();
  revalidatePath("/admin/season");
}

export async function renameTeam(leagueId: string, teamId: string, form: FormData) {
  await requireAdmin(leagueId);
  const name = String(form.get("name") ?? "").trim();
  const [t] = await db.select({ leagueId: s.seasons.leagueId }).from(s.teams)
    .innerJoin(s.seasons, eq(s.seasons.id, s.teams.seasonId)).where(eq(s.teams.id, teamId));
  if (!t || t.leagueId !== leagueId) throw new Error("Team not in this league");
  if (name) await db.update(s.teams).set({ name }).where(eq(s.teams.id, teamId));
  revalidatePath("/admin/season");
}

export async function updateLeagueCourts(leagueId: string, form: FormData) {
  await requireAdmin(leagueId);
  const courts = String(form.get("courts") ?? "").split(/[,\s]+/).filter(Boolean).map(Number);
  if (courts.length < 1 || courts.some((c) => !Number.isInteger(c))) return;
  await db.update(s.leagues).set({ lineCourts: courts }).where(eq(s.leagues.id, leagueId));
  revalidatePath("/admin/season");
}

export async function addMatch(leagueId: string, seasonId: string, form: FormData) {
  await requireAdmin(leagueId);
  await requireSeasonInLeague(leagueId, seasonId);
  const homeTeamId = String(form.get("home")), awayTeamId = String(form.get("away"));
  if (!homeTeamId || !awayTeamId || homeTeamId === awayTeamId) return;
  await db.insert(s.teamMatches).values({
    seasonId, homeTeamId, awayTeamId,
    week: Number(form.get("week")), matchDate: String(form.get("date")), startTime: String(form.get("time")),
    round: (String(form.get("round") || "regular")) as "regular" | "quarterfinal" | "semifinal" | "final",
  });
  revalidatePath("/admin/season");
  revalidatePath("/schedule");
}
