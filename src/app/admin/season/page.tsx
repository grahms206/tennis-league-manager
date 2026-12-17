import { redirect } from "next/navigation";
import { asc, eq } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { requireLeagueAdmin } from "@/lib/auth";
import { getSeasonContext } from "@/lib/context";
import { AdminNav } from "@/components/admin-nav";
import { addMatch, addTeam, renameTeam, updateLeagueCourts } from "@/app/actions";
import { teamCols } from "@/lib/queries";

export const metadata = { title: "Season & teams" };

export default async function SeasonSetupPage() {
  const ctx = await getSeasonContext();
  if (!ctx) redirect("/");
  await requireLeagueAdmin(ctx.league.id);
  const teams = await db.select(teamCols()).from(s.teams).where(eq(s.teams.seasonId, ctx.season.id)).orderBy(asc(s.teams.number), asc(s.teams.name));
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div><p className="muted">League admin · {ctx.league.name}, {ctx.season.name}</p><h1>Season &amp; teams</h1></div>
        <AdminNav current="/admin/season" seasonId={ctx.season.id} />
      </div>

      <section className="card space-y-3">
        <h2>League settings</h2>
        <form action={updateLeagueCourts.bind(null, ctx.league.id)} className="flex flex-wrap items-end gap-3">
          <label className="flex flex-col gap-1"><span className="label">Court number each court plays on, Court 1 first</span>
            <input name="courts" defaultValue={ctx.league.lineCourts.join(", ")} className="input w-64" /></label>
          <button className="btn-outline">Save</button>
        </form>
      </section>

      <section className="card space-y-3">
        <h2>Teams</h2>
        <ul className="space-y-2">
          {teams.map((t) => (
            <li key={t.id}>
              <form action={renameTeam.bind(null, ctx.league.id, t.id)} className="flex items-center gap-2">
                <span className="w-8 text-sm text-soft">{t.number ?? ""}</span>
                <input name="name" defaultValue={t.name} className="input w-72" />
                <button className="text-sm text-court">Rename</button>
              </form>
            </li>
          ))}
        </ul>
        <form action={addTeam.bind(null, ctx.league.id, ctx.season.id)} className="card-panel flex flex-wrap items-end gap-2">
          <label className="flex flex-col gap-1"><span className="label">Team name</span><input name="name" className="input" required /></label>
          <label className="flex flex-col gap-1"><span className="label">Schedule number</span><input name="number" type="number" className="input w-24" /></label>
          <button className="btn">Add team</button>
        </form>
        <p className="muted">Captains are set under People &amp; roles.</p>
      </section>

      <section className="card space-y-3">
        <h2>Add a match</h2>
        <form action={addMatch.bind(null, ctx.league.id, ctx.season.id)} className="grid gap-2 sm:grid-cols-7 sm:items-end">
          <label className="flex flex-col gap-1"><span className="label">Week</span><input name="week" type="number" required className="input" /></label>
          <label className="flex flex-col gap-1"><span className="label">Date</span><input name="date" type="date" required className="input" /></label>
          <label className="flex flex-col gap-1"><span className="label">Time</span>
            <select name="time" className="input">{ctx.league.startTimes.map((t) => <option key={t} value={t}>{t.slice(0, 5)}</option>)}</select></label>
          <label className="flex flex-col gap-1"><span className="label">Home</span><select name="home" className="input">{teams.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}</select></label>
          <label className="flex flex-col gap-1"><span className="label">Away</span><select name="away" className="input">{teams.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}</select></label>
          <label className="flex flex-col gap-1"><span className="label">Round</span>
            <select name="round" className="input"><option value="regular">Regular</option><option value="quarterfinal">Quarterfinal</option><option value="semifinal">Semifinal</option><option value="final">Final</option></select></label>
          <button className="btn">Add</button>
        </form>
        <p className="muted">An automatic round-robin schedule builder (byes, three matches a night) is next on the list.</p>
      </section>
    </div>
  );
}
