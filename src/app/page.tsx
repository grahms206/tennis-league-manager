import Link from "next/link";
import { and, eq, inArray } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { requireMember, captainTeamIds } from "@/lib/auth";
import { getSeasonContext } from "@/lib/context";
import { getSchedule, getStandings } from "@/lib/queries";
import { featuredWeek } from "@/lib/weeks";
import { fmtDate, fmtPts, fmtTime } from "@/lib/format";
import { Empty, Score, StatusChip } from "@/components/bits";
import { getMyAvailability } from "@/lib/availability";
import { AvailabilityPicker } from "@/components/availability-picker";

export default async function ThisWeek() {
  const user = await requireMember();
  const ctx = await getSeasonContext();
  if (!ctx) return <Empty>No league seasons yet. An admin can set one up.</Empty>;
  const rows = await getSchedule(ctx.season.id);
  const { current, previous } = featuredWeek(rows);
  const thisWeek = rows.filter((r) => r.week === current);
  const lastWeek = rows.filter((r) => r.week === previous);
  const standings = (await getStandings(ctx.season.id)).slice(0, 3);

  // The signed-in player's own line this week, from a published lineup
  let mine: { line: number; partner: string | null; match: (typeof thisWeek)[number] } | null = null;
  if (user.playerId && thisWeek.length) {
    const slots = await db.select().from(s.lineupSlots)
      .where(inArray(s.lineupSlots.teamMatchId, thisWeek.map((m) => m.id)));
    const me = slots.find((x) => x.playerId === user.playerId && x.publishedAt);
    if (me) {
      const partnerSlot = slots.find((x) => x.teamMatchId === me.teamMatchId && x.teamId === me.teamId && x.lineNo === me.lineNo && x.playerId !== me.playerId);
      const [partner] = partnerSlot ? await db.select().from(s.players).where(eq(s.players.id, partnerSlot.playerId)) : [];
      mine = { line: me.lineNo, partner: partner?.fullName ?? null, match: thisWeek.find((m) => m.id === me.teamMatchId)! };
    }
  }
  // The player's next match still to answer (or already answered), for a quick Yes / Maybe / No
  const nextAsk = user.playerId
    ? (await getMyAvailability(user.playerId, ctx.season.id)).flatMap(({ entryId, team, upcoming, byWeek }) =>
        upcoming.slice(0, 1).map((m) => ({ entryId, team, m, value: byWeek[m.week] ?? "", open: upcoming.filter((x) => !byWeek[x.week]).length })))
    : [];
  const captainOf = captainTeamIds(user);
  const waiting = captainOf.length
    ? await db.select({ id: s.teamMatches.id, status: s.teamMatches.status, week: s.teamMatches.week, homeTeamId: s.teamMatches.homeTeamId, awayTeamId: s.teamMatches.awayTeamId })
        .from(s.teamMatches)
        .where(and(eq(s.teamMatches.seasonId, ctx.season.id), inArray(s.teamMatches.status, ["draft", "submitted", "disputed"])))
    : [];
  const todo = waiting.filter((m) =>
    (m.status === "submitted" && captainOf.includes(m.awayTeamId)) ||
    ((m.status === "draft" || m.status === "disputed") && captainOf.includes(m.homeTeamId)));

  return (
    <div className="space-y-6">
      <div>
        <p className="muted">{ctx.league.name} · {ctx.season.name}</p>
        <h1>{current ? `Week ${current}` : "This week"}{thisWeek[0] && <span className="font-medium text-soft"> · {fmtDate(thisWeek[0].matchDate, { weekday: "long", month: "long", day: "numeric", year: "numeric" })}</span>}</h1>
      </div>

      {nextAsk.map(({ entryId, team, m, value, open }) => (
        <section key={entryId} className="card space-y-2">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h3>Can you play {fmtDate(m.matchDate, { weekday: "long", month: "short", day: "numeric" })}?</h3>
            <Link href="/availability" className="text-sm">{open > 0 ? `${open} match${open === 1 ? "" : "es"} to answer` : "All answered"} · whole season</Link>
          </div>
          <p className="text-sm text-soft">{team.name} {m.homeTeamId === team.id ? `v ${m.awayName}` : `@ ${m.homeName}`} · {fmtTime(m.startTime)}</p>
          <div className="max-w-sm"><AvailabilityPicker entryId={entryId} week={m.week} value={value} label={`Can you play week ${m.week}?`} /></div>
        </section>
      ))}

      {todo.length > 0 && (
        <div className="rounded-xl border border-ball bg-ball-light p-4">
          <h3>Waiting on you</h3>
          <ul className="mt-1 list-inside list-disc text-sm">
            {todo.map((m) => (
              <li key={m.id}>
                Week {m.week}: <Link href={m.status === "submitted" ? `/matches/${m.id}` : `/matches/${m.id}/result`}>
                  {m.status === "submitted" ? "confirm the result" : m.status === "disputed" ? "fix the disputed result" : "finish and send the result"}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}

      {mine && (
        <div className="rounded-xl border border-ball bg-ball-light p-4">
          <h3>You play {fmtTime(mine.match.startTime)}</h3>
          <p className="text-sm">Court {mine.line} (#{ctx.league.lineCourts[mine.line - 1]}){mine.partner && <> · with {mine.partner}</>} · {mine.match.homeName} v {mine.match.awayName}</p>
          <Link href="/lineup" className="text-sm">See the full lineup</Link>
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-3">
        {ctx.league.startTimes.map((t) => {
          const m = thisWeek.find((r) => r.startTime.slice(0, 5) === t.slice(0, 5));
          return (
            <div key={t} className="card">
              <div className="text-sm font-bold">{fmtTime(t)}</div>
              {m ? (
                <Link href={`/matches/${m.id}`} className="mt-1 block text-ink">
                  <div>{m.homeName} <span className="text-soft">(home)</span></div>
                  <div>v {m.awayName}</div>
                  {m.homePoints != null && <div className="mt-1"><Score home={m.homePoints} away={m.awayPoints} /></div>}
                </Link>
              ) : <p className="muted mt-1">No match</p>}
            </div>
          );
        })}
      </div>
      {thisWeek.length > 0 && <ByeNote rows={rows} week={current!} />}

      {lastWeek.length > 0 && (
        <section>
          <h2>Week {previous} results</h2>
          <div className="mt-2 grid gap-3 sm:grid-cols-3">
            {lastWeek.map((m) => (
              <Link key={m.id} href={`/matches/${m.id}`} className="card block text-ink hover:no-underline hover:border-court">
                <div className="text-sm">{m.homeName} <Score home={m.homePoints} away={m.awayPoints} /> {m.awayName}</div>
                <div className="mt-1"><StatusChip status={m.status} /></div>
              </Link>
            ))}
          </div>
        </section>
      )}

      {standings.length > 0 && (
        <section className="card-panel">
          <div className="flex items-center justify-between">
            <h2>Top of the table</h2>
            <Link href="/standings" className="btn-outline">Full standings</Link>
          </div>
          <ol className="mt-2 space-y-1 text-sm">
            {standings.map((r) => (
              <li key={r.teamId}>{r.rank}. {r.teamName} <span className="tabular-nums text-soft">· {fmtPts(r.points)} pts</span></li>
            ))}
          </ol>
        </section>
      )}
    </div>
  );
}

async function ByeNote({ rows, week }: { rows: { week: number; homeTeamId: string; awayTeamId: string }[]; week: number }) {
  const playing = new Set(rows.filter((r) => r.week === week).flatMap((r) => [r.homeTeamId, r.awayTeamId]));
  const all = new Map<string, string>();
  const ctx = await getSeasonContext();
  const teams = await db.select().from(s.teams).where(eq(s.teams.seasonId, ctx!.season.id));
  for (const t of teams) all.set(t.id, t.name);
  const byes = [...all.entries()].filter(([id]) => !playing.has(id)).map(([, n]) => n);
  if (!byes.length) return null;
  return <p className="muted">Bye this week: {byes.join(", ")}</p>;
}
