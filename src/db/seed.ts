/**
 * Load the seed files into the database. Each file is one league season and is
 * skipped once that season exists, so adding a file adds only that season.
 *   npm run db:seed            leagues, teams, players, schedules, results
 *   npm run db:seed -- --dev   also creates sign-in users for local testing
 */
import "dotenv/config";
import { readFileSync } from "node:fs";
import { and, eq } from "drizzle-orm";
import { db, schema as s } from "./index";
import { computeLinePoints } from "../lib/scoring";

type Seed = {
  club: string;
  league: { name: string; slug: string; lineCourts: number[]; lineWord: string; startTimes: string[]; matchNight?: string };
  season: { name: string; startDate: string; regularWeeks: number };
  teams: { number: number; name: string; captains: string[] }[];
  players: { name: string; ntrp: number | null; team: number | string | null; sub: boolean }[];
  schedule: { week: number; time: string; date: string; home: string; away: string; round?: "regular" | "quarterfinal" | "semifinal" | "final" }[];
  results: {
    week: number; time: string; line: number; home: string; away: string;
    homePlayers: { written: string; player: string; sub: boolean }[];
    awayPlayers: { written: string; player: string; sub: boolean }[];
    set1: [number, number]; set2: [number, number]; tiebreak: [number, number] | null;
    writtenPoints: [number, number];
  }[];
  /** Yes/No/Maybe answers by roster player and week (optional) */
  availability?: { player: string; week: number; status: "yes" | "no" | "maybe" }[];
};

const SEED_FILES = ["seed/spring-2024.json", "seed/womens-fall-2026.json"];

async function main() {
  const dev = process.argv.includes("--dev");
  for (const file of SEED_FILES) await loadSeason(file, dev);
  process.exit(0);
}

async function loadSeason(file: string, dev: boolean) {
  const data: Seed = JSON.parse(readFileSync(file, "utf8"));

  const [existingLeague] = await db.select().from(s.leagues).where(eq(s.leagues.slug, data.league.slug));
  if (existingLeague) {
    const [existingSeason] = await db.select().from(s.seasons)
      .where(and(eq(s.seasons.leagueId, existingLeague.id), eq(s.seasons.name, data.season.name)));
    if (existingSeason) {
      console.log(`${data.league.name} ${data.season.name}: already loaded.`);
      return;
    }
  }

  await db.transaction(async (tx) => {
    let [club] = await tx.select().from(s.clubs).where(eq(s.clubs.name, data.club));
    if (!club) [club] = await tx.insert(s.clubs).values({ name: data.club }).returning();
    let league = existingLeague;
    if (!league) {
      [league] = await tx.insert(s.leagues).values({
        clubId: club.id, name: data.league.name, slug: data.league.slug,
        lineCourts: data.league.lineCourts, lineWord: data.league.lineWord,
        startTimes: data.league.startTimes, matchNight: data.league.matchNight ?? "Monday",
      }).returning();
    }
    const [season] = await tx.insert(s.seasons).values({
      leagueId: league.id, ...data.season,
    }).returning();

    const teamId = new Map<string, string>();
    for (const t of data.teams) {
      const [row] = await tx.insert(s.teams).values({ seasonId: season.id, name: t.name, number: t.number }).returning();
      teamId.set(t.name, row.id);
    }

    // Each league has its own players: reuse one with the same name only within this league
    const playerId = new Map<string, string>();
    const rosterId = new Map<string, string>();
    for (const p of data.players) {
      let [row] = await tx.select().from(s.players).where(and(eq(s.players.leagueId, league.id), eq(s.players.fullName, p.name)));
      if (!row) [row] = await tx.insert(s.players).values({ leagueId: league.id, fullName: p.name, ntrp: p.ntrp }).returning();
      playerId.set(p.name, row.id);
      if (p.team) {
        const t = typeof p.team === "number" ? data.teams.find((x) => x.number === p.team)! : data.teams.find((x) => x.name === p.team)!;
        const [entry] = await tx.insert(s.rosterEntries).values({
          teamId: teamId.get(t.name)!, playerId: row.id, rating: p.ntrp,
          kind: "regular", isCaptain: t.captains.includes(p.name),
        }).returning();
        rosterId.set(p.name, entry.id);
      }
    }

    // Two matches can share a time slot (e.g. one outside), so key by home team
    const matchKey = (week: number, home: string) => `${week}|${home}`;
    const matchId = new Map<string, string>();
    for (const m of data.schedule) {
      const [row] = await tx.insert(s.teamMatches).values({
        seasonId: season.id, week: m.week, round: m.round ?? "regular", matchDate: m.date, startTime: m.time,
        homeTeamId: teamId.get(m.home)!, awayTeamId: teamId.get(m.away)!,
      }).returning();
      matchId.set(matchKey(m.week, m.home), row.id);
    }

    for (const a of data.availability ?? []) {
      const entry = rosterId.get(a.player);
      if (entry) await tx.insert(s.availability).values({ rosterEntryId: entry, week: a.week, status: a.status });
    }

    const aliasSeen = new Set<string>();
    let mismatches = 0;
    const touched = new Set<string>();
    for (const r of data.results) {
      const tmId = matchId.get(matchKey(r.week, r.home))!;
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
    console.log(`${data.league.name} ${data.season.name}: ${data.teams.length} teams, ${data.players.length} players, ${data.schedule.length} matches, ${data.results.length} lines (${mismatches} differ from the sheet).`);

    if (dev) {
      // Local sign-in users. Production users come from Supabase Auth.
      const mk = async (email: string, player: string | null, superAdmin = false) => {
        const [had] = await tx.select().from(s.appUsers).where(eq(s.appUsers.email, email));
        const [u] = had ? [had] : await tx.insert(s.appUsers).values({ email, isSuperAdmin: superAdmin }).returning();
        const pid = player && playerId.get(player);
        if (pid) await tx.insert(s.userPlayers).values({ userId: u.id, playerId: pid }).onConflictDoNothing();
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
}

main().catch((e) => { console.error(e); process.exit(1); });
