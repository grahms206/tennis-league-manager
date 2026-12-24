import Link from "next/link";
import { notFound } from "next/navigation";
import { requireLeague, requireMember } from "@/lib/auth";
import { getMatchDetail } from "@/lib/queries";
import { permissions } from "@/lib/results";
import { formatScore } from "@/lib/scoring";
import { fmtDate, fmtPts, fmtTime, roundLabel } from "@/lib/format";
import { PlayerLink, StatusChip, TeamLink } from "@/components/bits";
import { confirmMatch, disputeMatch } from "@/app/actions";

export default async function MatchPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireMember();
  const { id } = await params;
  const d = await getMatchDetail(id);
  if (!d) notFound();
  requireLeague(user, d.league.id);
  const m = d.match;
  const perm = permissions(user, m, d.league.id);
  const homeTotal = d.lines.reduce((a, l) => a + l.homePoints, 0);
  const awayTotal = d.lines.reduce((a, l) => a + l.awayPoints, 0);
  const published = m.status === "confirmed";
  const showLines = published || perm.isHomeCaptain || perm.isAwayCaptain || perm.admin;
  const word = "Court";
  return (
    <div className="space-y-5">
      <div>
        <p className="muted">{d.league.name} · {d.season.name} · Week {m.week}{m.round !== "regular" && ` · ${roundLabel[m.round]}`}</p>
        <h1><TeamLink id={m.homeTeamId} name={d.homeName} /> <span className="text-soft">v</span> <TeamLink id={m.awayTeamId} name={d.awayName} /></h1>
        <p className="muted">{fmtDate(m.matchDate, { weekday: "long", month: "long", day: "numeric", year: "numeric" })}, {fmtTime(m.startTime)} · {d.homeName} at home</p>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        {d.lines.length > 0 && showLines && (
          <div className={`rounded-xl px-4 py-2 text-lg font-extrabold tabular-nums ${published ? "bg-court-light text-court" : "bg-ball-light"}`}>
            {d.homeName} {fmtPts(homeTotal)} · {d.awayName} {fmtPts(awayTotal)}
          </div>
        )}
        <StatusChip status={m.status} />
        {m.photoPath && <a className="btn-outline" href={`/api/photos/${m.id}`} target="_blank">Card photo</a>}
        {perm.canEdit && (
          <Link className="btn-ball" href={`/matches/${m.id}/result`}>
            {m.status === "confirmed" ? "Correct the result" : m.status === "scheduled" ? "Enter result" : "Continue result"}
          </Link>
        )}
      </div>

      {m.status === "disputed" && m.disputeNote && (
        <div className="rounded-xl border border-ball bg-ball-light p-3 text-sm"><b>Away captain&apos;s note:</b> {m.disputeNote}</div>
      )}

      {perm.canConfirm && (
        <div className="rounded-xl border border-ball bg-ball-light p-4 space-y-3">
          <h3>{perm.isAwayCaptain ? "The home captain sent this result. Does it match the card?" : "Waiting on the away captain"}</h3>
          <div className="flex flex-wrap items-start gap-3">
            <form action={confirmMatch.bind(null, m.id)}><button className="btn">Confirm and publish</button></form>
            <form action={disputeMatch.bind(null, m.id)} className="flex flex-1 flex-wrap gap-2">
              <input name="note" placeholder="What's wrong? (sent back to the home captain)" className="input min-w-64 flex-1" required />
              <button className="btn-outline">Dispute</button>
            </form>
          </div>
        </div>
      )}

      {d.lines.length > 0 && showLines ? (
        <div className="card overflow-x-auto">
          {!published && <p className="muted mb-2">Not published yet: only the two captains and league admins can see this.</p>}
          <table className="tbl">
            <thead><tr><th>{word}</th><th>Ct #</th><th>{d.homeName}</th><th>{d.awayName}</th><th>Score</th><th className="n">Pts</th></tr></thead>
            <tbody>
              {d.lines.map((l) => {
                const sc = formatScore({
                  set1: l.set1Home != null ? [l.set1Home, l.set1Away!] : null,
                  set2: l.set2Home != null ? [l.set2Home, l.set2Away!] : null, set2Unfinished: l.set2Unfinished,
                  tiebreak: l.tbHome != null ? [l.tbHome, l.tbAway!] : null, tiebreakUnfinished: l.tbUnfinished,
                  forfeitBy: l.forfeitBy,
                });
                const differs = l.writtenHomePoints != null && (l.writtenHomePoints !== l.homePoints || l.writtenAwayPoints !== l.awayPoints);
                return (
                  <tr key={l.id}>
                    <td>{l.lineNo}</td>
                    <td>{l.court ?? "–"}</td>
                    <td>{l.home.map((p, i) => <span key={p.playerId}>{i > 0 && " / "}<PlayerLink id={p.playerId} name={p.name} sub={p.isSub} /></span>)}</td>
                    <td>{l.away.map((p, i) => <span key={p.playerId}>{i > 0 && " / "}<PlayerLink id={p.playerId} name={p.name} sub={p.isSub} /></span>)}</td>
                    <td className="whitespace-nowrap tabular-nums">{sc}</td>
                    <td className="n whitespace-nowrap">
                      {fmtPts(l.homePoints)}–{fmtPts(l.awayPoints)}
                      {differs && <div className="text-xs text-soft" title="Points written on the card">card: {fmtPts(l.writtenHomePoints)}–{fmtPts(l.writtenAwayPoints)}</div>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p className="muted mt-2">* set stopped by time. Points are worked out from the scores using the league rules.</p>
        </div>
      ) : (
        <p className="card-panel muted">{m.status === "scheduled" ? "No result yet." : "The result is being checked by the captains."}</p>
      )}

      {(perm.admin || perm.isHomeCaptain || perm.isAwayCaptain) && d.history.length > 0 && (
        <details className="card-panel text-sm">
          <summary className="cursor-pointer font-semibold">Change history</summary>
          <ul className="mt-2 space-y-1">
            {d.history.map((h, i) => (
              <li key={i}>{new Date(h.at).toLocaleString("en-US")} · {h.action.replace(/-/g, " ")} · {h.email ?? "system"}</li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
