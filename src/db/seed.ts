/**
 * Load seed/spring-2024.json into an empty database.
 *   npm run db:seed            league, teams, players, schedule, weeks 2-5 results
 *   npm run db:seed -- --dev   also creates sign-in users for local testing
 */
import "dotenv/config";
import { readFileSync } from "node:fs";
import { eq } from "drizzle-orm";
import { db, schema as s } from "./index";
import { computeLinePoints } from "../lib/scoring";

type Seed = {
  club: string;
  league: { name: string; slug: string; lineCourts: number[]; lineWord: string; startTimes: string[] };
  season: { name: string; startDate: string; regularWeeks: number };
  teams: { number: number; name: string; captains: string[] }[];
  players: { name: string; ntrp: number | null; team: number | null; sub: boolean }[];
  schedule: { week: number; time: string; date: string; home: string; away: string }[];
  results: {
    week: number; time: string; line: number; home: string; away: string;
    homePlayers: { written: string; player: string; sub: boolean }[];
    awayPlayers: { written: string; player: string; sub: boolean }[];
    set1: [number, number]; set2: [number, number]; tiebreak: [number, number] | null;
    writtenPoints: [number, number];
  }[];
};

async function main() {
  const dev = process.argv.includes("--dev");
  const data: Seed = JSON.parse(readFileSync("seed/spring-2024.json", "utf8"));

  const existing = await db.select().from(s.leagues).where(eq(s.leagues.slug, data.league.slug));
  if (existing.length) {
    console.log("Already seeded; drop the database to reseed.");
    process.exit(0);
  }

  await db.transaction(async (tx) => {
    const [club] = await tx.insert(s.clubs).values({ name: data.club }).returning();
    const [league] = await tx.insert(s.leagues).values({
      clubId: club.id, name: data.league.name, slug: data.league.slug,
      lineCourts: data.league.lineCourts, lineWord: data.league.lineWord,
      startTimes: data.league.startTimes,
    }).returning();
    const [season] = await tx.insert(s.seasons).values({
      leagueId: league.id, ...data.season,
    }).returning();

    const teamId = new Map<string, string>();
    const teamByNumber = new Map<number, string>();
    for (const t of data.teams) {
      const [row] = await tx.insert(s.teams).values({ seasonId: season.id, name: t.name, number: t.number }).returning();
      teamId.set(t.name, row.id);
      teamByNumber.set(t.number, row.id);
    }

    const playerId = new Map<string, string>();
    for (const p of data.players) {
      const [row] = await tx.insert(s.players).values({ fullName: p.name, ntrp: p.ntrp }).returning();
      playerId.set(p.name, row.id);
      if (p.team) {
        const t = data.teams.find((x) => x.number === p.team)!;
        await tx.insert(s.rosterEntries).values({
          teamId: teamByNumber.get(p.team)!, playerId: row.id, rating: p.ntrp,
          kind: "regular", isCaptain: t.captains.includes(p.name),
        });
      }
    }

    const matchKey = (week: number, time: string) => `${week}|${time}`;
    const matchId = new Map<string, string>();
    for (const m of data.schedule) {
      const [row] = await tx.insert(s.teamMatches).values({
        seasonId: season.id, week: m.week, round: "regular", matchDate: m.date, startTime: m.time,
        homeTeamId: teamId.get(m.home)!, awayTeamId: teamId.get(m.away)!,
      }).returning();
      matchId.set(matchKey(m.week, m.time), row.id);
    }

    const aliasSeen = new Set<string>();
    let mismatches = 0;
    const touched = new Set<string>();
    for (const r of data.results) {
      const tmId = matchId.get(matchKey(r.week, r.time))!;
      touched.add(tmId);
      const pts = computeLinePoints({ set1: r.set1, set2: r.set2, tiebreak: r.tiebreak });
      if (pts.home !== r.writtenPoints[0] || pts.away !== r.writtenPoints[1]) {
        mismatches++;
        console.log(`  Week ${r.week} ${r.time} line ${r.line}: sheet says ${r.writtenPoints.join("-")}, rules give ${pts.home}-${pts.away}`);
      }
      const [line] = await tx.insert(s.lines).values({
        teamMatchId: tmId, lineNo: r.line, court: data.league.lineCourts[r.line - 1],
        set1Home: r.set1[0], set1Away: r.set1[1], set2Home: r.set2[0], set2Away: r.set2[1],
        set2Unfinished: pts.set2Unfinished,
        tbHome: r.tiebreak?.[0] ?? null, tbAway: r.tiebreak?.[1] ?? null,
        tbUnfinished: r.tiebreak ? pts.tiebreakUnfinished : false,
        homePoints: pts.home, awayPoints: pts.away,
        writtenHomePoints: r.writtenPoints[0], writtenAwayPoints: r.writtenPoints[1],
      }).returning();
      for (const [side, list] of [["home", r.homePlayers], ["away", r.awayPlayers]] as const) {
        for (let i = 0; i < list.length; i++) {
          const p = list[i];
          await tx.insert(s.linePlayers).values({
            lineId: line.id, side, position: i + 1, playerId: playerId.get(p.player)!, isSub: p.sub,
          });
          if (p.written !== p.player && !aliasSeen.has(p.written)) {
            aliasSeen.add(p.written);
            await tx.insert(s.playerAliases).values({ alias: p.written, playerId: playerId.get(p.player)! }).onConflictDoNothing();
          }
        }
      }
    }
    for (const id of touched) {
      await tx.update(s.teamMatches).set({ status: "confirmed", confirmedAt: new Date() }).where(eq(s.teamMatches.id, id));
    }
    console.log(`Seeded ${data.teams.length} teams, ${data.players.length} players, ${data.schedule.length} matches, ${data.results.length} lines (${mismatches} differ from the sheet).`);

    if (dev) {
      // Local sign-in users. Production users come from Supabase Auth.
      const mk = async (email: string, player: string | null, superAdmin = false) => {
        const [u] = await tx.insert(s.appUsers).values({
          email, playerId: player ? playerId.get(player) ?? null : null, isSuperAdmin: superAdmin,
        }).returning();
        return u;
      };
      const admin = await mk("admin@example.test", "Grahm Satterwhite", true);
      await tx.insert(s.roleAssignments).values({ userId: admin.id, role: "admin", leagueId: league.id });
      for (const t of data.teams) {
        for (const c of t.captains) {
          const email = c.toLowerCase().replace(/[^a-z]+/g, ".") + "@example.test";
          const u = await mk(email, c);
          await tx.insert(s.roleAssignments).values({ userId: u.id, role: "captain", leagueId: league.id, teamId: teamId.get(t.name)! });
        }
      }
      const m = await mk("member@example.test", null);
      await tx.insert(s.roleAssignments).values({ userId: m.id, role: "member", leagueId: league.id });
      console.log("Dev users: admin@example.test, member@example.test, and one per captain (e.g. chris.andrews@example.test)");
    }
  });
  process.exit(0);
}

main().catch((e) => { console.error(e); process.exit(1); });
