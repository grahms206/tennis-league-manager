import { describe, it, expect } from "vitest";
import { matchName } from "./names";

const c = [
  { id: "1", fullName: "Kevin Young", onTeam: true },
  { id: "2", fullName: "Cameron Young", onTeam: true },
  { id: "3", fullName: "Nick Malshuk", onTeam: true },
  { id: "4", fullName: "Ladd Moore", onTeam: true },
  { id: "5", fullName: "Peyton Menti", onTeam: false },
  { id: "6", fullName: "Robert Sheppard IV", onTeam: false, aliases: ["Rob Sheppard"] },
];

describe("name matching", () => {
  it("exact and alias", () => {
    expect(matchName("Ladd Moore", c).playerId).toBe("4");
    expect(matchName("Rob Sheppard", c).playerId).toBe("6");
  });
  it("initial + last with a misspelling", () => {
    expect(matchName("N. Malshak", c).playerId).toBe("3");
    expect(matchName("K. Young", c).playerId).toBe("1");
  });
  it("ambiguous last name is not guessed", () => {
    expect(matchName("Young", c).playerId).toBeNull();
  });
  it("fuzzy typo", () => {
    expect(matchName("Petyon Menti", c).playerId).toBe("5");
  });
  it("unknown sub", () => {
    expect(matchName("Ian Sander", c).playerId).toBeNull();
  });
});
