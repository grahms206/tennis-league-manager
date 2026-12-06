import { NextResponse, type NextRequest } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { getFacts, type FactFilters } from "@/lib/queries";

const COLUMNS = [
  "league_name", "season_name", "week", "round", "match_date", "line_no", "court", "team_name", "player_name", "is_sub",
  "partner_name", "opponent_team_name", "opp1_name", "opp2_name", "result", "points_for", "points_against",
  "sets_won", "sets_lost", "games_won", "games_lost", "forfeit",
] as const;

function csvCell(v: unknown): string {
  const s = v == null ? "" : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** Every line matching the stats-explorer filters, one row per player, as CSV */
export async function GET(req: NextRequest) {
  const u = await getCurrentUser();
  if (!u || (!u.isSuperAdmin && !u.roles.length)) return new NextResponse("Sign in first", { status: 401 });
  const q = req.nextUrl.searchParams;
  const f: FactFilters = {
    playerId: q.get("player") || undefined, partnerId: q.get("partner") || undefined,
    opponentId: q.get("opponent") || undefined, teamId: q.get("team") || undefined,
    seasonId: q.get("season") && q.get("season") !== "all" ? q.get("season")! : undefined, court: q.get("court") ? Number(q.get("court")) : undefined,
    line: q.get("line") ? Number(q.get("line")) : undefined, result: q.get("result") || undefined,
    includeForfeits: q.get("forfeits") === "1",
  };
  const rows = await getFacts(f, 100000);
  const body = [COLUMNS.join(","), ...rows.map((r) => COLUMNS.map((c) => csvCell((r as Record<string, unknown>)[c])).join(","))].join("\n");
  return new NextResponse(body, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="league-lines-${new Date().toISOString().slice(0, 10)}.csv"`,
    },
  });
}
