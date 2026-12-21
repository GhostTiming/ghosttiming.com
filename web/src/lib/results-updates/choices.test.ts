import { describe, expect, it } from "vitest";
import { sanitizeChanges, sanitizeEmail, updateLabel } from "./engine";
import { buildDistanceChoices, cleanSetName, type RsuEvent } from "./runsignup";

// The Daytona Beach Turkey Trot shape: three 5K sign-up options scored as one 5K.
const turkeyTrot: RsuEvent[] = [
  { event_id: "1249507", name: "5K Run/Walk - Chip Timed NO SWAG", distance: "3.1 Miles", event_type: "running_race" },
  { event_id: "1115340", name: "Virtual 5k", distance: "3.1 Miles", event_type: "virtual_race" },
  { event_id: "1115339", name: "Kids Trot -50-100 meters", distance: "100m", event_type: "running_race" },
  { event_id: "1115337", name: "5K Run/Walk - Chip Timed", distance: "3.1 Miles", event_type: "running_race" },
  { event_id: "1115338", name: "5K Youth Registration - Chip Timed", distance: "3.1 Miles", event_type: "running_race" },
];

describe("results choices on the form", () => {
  it("shows one choice per result set, not one per sign-up option", () => {
    const choices = buildDistanceChoices(turkeyTrot, [
      { id: "767306", name: "5K Run/Walk Overall Results", sort: 0, event_id: "1115337", alt_event_ids: ["1115338"] },
    ]);
    expect(choices).toHaveLength(1);
    expect(choices[0].name).toBe("5K Run/Walk");
    expect(choices[0].event_id).toBe("1115337");
    // No swag is the same distance, so it counts as already in the 5K results; virtual and kids do not.
    expect(choices[0].event_ids.sort()).toEqual(["1115337", "1115338", "1249507"]);
  });

  it("keeps separate results separate", () => {
    const events: RsuEvent[] = [
      { event_id: "1", name: "Half Marathon", distance: "13.1 Miles", event_type: "running_race" },
      { event_id: "2", name: "5K run/walk", distance: "3.1 Miles", event_type: "running_race" },
      { event_id: "3", name: "Dora Double", distance: "16.2 Miles", event_type: "running_race" },
    ];
    const choices = buildDistanceChoices(events, [
      { id: "a", name: "Half Marathon Results", sort: 1, event_id: "1", alt_event_ids: [] },
      { id: "b", name: "5K Results", sort: 0, event_id: "2", alt_event_ids: [] },
      { id: "c", name: "Dora Double", sort: 2, event_id: "3", alt_event_ids: [] },
      { id: "d", name: "5K Awards", sort: 3, event_id: "2", alt_event_ids: [] },
    ]);
    expect(choices.map((c) => c.name)).toEqual(["5K", "Half Marathon", "Dora Double"]);
  });

  it("groups sign-up options by distance before any results exist", () => {
    const choices = buildDistanceChoices(turkeyTrot, []);
    expect(choices.map((c) => c.name)).toEqual(["5K Run/Walk - Chip Timed", "Virtual 5k", "Kids Trot -50-100 meters"]);
    expect(choices[0].event_id).toBe("1115337");
    expect(choices[0].event_ids).toHaveLength(3);
  });

  it("tidies result set names", () => {
    expect(cleanSetName("5K Run/Walk Overall Results")).toBe("5K Run/Walk");
    expect(cleanSetName("Half Marathon - Results")).toBe("Half Marathon");
    expect(cleanSetName("Dora Double")).toBe("Dora Double");
  });
});

describe("something else", () => {
  it("is accepted on its own", () => {
    expect(sanitizeChanges({ other: "  I was in the costume contest\nbut it says no " })).toEqual({
      other: "I was in the costume contest but it says no",
    });
  });
  it("still refuses an empty request", () => {
    expect(sanitizeChanges({ other: "   " })).toBeNull();
  });
});

describe("no dead ends", () => {
  it("accepts a real email and refuses a broken one", () => {
    expect(sanitizeEmail("  Pat@Example.com ")).toBe("pat@example.com");
    expect(sanitizeEmail("pat@example")).toBeNull();
    expect(sanitizeEmail("")).toBeNull();
  });
  it("labels every email to the reviewer by how far it was checked", () => {
    expect(updateLabel({ source: "runner", registrationId: null })).toBe("Unverified update");
    expect(updateLabel({ source: "crew", registrationId: null })).toBe("Unverified update");
    expect(updateLabel({ source: "runner", registrationId: "55" })).toBe("Verified update");
    expect(updateLabel({ source: "crew", registrationId: "55" })).toBe("Crew update");
  });
});
