import { describe, expect, it } from "vitest";
import { accessibleLeagueIds, openSeasonIds, type AccessInput } from "./access";

const seasons = [
  { id: "men-old", leagueId: "men", startDate: "2026-01-05" },
  { id: "men-now", leagueId: "men", startDate: "2026-09-07" },
  { id: "men-next", leagueId: "men", startDate: "2027-01-04" },
  { id: "women-now", leagueId: "women", startDate: "2026-09-08" },
];
const today = "2026-12-24";
const nobody: AccessInput = { isSuperAdmin: false, roles: [], playerLeagueIds: [], rosterSeasonIds: [] };
const leagues = (u: Partial<AccessInput>, day = today) => accessibleLeagueIds({ ...nobody, ...u }, ["men", "women"], seasons, day);

describe("league access", () => {
  it("counts the latest started season and upcoming ones", () => {
    expect([...openSeasonIds(seasons, today)].sort()).toEqual(["men-next", "men-now", "women-now"]);
  });
  it("lets rostered players into their own league only", () => {
    expect(leagues({ playerLeagueIds: ["men"], rosterSeasonIds: ["men-now"] })).toEqual(["men"]);
  });
  it("lets someone rostered in both leagues into both", () => {
    expect(leagues({ playerLeagueIds: ["men", "women"], rosterSeasonIds: ["men-now", "women-now"] })).toEqual(["men", "women"]);
  });
  it("ends access when the next season starts without them", () => {
    const u = { playerLeagueIds: ["men"], rosterSeasonIds: ["men-now"] };
    expect(leagues(u, "2027-01-03")).toEqual(["men"]);
    expect(leagues(u, "2027-01-04")).toEqual([]);
    expect(leagues({ ...u, rosterSeasonIds: ["men-old"] })).toEqual([]);
  });
  it("ends access when a player is off the roster, even with an old member role", () => {
    const member = { role: "member" as const, leagueId: "men", teamId: null, seasonId: null };
    expect(leagues({ playerLeagueIds: ["men"], roles: [member] })).toEqual([]);
    expect(leagues({ roles: [member] })).toEqual(["men"]);
  });
  it("lets captains of an open season and league admins into that league", () => {
    const captain = { role: "captain" as const, leagueId: "men", teamId: "t" };
    expect(leagues({ roles: [{ ...captain, seasonId: "men-now" }] })).toEqual(["men"]);
    expect(leagues({ roles: [{ ...captain, seasonId: "men-old" }] })).toEqual([]);
    expect(leagues({ roles: [{ role: "admin", leagueId: "women", teamId: null, seasonId: null }] })).toEqual(["women"]);
  });
  it("lets a super admin into everything and strangers into nothing", () => {
    expect(leagues({ isSuperAdmin: true })).toEqual(["men", "women"]);
    expect(leagues({})).toEqual([]);
  });
});
