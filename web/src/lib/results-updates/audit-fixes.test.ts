import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { changesAwardCategory, assessImpact, type CrmScoring } from "./awards";
import { onlyRealChanges, updateLabel } from "./engine";
import { allowHitShared, setSharedLimitStoreForTests, sharedCount } from "./rate-limit";
import { pickMatch } from "./runsignup";
import { missingFields, missingRowVerdict, movesRow } from "./verify";
import type { ParticipantRecord, ResultRow } from "./types";

const person = (id: string, first: string, last: string, bib: string, email?: string): ParticipantRecord => ({
  registration_id: id,
  event_id: "1",
  bib,
  first_name: first,
  last_name: last,
  gender: "F",
  age: 40,
  email,
});

describe("a bib number alone is not enough for a runner", () => {
  const holder = person("1", "Ann", "Lee", "50", "ann@example.com");
  const strict = { requireNameOrEmail: true };

  it("a stranger typing someone's bib with a made-up name gets no match, so no confirmation link is sent", () => {
    const result = pickMatch({ bib: "50", first_name: "Qq", last_name: "Zz" }, [holder], [], "stranger@example.com", strict);
    expect(result.match).toBeNull();
  });
  it("a bib with no name at all gets no match", () => {
    expect(pickMatch({ bib: "50" }, [holder], [], "stranger@example.com", strict).match).toBeNull();
  });
  it("the right last name is enough (a misspelled first name is the usual fix)", () => {
    expect(pickMatch({ bib: "50", first_name: "Anne", last_name: "Lee" }, [holder], [], "x@example.com", strict).match).toBe(holder);
  });
  it("the right first name is enough (a changed last name)", () => {
    expect(pickMatch({ bib: "50", first_name: "ann", last_name: "Lee-Jones" }, [holder], [], null, strict).match).toBe(holder);
  });
  it("the registration's own email is enough even when the name on file is badly wrong", () => {
    expect(pickMatch({ bib: "50", first_name: "Qq", last_name: "Zz" }, [holder], [], "ANN@example.com", strict).match).toBe(holder);
  });
  it("crew are not held to this: a bib still finds its holder", () => {
    expect(pickMatch({ bib: "50", first_name: "Qq", last_name: "Zz" }, [holder], [], null).match).toBe(holder);
  });
  it("a name match with no bib on file still works for runners", () => {
    const nobib = person("2", "Bo", "Ray", "");
    const result = pickMatch({ bib: "77", first_name: "Bo", last_name: "Ray" }, [], [nobib], "bo@example.com", strict);
    expect(result.match).toBe(nobib);
  });
});

describe("labels never call an unconfirmed request verified", () => {
  it("matched but never confirmed is Unconfirmed", () => {
    expect(updateLabel({ source: "runner", registrationId: "9", confirmedAt: null })).toBe("Unconfirmed update");
  });
  it("crew requests need no confirmation", () => {
    expect(updateLabel({ source: "crew", registrationId: "9", confirmedAt: null })).toBe("Crew update");
  });
});

describe("a fix that only changes capital letters is a real change", () => {
  const onFile = person("1", "JOHN", "SMITH", "5");
  it("keeps JOHN SMITH to John Smith", () => {
    expect(onlyRealChanges({ first_name: "John", last_name: "Smith" }, onFile)).toEqual({ first_name: "John", last_name: "Smith" });
  });
  it("still drops a name that is exactly what is on file", () => {
    expect(onlyRealChanges({ first_name: "JOHN", last_name: " SMITH " }, onFile)).toEqual({});
  });
});

describe("age or gender change before a posted result", () => {
  const crm: CrmScoring = {
    ageGroups: [
      { genders: ["male", "female"], minAge: 1, maxAge: 19, awardDepth: 3 },
      { genders: ["male", "female"], minAge: 20, maxAge: 29, awardDepth: 3 },
      { genders: ["male", "female"], minAge: 30, maxAge: 39, awardDepth: 3 },
      { genders: ["male", "female"], minAge: 40, maxAge: 99, awardDepth: 3 },
    ],
    awards: [{ title: "Overall", genders: ["male", "female"] }, { title: "Masters", genders: ["male", "female"], minAge: 40 }],
  };
  it("39 to 40 crosses into masters and a new age group: a person must look", () => {
    expect(changesAwardCategory({ age: 39, gender: "F" }, { age: 40 }, crm)).toBe(true);
  });
  it("33 to 34 stays in the same age group: fine to apply", () => {
    expect(changesAwardCategory({ age: 33, gender: "F" }, { age: 34 }, crm)).toBe(false);
  });
  it("any gender change moves categories", () => {
    expect(changesAwardCategory({ age: 33, gender: "F" }, { gender: "M" }, crm)).toBe(true);
  });
  it("re-stating the same gender is not a move", () => {
    expect(changesAwardCategory({ age: 33, gender: "F" }, { gender: "F" }, crm)).toBe(false);
  });
  it("with no scoring setup it can't tell, which callers treat as needing review", () => {
    expect(changesAwardCategory({ age: 33, gender: "F" }, { age: 34 }, null)).toBeNull();
    expect(changesAwardCategory({ age: 33, gender: "F" }, { age: 34 }, {})).toBeNull();
  });
  it("with no age on file it can't tell", () => {
    expect(changesAwardCategory({ age: null, gender: "F" }, { age: 34 }, crm)).toBeNull();
  });
  it("a name-only change is never a move", () => {
    expect(changesAwardCategory({ age: 33, gender: "F" }, { first_name: "Jo" }, crm)).toBe(false);
  });
  it("the award check says whether the person has a posted result", () => {
    const rows: ResultRow[] = [{ bib: "5", first_name: "A", last_name: "B", gender: "F", age: 41, chip_seconds: 1, clock_seconds: 1, placements: {} }];
    const base = { rows, divisions: [], source: "none" as const, resultsPosted: true };
    expect(assessImpact({ ...base, bib: "5", changes: { first_name: "X" } }).finisher).toBe(true);
    expect(assessImpact({ ...base, bib: "6", changes: { age: 30 } }).finisher).toBe(false);
    expect(assessImpact({ ...base, bib: "6", changes: { age: 30 } }).affects_awards).toBe(false);
  });
});

describe("checking that a bib or distance change shows in the posted results", () => {
  const FIVE_MIN = 5 * 60 * 1000;
  it("a bib or distance change moves the person's row; a name change does not", () => {
    expect(movesRow({ bib: "9" })).toBe(true);
    expect(movesRow({ event_id: "2" })).toBe(true);
    expect(movesRow({ first_name: "A", age: 3 })).toBe(false);
  });
  it("in the first five minutes a missing row means keep looking, not give up", () => {
    expect(missingRowVerdict({ moves: true, ageMs: 30_000, stillInOldPlace: null })).toBe("wait");
    expect(missingRowVerdict({ moves: true, ageMs: FIVE_MIN - 1, stillInOldPlace: null })).toBe("wait");
  });
  it("after five minutes, still posted under the old bib or distance is a problem to report", () => {
    expect(missingRowVerdict({ moves: true, ageMs: FIVE_MIN, stillInOldPlace: true })).toBe("stale");
  });
  it("after five minutes, in neither place means they simply have no posted result", () => {
    expect(missingRowVerdict({ moves: true, ageMs: FIVE_MIN, stillInOldPlace: false })).toBe("not_in_results");
  });
  it("other changes keep the old rule", () => {
    expect(missingRowVerdict({ moves: false, ageMs: 0, stillInOldPlace: null })).toBe("not_in_results");
  });
  it("a result under the new bib that still carries someone else's name is not done yet", () => {
    const row: ResultRow = { bib: "9", first_name: "Unknown", last_name: "Runner", gender: "F", age: 30, chip_seconds: 1, clock_seconds: 1, placements: {} };
    expect(missingFields({ bib: "9" }, row, { first: "Ann", last: "Lee" })).toHaveLength(1);
    expect(missingFields({ bib: "9" }, { ...row, first_name: "ann", last_name: "LEE" }, { first: "Ann", last: "Lee" })).toEqual([]);
  });
});

describe("the limit shared across every copy of the site", () => {
  let store: Map<string, unknown>;
  beforeEach(() => {
    store = new Map();
    setSharedLimitStoreForTests(() => ({
      get: async (k: string) => store.get(k),
      set: async (k: string, v: unknown) => void store.set(k, v),
    }));
  });
  afterEach(() => setSharedLimitStoreForTests(null));

  it("allows up to the limit, then refuses", async () => {
    const key = `t-${Math.random()}`;
    expect(await allowHitShared(key, 2, 60_000)).toBe(true);
    expect(await allowHitShared(key, 2, 60_000)).toBe(true);
    expect(await allowHitShared(key, 2, 60_000)).toBe(false);
    expect(await sharedCount(key)).toBe(2);
  });
  it("counts hits made by another copy of the site", async () => {
    const key = `t-${Math.random()}`;
    store.set(`results-updates:limit:${key}`, { n: 5, resetAt: Date.now() + 60_000 });
    expect(await allowHitShared(key, 5, 60_000)).toBe(false);
  });
  it("starts again once the window has passed", async () => {
    const key = `t-${Math.random()}`;
    store.set(`results-updates:limit:${key}`, { n: 5, resetAt: Date.now() - 1 });
    expect(await allowHitShared(key, 5, 60_000)).toBe(true);
  });
  it("never refuses a real person because the shared store is down", async () => {
    setSharedLimitStoreForTests(() => ({
      get: async () => {
        throw new Error("down");
      },
      set: async () => undefined,
    }));
    expect(await allowHitShared(`t-${Math.random()}`, 1, 60_000)).toBe(true);
  });
});
