import { redirect } from "next/navigation";
import { asc, eq } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { requireLeagueAdmin } from "@/lib/auth";
import { getSeasonContext } from "@/lib/context";
import { AdminNav } from "@/components/admin-nav";
import { invitePerson, removeRole } from "@/app/actions";
import { teamCols, teamLabel } from "@/lib/queries";

export const metadata = { title: "People & roles" };

export default async function PeoplePage() {
  const ctx = await getSeasonContext();
  if (!ctx) redirect("/");
  await requireLeagueAdmin(ctx.league.id);
  const roles = await db
    .select({ id: s.roleAssignments.id, role: s.roleAssignments.role, email: s.appUsers.email, team: teamLabel(s.teams.id), player: s.players.fullName })
    .from(s.roleAssignments)
    .innerJoin(s.appUsers, eq(s.appUsers.id, s.roleAssignments.userId))
    .leftJoin(s.teams, eq(s.teams.id, s.roleAssignments.teamId))
    .leftJoin(s.players, eq(s.players.id, s.appUsers.playerId))
    .where(eq(s.roleAssignments.leagueId, ctx.league.id))
    .orderBy(asc(s.roleAssignments.role), asc(s.appUsers.email));
  const teams = await db.select(teamCols()).from(s.teams).where(eq(s.teams.seasonId, ctx.season.id)).orderBy(asc(s.teams.name));
  const players = await db.select({ id: s.players.id, name: s.players.fullName }).from(s.players)
    .where(eq(s.players.leagueId, ctx.league.id)).orderBy(asc(s.players.fullName));
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div><p className="muted">League admin · {ctx.league.name}</p><h1>People &amp; roles</h1></div>
        <AdminNav current="/admin/people" seasonId={ctx.season.id} />
      </div>
      <form action={invitePerson.bind(null, ctx.league.id)} className="card grid gap-3 sm:grid-cols-5 sm:items-end">
        <label className="flex flex-col gap-1 sm:col-span-2"><span className="label">Email</span><input name="email" type="email" required className="input" /></label>
        <label className="flex flex-col gap-1"><span className="label">Role</span>
          <select name="role" className="input"><option value="member">Member (view)</option><option value="captain">Captain</option><option value="admin">League admin</option></select>
        </label>
        <label className="flex flex-col gap-1"><span className="label">Team (captains)</span>
          <select name="teamId" className="input"><option value="">–</option>{teams.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}</select>
        </label>
        <label className="flex flex-col gap-1"><span className="label">Is this player</span>
          <select name="playerId" className="input"><option value="">–</option>{players.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
        </label>
        <button className="btn sm:col-span-5 sm:w-fit">Add</button>
        <p className="muted sm:col-span-5">They sign in with a link sent to this email. Linking the person to a player lets the app show them their own matches.</p>
      </form>
      <div className="card overflow-x-auto">
        <table className="tbl">
          <thead><tr><th>Email</th><th>Player</th><th>Role</th><th>Team</th><th></th></tr></thead>
          <tbody>
            {roles.map((r) => (
              <tr key={r.id}>
                <td>{r.email}</td><td>{r.player ?? "–"}</td><td>{r.role}</td><td>{r.team ?? "–"}</td>
                <td><form action={removeRole.bind(null, ctx.league.id, r.id)}><button className="text-sm text-soft hover:text-ink">Remove</button></form></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
