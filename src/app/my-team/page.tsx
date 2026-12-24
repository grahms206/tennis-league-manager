import Link from "next/link";
import { redirect } from "next/navigation";
import { and, asc, eq, gte, inArray } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { requireMember, captainTeamIds, isLeagueAdmin } from "@/lib/auth";
import { getSeasonContext } from "@/lib/context";
import { getSchedule, teamCols } from "@/lib/queries";
import { featuredWeek } from "@/lib/weeks";
import { fmtDate, fmtTime } from "@/lib/format";
import { StatusChip } from "@/components/bits";
import { TeamAvailabilityGrid } from "@/components/team-availability-grid";
import { addRosterPlayer, removeRosterPlayer, resetPlayerLogin, saveLineup, setPlayerEmail, updateRosterEntry } from "@/app/actions";
import { LINEUP_EMAIL_SENDING_ENABLED, getLineup, lineupEmail, lineupRecipients, type EmailScope } from "@/lib/lineup";
import { SIGN_IN_EMAILS_FOR_EVERYONE } from "@/lib/email-policy";
import { availabilityLabel, gridMatches, type AvailabilityStatus } from "@/lib/availability";

export const metadata = { title: "My team" };

/** What to tell the captain after a roster change; true = it worked */
const ROSTER_NOTES: Record<string, [boolean, string]> = {
  added: [true, "Added to the roster. Add their email below when you have it so they can sign in."],
  "added-linked": [true, "Added to the roster, and their email is set up. Nothing was emailed, so let them know yourself."],
  "added-has-login": [true, "Added to the roster. This player already has a sign-in with a different email, so that one still applies."],
  "added-email-taken": [false, "Added to the roster, but that email already belongs to another player in this league. Check it and enter it again below."],
  "added-bad-email": [false, "Added to the roster, but that email doesn't look right. Enter it again below."],
  linked: [true, "Their email is set up. Nothing was emailed, so let them know yourself."],
  "has-login": [false, "This player already has a sign-in. Reset it first to use a different email."],
  "email-taken": [false, "That email already belongs to another player in this league."],
  "bad-email": [false, "That email doesn't look right. Check it and try again."],
  reset: [true, "Sign-in reset. Enter the player's new email."],
  removed: [true, "Removed from the roster. Their past results stay in the stats."],
  captain: [false, "Only a league admin can remove a captain."],
};

export default async function MyTeamPage({ searchParams }: { searchParams: Promise<{ team?: string; lineup?: string; filled?: string; emailPreview?: string; roster?: string }> }) {
  const user = await requireMember();
  const ctx = await getSeasonContext();
  if (!ctx) redirect("/");
  const seasonTeams = await db.select(teamCols()).from(s.teams).where(eq(s.teams.seasonId, ctx.season.id)).orderBy(asc(s.teams.name));
  const mine = isLeagueAdmin(user, ctx.league.id) ? seasonTeams : seasonTeams.filter((t) => captainTeamIds(user).includes(t.id));
  if (!mine.length) return <p className="card-panel muted">You aren&apos;t a captain of a team in {ctx.season.name}.</p>;
  const { team: teamParam, lineup: lineupNote, filled, emailPreview, roster: rosterParam } = await searchParams;
  const rosterNote = rosterParam ? ROSTER_NOTES[rosterParam] : undefined;
  const team = mine.find((t) => t.id === teamParam) ?? mine.find((t) => captainTeamIds(user).includes(t.id)) ?? mine[0];

  const roster = await db
    .select({ entry: s.rosterEntries, player: s.players })
    .from(s.rosterEntries).innerJoin(s.players, eq(s.players.id, s.rosterEntries.playerId))
    .where(eq(s.rosterEntries.teamId, team.id))
    .orderBy(asc(s.rosterEntries.kind), asc(s.players.fullName));
  const all = await getSchedule(ctx.season.id);
  const ours = all.filter((m) => m.homeTeamId === team.id || m.awayTeamId === team.id);
  const { current } = featuredWeek(all);
  const upcomingWeeks = [...new Set(all.map((m) => m.week))].filter((w) => current == null || w >= current);
  const upcomingMatches = ours.filter((m) => m.status === "scheduled" && current != null && m.week >= current);
  const next = ours.find((m) => current != null && m.week >= current && m.status === "scheduled");
  const avail = roster.length
    ? await db.select().from(s.availability).where(and(inArray(s.availability.rosterEntryId, roster.map((r) => r.entry.id)), gte(s.availability.week, upcomingWeeks[0] ?? 0)))
    : [];
  const availOf = (entryId: string, week: number): AvailabilityStatus | "" => avail.find((a) => a.rosterEntryId === entryId && a.week === week)?.status ?? "";
  const accounts = roster.length
    ? await db.select({ playerId: s.userPlayers.playerId }).from(s.userPlayers).where(inArray(s.userPlayers.playerId, roster.map((r) => r.player.id)))
    : [];
  const slots = next ? await db.select().from(s.lineupSlots).where(and(eq(s.lineupSlots.teamMatchId, next.id), eq(s.lineupSlots.teamId, team.id))) : [];
  const slot = (line: number, pos: number) => slots.find((x) => x.lineNo === line && x.position === pos)?.playerId ?? "";
  const published = slots.some((x) => x.publishedAt);
  // Lineup email: preview only. There is no code that sends it (see src/lib/email-policy.ts).
  const scope: EmailScope | null = emailPreview === "players" || emailPreview === "team" ? emailPreview : null;
  const emailDraft = next && scope && slots.length
    ? await (async () => {
        const lineup = await getLineup(team.id, next.id, ctx.league.lineCourts);
        return { ...lineupEmail(team.name, next, team.id, lineup.courts), to: await lineupRecipients(team.id, lineup.playerIds, scope) };
      })()
    : null;
  const pending = ours.filter((m) => ["draft", "submitted", "disputed"].includes(m.status));
  const word = "Court";

  // Lineup dropdowns group players by their answer for the match week, strongest first within each group
  const groups = next
    ? (["yes", "maybe", "", "no"] as const).map((v) => ({
        v, label: availabilityLabel[v],
        players: roster.filter((r) => availOf(r.entry.id, next.week) === v).sort((a, b) => (b.entry.rating ?? 0) - (a.entry.rating ?? 0)),
      })).filter((g) => g.players.length)
    : [];
  const nextCounts = next ? Object.fromEntries((["yes", "maybe", "", "no"] as const).map((v) => [v, roster.filter((r) => availOf(r.entry.id, next.week) === v).length])) : {};

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div><p className="muted">My team · {ctx.season.name}</p><h1>{team.name}</h1></div>
        {mine.length > 1 && (
          <form className="flex gap-2">
            <select name="team" defaultValue={team.id} className="input">{mine.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}</select>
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
        <section id="lineup" className="card space-y-3">
          {lineupNote && (
            <p role="status" className={`rounded-lg p-3 text-sm ${lineupNote === "published" || lineupNote === "saved" ? "bg-court-light text-court" : "border border-alert bg-alert-light text-alert"}`}>
              {lineupNote === "published" && "Lineup published. Your players can see their court on their This week page."}
              {lineupNote === "saved" && "Lineup saved as a draft. Only captains can see it until you publish it."}
              {lineupNote === "empty" && "Pick at least one player before publishing."}
              {lineupNote === "dup" && "The same player is picked twice. Change one of them and try again."}
              {filled && (lineupNote === "published" || lineupNote === "saved") && ` ${filled} of 12 spots are filled.`}
            </p>
          )}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2>Lineup · Week {next.week} · {next.homeTeamId === team.id ? `v ${next.awayName}` : `@ ${next.homeName}`}, {fmtDate(next.matchDate)} {fmtTime(next.startTime)}</h2>
            <div className="flex items-center gap-2">
              {published ? <span className="chip-green">Published to team</span> : <span className="chip">Not published</span>}
              {next.homeTeamId === team.id && <Link className="btn-ball" href={`/matches/${next.id}/result`}>Enter result</Link>}
            </div>
          </div>
          <p className="text-sm">
            <span className="chip-green">{nextCounts.yes} available</span>{" "}
            <span className="chip-ball">{nextCounts.maybe} maybe</span>{" "}
            <span className="chip">{nextCounts[""]} no reply</span>{" "}
            <span className="chip">{nextCounts.no} not available</span>
          </p>
          <form action={saveLineup.bind(null, team.id, next.id)} className="space-y-2">
            {[1, 2, 3, 4, 5, 6].map((line) => (
              <div key={line} className="flex flex-wrap items-center gap-2">
                <span className="w-28 text-sm font-semibold">{word} {line} · #{ctx.league.lineCourts[line - 1]}</span>
                {[1, 2].map((pos) => (
                  <select key={pos} name={`l${line}p${pos}`} defaultValue={slot(line, pos)} className="input min-w-52">
                    <option value="">–</option>
                    {groups.map((g) => (
                      <optgroup key={g.v} label={`${g.label} (${g.players.length})`}>
                        {g.players.map(({ entry, player }) => (
                          <option key={player.id} value={player.id}>
                            {g.v === "yes" ? "✓ " : g.v === "maybe" ? "? " : g.v === "no" ? "✗ " : ""}{player.fullName}{entry.rating ? ` ${entry.rating.toFixed(1)}` : ""}{entry.kind === "sub" ? " · sub" : ""}
                          </option>
                        ))}
                      </optgroup>
                    ))}
                  </select>
                ))}
              </div>
            ))}
            <div className="flex gap-2 pt-1">
              <button className="btn-outline" name="publish" value="0">Save</button>
              <button className="btn" name="publish" value="1">Publish lineup to team</button>
            </div>
            <p className="muted">Each list is grouped by what players said for this week: available first, then maybe, no reply, and not available. Published lineups show on each player&apos;s This week page.</p>
          </form>
        </section>
      ) : <p className="card-panel muted">No upcoming match for {team.label}.</p>}

      {next && slots.length > 0 && (
        <section id="email" className="card space-y-3">
          <h2>Email the lineup</h2>
          <p className="muted">Send the court-by-court lineup for week {next.week} by email. Pick who gets it:</p>
          <form className="flex flex-wrap items-center gap-4" action="/my-team#email">
            <input type="hidden" name="team" value={team.id} />
            <label className="flex items-center gap-2 text-sm"><input type="radio" name="emailPreview" value="players" defaultChecked={scope !== "team"} /> Only the players in the lineup</label>
            <label className="flex items-center gap-2 text-sm"><input type="radio" name="emailPreview" value="team" defaultChecked={scope === "team"} /> The whole team</label>
            <button className="btn-outline">{LINEUP_EMAIL_SENDING_ENABLED ? "Email lineup" : "Preview email"}</button>
          </form>
          {!LINEUP_EMAIL_SENDING_ENABLED && (
            <p className="rounded-lg bg-ball-light p-2 text-sm">Email sending is turned off for now, so nothing will be sent. You can preview what the email will look like.</p>
          )}
          {emailDraft && (
            <div className="space-y-2 rounded-xl border border-rule bg-panel/60 p-4 text-sm">
              <p><span className="label">To ({emailDraft.to.length}):</span> {emailDraft.to.map((r) => r.name + (r.email ? "" : " (no email on file)")).join(", ") || "nobody"}</p>
              <p><span className="label">Subject:</span> {emailDraft.subject}</p>
              <pre className="whitespace-pre-wrap font-sans">{emailDraft.body}</pre>
              {!published && <p className="text-alert">This lineup isn&apos;t published yet. Publish it before emailing so players see the same thing on the site.</p>}
            </div>
          )}
        </section>
      )}

      <section className="card space-y-3">
        <h2>Availability</h2>
        <p className="muted">Players answer for themselves on their Availability page once they can sign in (see Roster below).</p>
        {upcomingMatches.length
          ? <TeamAvailabilityGrid teamId={team.id} matches={gridMatches(upcomingMatches, team.id)}
              players={roster.map((r) => ({ entryId: r.entry.id, name: r.player.fullName, sub: r.entry.kind === "sub" }))}
              answer={availOf} editable />
          : <p className="muted">No upcoming matches.</p>}
      </section>

      <section id="roster" className="card space-y-3">
        <h2>Roster</h2>
        {rosterNote && (
          <p role="status" className={`rounded-lg p-3 text-sm ${rosterNote[0] ? "bg-court-light text-court" : "border border-alert bg-alert-light text-alert"}`}>{rosterNote[1]}</p>
        )}
        <div className="overflow-x-auto">
          <table className="tbl">
            <thead><tr><th>Player</th><th>NTRP this season</th><th>Type</th><th></th><th>Sign-in</th><th></th></tr></thead>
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
                  <td>
                    {accounts.some((a) => a.playerId === player.id)
                      ? (
                        <div className="flex items-center gap-2">
                          <span className="chip-green">Email added</span>
                          <Confirm label="Reset" ask="Disconnect their email so you can enter a new one?" button="Reset sign-in" action={resetPlayerLogin.bind(null, team.id, entry.id)} />
                        </div>
                      )
                      : (
                        <form action={setPlayerEmail.bind(null, team.id, entry.id)} className="flex items-center gap-1">
                          <input name="email" type="email" required placeholder="their email" className="input w-44" aria-label={`Email for ${player.fullName}`} />
                          <button className="text-sm text-court">Add</button>
                        </form>
                      )}
                  </td>
                  <td>
                    <Confirm label="Remove" ask={`Take ${player.fullName} off the roster? They lose access unless another team has them.`} button="Remove" action={removeRosterPlayer.bind(null, team.id, entry.id)} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="muted">Everyone on the roster, subs included, can see this league once their email is added. Nothing is emailed when you add someone: tell them to go to this site and sign in with that address.{!SIGN_IN_EMAILS_FOR_EVERYONE && " Sign-in codes are off for everyone but the site's owner while the site is in demo mode."}</p>
        <form action={addRosterPlayer.bind(null, team.id)} className="card-panel flex flex-wrap items-end gap-2">
          <label className="flex flex-col gap-1"><span className="label">New player&apos;s name</span><input name="name" className="input" placeholder="First Last" required /></label>
          <label className="flex flex-col gap-1"><span className="label">NTRP</span><input name="rating" type="number" step="0.5" min="1" max="7" className="input w-20" /></label>
          <label className="flex flex-col gap-1"><span className="label">Type</span><select name="kind" className="input"><option value="regular">Regular</option><option value="sub">Sub</option></select></label>
          <label className="flex flex-col gap-1"><span className="label">Email (optional)</span><input name="email" type="email" className="input w-52" /></label>
          <button className="btn">Add to roster</button>
        </form>
      </section>
    </div>
  );
}

/** A link that opens a short question before doing something that's hard to undo */
function Confirm({ label, ask, button, action }: { label: string; ask: string; button: string; action: () => Promise<void> }) {
  return (
    <details className="text-sm">
      <summary className="cursor-pointer text-soft hover:text-ink">{label}</summary>
      <form action={action} className="mt-1 max-w-56 space-y-1 whitespace-normal">
        <p>{ask}</p>
        <button className="btn-outline">{button}</button>
      </form>
    </details>
  );
}
