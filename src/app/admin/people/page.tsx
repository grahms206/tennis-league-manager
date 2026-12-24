import { redirect } from "next/navigation";
import { and, asc, eq } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { requireLeagueAdmin } from "@/lib/auth";
import { getSeasonContext } from "@/lib/context";
import { AdminNav } from "@/components/admin-nav";
import { invitePerson, removeRole, unlinkLogin } from "@/app/actions";
import { teamCols, teamLabel } from "@/lib/queries";

export const metadata = { title: "People & roles" };

const NOTES: Record<string, string> = {
  added: "Added. Nothing was emailed, so let them know yourself.",
  linked: "Linked to that player. They can open the league while they're on a team's roster. Nothing was emailed.",
  "has-login": "Not added: that player already has a sign-in with a different email. Remove it below first.",
  "email-taken": "Not added: that email already belongs to another player in this league.",
  "bad-email": "Not added: that email doesn't look right.",
};

export default async function PeoplePage({ searchParams }: { searchParams: Promise<{ note?: string }> }) {
  const ctx = await getSeasonContext();
  if (!ctx) redirect("/");
  await requireLeagueAdmin(ctx.league.id);
  const note = NOTES[(await searchParams).note ?? ""];
  // Each login's player in this league, if any
  const linked = db.select({ userId: s.userPlayers.userId, playerId: s.userPlayers.playerId }).from(s.userPlayers)
    .innerJoin(s.players, and(eq(s.players.id, s.userPlayers.playerId), eq(s.players.leagueId, ctx.league.id))).as("linked");
  const roles = await db
    .select({ id: s.roleAssignments.id, role: s.roleAssignments.role, email: s.appUsers.email, team: teamLabel(s.teams.id), player: s.players.fullName })
    .from(s.roleAssignments)
    .innerJoin(s.appUsers, eq(s.appUsers.id, s.roleAssignments.userId))
    .leftJoin(s.teams, eq(s.teams.id, s.roleAssignments.teamId))
    .leftJoin(linked, eq(linked.userId, s.appUsers.id))
    .leftJoin(s.players, eq(s.players.id, linked.playerId))
    .where(eq(s.roleAssignments.leagueId, ctx.league.id))
    .orderBy(asc(s.roleAssignments.role), asc(s.appUsers.email));
  // Players who can sign in, with their roster spots this season
  const logins = await db
    .select({ userId: s.userPlayers.userId, playerId: s.players.id, email: s.appUsers.email, player: s.players.fullName })
    .from(s.userPlayers).innerJoin(s.appUsers, eq(s.appUsers.id, s.userPlayers.userId))
    .innerJoin(s.players, eq(s.players.id, s.userPlayers.playerId))
    .where(eq(s.players.leagueId, ctx.league.id)).orderBy(asc(s.players.fullName));
  const spots = await db.select({ playerId: s.rosterEntries.playerId, kind: s.rosterEntries.kind, team: teamLabel(s.teams.id) })
    .from(s.rosterEntries).innerJoin(s.teams, eq(s.teams.id, s.rosterEntries.teamId)).where(eq(s.teams.seasonId, ctx.season.id));
  const teams = await db.select(teamCols()).from(s.teams).where(eq(s.teams.seasonId, ctx.season.id)).orderBy(asc(s.teams.name));
  const players = await db.select({ id: s.players.id, name: s.players.fullName }).from(s.players)
    .where(eq(s.players.leagueId, ctx.league.id)).orderBy(asc(s.players.fullName));
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div><p className="muted">League admin · {ctx.league.name}</p><h1>People &amp; roles</h1></div>
        <AdminNav current="/admin/people" seasonId={ctx.season.id} />
      </div>
      {note && <p role="status" className="card-panel">{note}</p>}
      <form action={invitePerson.bind(null, ctx.league.id)} className="card grid gap-3 sm:grid-cols-5 sm:items-end">
        <label className="flex flex-col gap-1 sm:col-span-2"><span className="label">Email</span><input name="email" type="email" required className="input" /></label>
        <label className="flex flex-col gap-1"><span className="label">Role</span>
          <select name="role" className="input"><option value="member">Player or viewer</option><option value="captain">Captain</option><option value="admin">League admin</option></select>
        </label>
        <label className="flex flex-col gap-1"><span className="label">Team (captains)</span>
          <select name="teamId" className="input"><option value="">–</option>{teams.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}</select>
        </label>
        <label className="flex flex-col gap-1"><span className="label">Is this player</span>
          <select name="playerId" className="input"><option value="">–</option>{players.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
        </label>
        <button className="btn sm:col-span-5 sm:w-fit">Add</button>
        <p className="muted sm:col-span-5">For a player, pick their name: they can open the league while they&apos;re on a roster. Without a name, a &ldquo;viewer&rdquo; can look but doesn&apos;t play. Nothing is emailed when you add someone.</p>
      </form>
      <div className="card overflow-x-auto">
        <h2>Roles</h2>
        <table className="tbl">
          <thead><tr><th>Email</th><th>Player</th><th>Role</th><th>Team</th><th></th></tr></thead>
          <tbody>
            {roles.map((r) => (
              <tr key={r.id}>
                <td>{r.email}</td><td>{r.player ?? "–"}</td><td>{r.role === "member" ? "viewer" : r.role}</td><td>{r.team ?? "–"}</td>
                <td><form action={removeRole.bind(null, ctx.league.id, r.id)}><button className="text-sm text-soft hover:text-ink">Remove</button></form></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="card overflow-x-auto">
        <h2>Player sign-ins</h2>
        <table className="tbl">
          <thead><tr><th>Email</th><th>Player</th><th>{ctx.season.name} roster</th><th></th></tr></thead>
          <tbody>
            {logins.map((l) => {
              const on = spots.filter((x) => x.playerId === l.playerId);
              return (
                <tr key={l.userId + l.playerId}>
                  <td>{l.email}</td><td>{l.player}</td>
                  <td>{on.length ? on.map((x) => `${x.team}${x.kind === "sub" ? ", sub" : ""}`).join("; ") : <span className="text-soft">Not on a roster this season</span>}</td>
                  <td><form action={unlinkLogin.bind(null, ctx.league.id, l.userId, l.playerId)}><button className="text-sm text-soft hover:text-ink">Remove sign-in</button></form></td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {!logins.length && <p className="muted">Nobody yet. Captains add emails on My team.</p>}
      </div>
    </div>
  );
}
