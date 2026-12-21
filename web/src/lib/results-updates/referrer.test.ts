import { describe, expect, it } from "vitest";
import { detectRace, raceIdsFromUrl } from "./referrer";

describe("raceIdsFromUrl", () => {
  it("reads RunSignup results and race pages", () => {
    expect(raceIdsFromUrl("https://runsignup.com/Race/Results/138506")).toEqual(["138506"]);
    expect(raceIdsFromUrl("https://runsignup.com/Race/Results/138506/IndividualResult/abc#resultSetId-1")).toEqual(["138506"]);
    expect(raceIdsFromUrl("https://www.runsignup.com/Race/6301/Page-2")).toEqual(["6301"]);
    expect(raceIdsFromUrl("https://runsignup.com/Race/Register/?raceId=6301")).toEqual(["6301"]);
  });
  it("reads an explicit race id from any site", () => {
    expect(raceIdsFromUrl("https://getrunvibes.com/results?race=6301")).toEqual(["6301"]);
  });
  it("finds nothing when the browser sends only the site, or junk", () => {
    expect(raceIdsFromUrl("https://runsignup.com/")).toEqual([]);
    expect(raceIdsFromUrl("https://runsignup.com/Race/FL/MountDora/MountDoraHalf")).toEqual([]);
    expect(raceIdsFromUrl("https://example.com/Race/Results/138506")).toEqual([]);
    expect(raceIdsFromUrl("not a url")).toEqual([]);
    expect(raceIdsFromUrl(null)).toEqual([]);
  });
});

describe("detectRace", () => {
  it("only picks a race that is taking updates", () => {
    expect(detectRace(["6301", "138506"], "https://runsignup.com/Race/Results/138506")).toBe("138506");
    expect(detectRace(["6301"], "https://runsignup.com/Race/Results/138506")).toBeNull();
    expect(detectRace(["6301"], null, "https://runsignup.com/Race/Results/6301")).toBe("6301");
  });
});
