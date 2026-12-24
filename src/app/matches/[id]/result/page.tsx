import { notFound, redirect } from "next/navigation";
import { asc, eq, inArray } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { requireLeague, requireMember } from "@/lib/auth";
import { getMatchDetail } from "@/lib/queries";
import { loadDraft, permissions } from "@/lib/results";
import { readerEnabled } from "@/lib/scorecard-reader";
import { fmtDate } from "@/lib/format";
import { ResultForm, type PlayerOption } from "@/components/result-form";

export const metadata = { title: "Enter result" };

export default async function ResultPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireMember();
  const { id } = await params;
  const d = await getMatchDetail(id);
  if (!d) notFound();
  requireLeague(user, d.league.id);
  const perm = permissions(user, d.match, d.league.id);
  if (!perm.canEdit) redirect(`/matches/${id}`);
  const draft = await loadDraft(d.match, d.league.lineCourts);

  const roster = await db
    .select({ teamId: s.rosterEntries.teamId, playerId: s.rosterEntries.playerId })
    .from(s.rosterEntries)
    .where(inArray(s.rosterEntries.teamId, [d.match.homeTeamId, d.match.awayTeamId]));
  const everyone = await db.select({ id: s.players.id, name: s.players.fullName, ntrp: s.players.ntrp }).from(s.players)
    .where(eq(s.players.leagueId, d.league.id)).orderBy(asc(s.players.fullName));
  const teamOf = new Map(roster.map((r) => [r.playerId, r.teamId === d.match.homeTeamId ? "home" : "away"] as const));
  const players: PlayerOption[] = everyone.map((p) => ({ id: p.id, name: p.name, ntrp: p.ntrp, team: teamOf.get(p.id) ?? null }));

  return (
    <div className="space-y-4">
      <div>
        <p className="muted">Week {d.match.week} · {fmtDate(d.match.matchDate)}</p>
        <h1>{d.match.status === "confirmed" ? "Correct the result" : "Enter result"}: {d.homeName} v {d.awayName}</h1>
        <p className="muted">
          {d.match.status === "confirmed"
            ? "This result is published. Changes you save go live straight away and are logged."
            : "Upload the card photo, check what was read, then send it to the away captain to confirm. Nothing is public until they do."}
        </p>
      </div>
      {d.match.status === "disputed" && d.match.disputeNote && (
        <div className="rounded-xl border border-ball bg-ball-light p-3 text-sm"><b>Away captain&apos;s note:</b> {d.match.disputeNote}</div>
      )}
      <ResultForm
        matchId={id}
        homeName={d.homeName}
        awayName={d.awayName}
        initial={draft}
        players={players}
        photoUrl={d.match.photoPath ? `/api/photos/${id}?v=${encodeURIComponent(d.match.photoPath)}` : null}
        readerOn={readerEnabled()}
        published={d.match.status === "confirmed"}
        lineWord="Court"
      />
    </div>
  );
}
