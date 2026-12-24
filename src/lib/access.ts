/**
 * Who can open a league (Grahm, 2026-12-24): only people playing in it, subs
 * included, plus its captains and admins. Being on a team's roster is what lets
 * a player in, so taking them off the roster ends their access.
 *
 * A roster spot counts for the league's current season (the latest one that has
 * started) and any season still to come. So when a season ends, its players keep
 * access until the league's next season starts.
 */
export type AccessSeason = { id: string; leagueId: string; startDate: string };
export type AccessRole = { role: "admin" | "captain" | "member"; leagueId: string; teamId: string | null; seasonId: string | null };
export type AccessInput = {
  isSuperAdmin: boolean;
  roles: AccessRole[];
  /** Leagues where this login is linked to a player */
  playerLeagueIds: string[];
  /** Seasons in which one of their players is on a roster, as a regular or a sub */
  rosterSeasonIds: string[];
};

/** Season ids that count today: each league's latest started season, and any not started yet */
export function openSeasonIds(seasons: AccessSeason[], today: string): Set<string> {
  const latest = new Map<string, string>();
  for (const s of seasons) {
    if (s.startDate <= today && s.startDate > (latest.get(s.leagueId) ?? "")) latest.set(s.leagueId, s.startDate);
  }
  return new Set(seasons.filter((s) => s.startDate >= (latest.get(s.leagueId) ?? "")).map((s) => s.id));
}

export function accessibleLeagueIds(u: AccessInput, leagueIds: string[], seasons: AccessSeason[], today: string): string[] {
  if (u.isSuperAdmin) return leagueIds;
  const open = openSeasonIds(seasons, today);
  const ok = new Set<string>();
  for (const s of seasons) if (open.has(s.id) && u.rosterSeasonIds.includes(s.id)) ok.add(s.leagueId);
  for (const r of u.roles) {
    if (r.role === "admin") ok.add(r.leagueId);
    if (r.role === "captain" && r.seasonId && open.has(r.seasonId)) ok.add(r.leagueId);
    // "member" is for viewers who don't play. For players the roster decides, so an old
    // member role can't keep someone in after they're taken off the roster.
    if (r.role === "member" && !u.playerLeagueIds.includes(r.leagueId)) ok.add(r.leagueId);
  }
  return leagueIds.filter((id) => ok.has(id));
}
