import Link from "next/link";
import { redirect } from "next/navigation";
import { and, asc, eq, gte, inArray } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { requireMember, captainTeamIds, isLeagueAdmin } from "@/lib/auth";
import { getSeasonContext } from "@/lib/context";
import { getSchedule } from "@/lib/queries";
import { featuredWeek } from "@/lib/weeks";
import { fmtDate, fmtTime } from "@/lib/format";
import { StatusChip } from "@/components/bits";
import { AvailabilityCell } from "@/components/availability-cell";
import { addRosterPlayer, saveLineup, updateRosterEntry } from "@/app/actions";

export const metadata = { title: "My team" };

export default async function MyTeamPage({ searchParams }: { searchParams: Promise<{ team?: string }> }) {
  const user = await requireMember();
  const ctx = await getSeasonContext();
  if (!ctx) redirect("/");
  const seasonTeams = await db.select().from(s.teams).where(eq(s.teams.seasonId, ctx.season.id)).orderBy(asc(s.teams.name));
  const mine = isLeagueAdmin(user, ctx.league.id) ? seasonTeams : seasonTeams.filter((t) => captainTeamIds(user).includes(t.id));
  if (!mine.length) return <p className="card-panel muted">You aren&apos;t a captain of a team in {ctx.season.name}.</p>;
  const { team: teamParam } = await searchParams;
  const team = mine.find((t) => t.id === teamParam) ?? mine.find((t) => captainTeamIds(user).includes(t.id)) ?? mine[0];

  const roster = await db
    .select({ entry: s.rosterEntries, player: s.players })
    .from(s.rosterEntries).innerJoin(s.players, eq(s.players.id, s.rosterEntries.playerId))
    .where(eq(s.rosterEntries.teamId, team.id))
    .orderBy(asc(s.rosterEntries.kind), asc(s.players.fullName));
  const all = await getSchedule(ctx.season.id);
  const ours = all.filter((m) => m.homeTeamId === team.id || m.awayTeamId === team.id);
  const { current } = featuredWeek(all);
  const upcomingWeeks = [...new Set(all.map((m) => m.week))].filter((w) => current == null || w >= current).slice(0, 6);
  const next = ours.find((m) => current != null && m.week >= current && m.status === "scheduled");
  const avail = roster.length
    ? await db.select().from(s.availability).where(and(inArray(s.availability.rosterEntryId, roster.map((r) => r.entry.id)), gte(s.availability.week, upcomingWeeks[0] ?? 0)))
    : [];
  const availOf = (entryId: string, week: number) => avail.find((a) => a.rosterEntryId === entryId && a.week === week)?.status ?? "";
  const slots = next ? await db.select().from(s.lineupSlots).where(and(eq(s.lineupSlots.teamMatchId, next.id), eq(s.lineupSlots.teamId, team.id))) : [];
  const slot = (line: number, pos: number) => slots.find((x) => x.lineNo === line && x.position === pos)?.playerId ?? "";
  const published = slots.some((x) => x.publishedAt);
  const pending = ours.filter((m) => ["draft", "submitted", "disputed"].includes(m.status));
  const word = ctx.league.lineWord === "set" ? "Set" : "Line";

  const sortedForLineup = next
    ? [...roster].sort((a, b) => {
        const rank = (v: string) => (v === "yes" ? 0 : v === "maybe" ? 1 : v === "" ? 2 : 3);
        return rank(availOf(a.entry.id, next.week)) - rank(availOf(b.entry.id, next.week)) || (b.entry.rating ?? 0) - (a.entry.rating ?? 0);
      })
    : roster;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div><p className="muted">My team · {ctx.season.name}</p><h1>{team.name}</h1></div>
        {mine.length > 1 && (
          <form className="flex gap-2">
            <select name="team" defaultValue={team.id} className="input">{mine.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select>
            <button className="btn-outline">Switch</button>
          </form>
        )}
      </div>

      {pending.length > 0 && (
        <section className="rounded-xl border border-ball bg-ball-light p-4">
          <h3>Results in progress</h3>
          <ul className="mt-1 space-y-1 text-sm">
            {pending.map((m) => (
              <li key={m.id}>Week {m.week} · {m.homeName} v {m.awayName} · <StatusChip status={m.status} /> <Link href={`/matches/${m.id}`}>Open</Link></li>
            ))}
          </ul>
        </section>
      )}

      {next ? (
        <section className="card space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2>Lineup · Week {next.week} · {next.homeTeamId === team.id ? `v ${next.awayName}` : `@ ${next.homeName}`}, {fmtDate(next.matchDate)} {fmtTime(next.startTime)}</h2>
            <div className="flex items-center gap-2">
              {published ? <span className="chip-green">Published to team</span> : <span className="chip">Not published</span>}
              {next.homeTeamId === team.id && <Link className="btn-ball" href={`/matches/${next.id}/result`}>Enter result</Link>}
            </div>
          </div>
          <form action={saveLineup.bind(null, team.id, next.id)} className="space-y-2">
            {[1, 2, 3, 4, 5, 6].map((line) => (
              <div key={line} className="flex flex-wrap items-center gap-2">
                <span className="w-28 text-sm font-semibold">{word} {line} · court {ctx.league.lineCourts[line - 1]}</span>
                {[1, 2].map((pos) => (
                  <select key={pos} name={`l${line}p${pos}`} defaultValue={slot(line, pos)} className="input min-w-52">
                    <option value="">–</option>
                    {sortedForLineup.map(({ entry, player }) => {
                      const a = availOf(entry.id, next.week);
                      return <option key={player.id} value={player.id}>{player.fullName}{entry.rating ? ` ${entry.rating.toFixed(1)}` : ""}{a === "yes" ? " · in" : a === "maybe" ? " · maybe" : a === "no" ? " · out" : ""}{entry.kind === "sub" ? " · sub" : ""}</option>;
                    })}
                  </select>
                ))}
              </div>
            ))}
            <div className="flex gap-2 pt-1">
              <button className="btn-outline" name="publish" value="0">Save</button>
              <button className="btn" name="publish" value="1">Publish lineup to team</button>
            </div>
            <p className="muted">Players marked in for the week are listed first. Published lineups show on each player&apos;s This week page.</p>
          </form>
        </section>
      ) : <p className="card-panel muted">No upcoming match for {team.name}.</p>}

      <section className="card overflow-x-auto">
        <h2>Availability</h2>
        <table className="tbl mt-2">
          <thead>
            <tr><th>Player</th>{upcomingWeeks.map((w) => {
              const m = ours.find((x) => x.week === w);
              return <th key={w} className="text-center">Wk {w}<div className="text-xs font-normal">{m ? fmtDate(m.matchDate, { month: "numeric", day: "numeric" }) : "bye"}</div></th>;
            })}</tr>
          </thead>
          <tbody>
            {roster.map(({ entry, player }) => (
              <tr key={entry.id}>
                <td>{player.fullName}{entry.kind === "sub" && <span className="text-xs text-soft"> (sub)</span>}</td>
                {upcomingWeeks.map((w) => (
                  <td key={w} className="text-center">
                    {ours.some((x) => x.week === w) ? <AvailabilityCell entryId={entry.id} teamId={team.id} week={w} value={availOf(entry.id, w)} /> : <span className="text-xs text-soft">bye</span>}
                  </td>
                ))}
              </tr>
            ))}
            <tr>
              <td className="font-semibold">In</td>
              {upcomingWeeks.map((w) => <td key={w} className="text-center font-semibold tabular-nums">{roster.filter((r) => availOf(r.entry.id, w) === "yes").length}</td>)}
            </tr>
          </tbody>
        </table>
      </section>

      <section className="card space-y-3">
        <h2>Roster</h2>
        <div className="overflow-x-auto">
          <table className="tbl">
            <thead><tr><th>Player</th><th>NTRP this season</th><th>Type</th><th></th></tr></thead>
            <tbody>
              {roster.map(({ entry, player }) => (
                <tr key={entry.id}>
                  <td><Link href={`/players/${player.id}`}>{player.fullName}</Link>{entry.isCaptain && <span className="chip-green ml-1">captain</span>}</td>
                  <td colSpan={3}>
                    <form action={updateRosterEntry.bind(null, team.id, entry.id)} className="flex items-center gap-2">
                      <input name="rating" type="number" step="0.5" min="1" max="7" defaultValue={entry.rating ?? ""} className="input w-20" />
                      <select name="kind" defaultValue={entry.kind} className="input"><option value="regular">Regular</option><option value="sub">Sub</option></select>
                      <button className="text-sm text-court">Save</button>
                    </form>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <form action={addRosterPlayer.bind(null, team.id)} className="card-panel flex flex-wrap items-end gap-2">
          <label className="flex flex-col gap-1"><span className="label">New player&apos;s name</span><input name="name" className="input" placeholder="First Last" required /></label>
          <label className="flex flex-col gap-1"><span className="label">NTRP</span><input name="rating" type="number" step="0.5" min="1" max="7" className="input w-20" /></label>
          <label className="flex flex-col gap-1"><span className="label">Type</span><select name="kind" className="input"><option value="regular">Regular</option><option value="sub">Sub</option></select></label>
          <button className="btn">Add to roster</button>
        </form>
      </section>
    </div>
  );
}
