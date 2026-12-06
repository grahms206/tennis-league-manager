import Link from "next/link";
import { requireMember } from "@/lib/auth";
import { getSeasonContext } from "@/lib/context";
import { getStandings } from "@/lib/queries";
import { fmtPts } from "@/lib/format";
import { Empty } from "@/components/bits";

export const metadata = { title: "Teams" };

export default async function TeamsPage() {
  await requireMember();
  const ctx = await getSeasonContext();
  if (!ctx) return <Empty>No season yet.</Empty>;
  const rows = await getStandings(ctx.season.id);
  const sorted = [...rows].sort((a, b) => a.teamName.localeCompare(b.teamName));
  return (
    <div className="space-y-5">
      <div><p className="muted">{ctx.league.name} · {ctx.season.name}</p><h1>Teams</h1></div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {sorted.map((t) => (
          <Link key={t.teamId} href={`/teams/${t.teamId}`} className="card block text-ink hover:border-court hover:no-underline">
            <div className="font-bold">{t.teamName}</div>
            <div className="muted">#{t.rank} · {fmtPts(t.points)} pts · {t.played} played</div>
          </Link>
        ))}
      </div>
    </div>
  );
}
