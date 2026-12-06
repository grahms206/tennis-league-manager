import Link from "next/link";
import { redirect } from "next/navigation";
import { requireMember } from "@/lib/auth";
import { getSeasonContext } from "@/lib/context";
import { getMyAvailability } from "@/lib/availability";
import { fmtDate, fmtTime, roundLabel } from "@/lib/format";
import { AvailabilityPicker } from "@/components/availability-picker";

export const metadata = { title: "My availability" };

export default async function AvailabilityPage() {
  const user = await requireMember();
  const ctx = await getSeasonContext();
  if (!ctx) redirect("/");
  if (!user.playerId) {
    return (
      <div className="space-y-3">
        <h1>My availability</h1>
        <p className="card-panel">Your sign-in isn&apos;t linked to a player yet, so there&apos;s no schedule to show. Ask your captain to invite you from their team page. A league admin can also link you under Admin, People and roles: enter your email, pick your name under &ldquo;Is this player&rdquo;, and add.</p>
      </div>
    );
  }
  const teams = await getMyAvailability(user.playerId, ctx.season.id);

  return (
    <div className="mx-auto max-w-xl space-y-6">
      <div>
        <p className="muted">{ctx.league.name} · {ctx.season.name}</p>
        <h1>My availability</h1>
        <p className="muted mt-1">Tap Yes, Maybe or No for each match. It saves right away, and your captain sees it when picking the lineup.</p>
      </div>
      {!teams.length && <p className="card-panel">You aren&apos;t on a team roster for {ctx.season.name}.</p>}
      {teams.map(({ entryId, team, matches, byWeek, upcoming }) => {
        const past = matches.filter((m) => !upcoming.includes(m));
        const answered = upcoming.filter((m) => byWeek[m.week]).length;
        return (
          <section key={team.id} className="space-y-3">
            <div className="flex items-baseline justify-between gap-2">
              <h2>{team.name}</h2>
              {upcoming.length > 0 && <span className={answered === upcoming.length ? "chip-green" : "chip-ball"}>{answered} of {upcoming.length} answered</span>}
            </div>
            {!upcoming.length && <p className="card-panel muted">No upcoming matches on the schedule.</p>}
            <ul className="space-y-3">
              {upcoming.map((m) => {
                const home = m.homeTeamId === team.id;
                return (
                  <li key={m.id} className="card space-y-2">
                    <div>
                      <div className="font-semibold">{fmtDate(m.matchDate, { weekday: "short", month: "short", day: "numeric" })} · {fmtTime(m.startTime)}</div>
                      <div className="text-sm text-soft">
                        {m.round === "regular" ? `Week ${m.week}` : roundLabel[m.round]} · {home ? `v ${m.awayName} (home)` : `@ ${m.homeName} (away)`}
                      </div>
                    </div>
                    <AvailabilityPicker entryId={entryId} week={m.week} value={byWeek[m.week] ?? ""} label={`Can you play week ${m.week}?`} />
                  </li>
                );
              })}
            </ul>
            {past.length > 0 && (
              <details className="card-panel">
                <summary className="cursor-pointer text-sm font-semibold">Earlier matches ({past.length})</summary>
                <ul className="mt-2 space-y-1 text-sm">
                  {past.map((m) => (
                    <li key={m.id} className="flex justify-between gap-2">
                      <Link href={`/matches/${m.id}`}>{fmtDate(m.matchDate, { month: "short", day: "numeric" })} · {m.homeTeamId === team.id ? `v ${m.awayName}` : `@ ${m.homeName}`}</Link>
                      <span className="text-soft">{byWeek[m.week] === "yes" ? "Yes" : byWeek[m.week] === "maybe" ? "Maybe" : byWeek[m.week] === "no" ? "No" : "–"}</span>
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </section>
        );
      })}
    </div>
  );
}
