import { describe, expect, it } from "vitest";
import { exportAgeGroupFile, scoringWithImportedAgeGroups } from "./age-group-file";
import {
  ageBandWarnings,
  CONTACT_TIMER_AGE_BAND,
  formatAwardListLine,
  formatAwardRule,
  formatAwardShort,
  mergeAgeBandsAcrossGenders,
  parseRaceScoring,
  summarizeRaceScoring,
  upgradeLegacyAward,
  type AwardRule,
} from "./race-scoring";

const overall: AwardRule = {
  title: "Overall",
  genders: ["male", "female"],
  minAge: null,
  maxAge: null,
  winners: { male: 3, female: 3 },
  basis: "gun",
};

describe("structured awards", () => {
  it("keeps winners and basis through a save round-trip", () => {
    const parsed = parseRaceScoring({ ageGroups: [], awards: [overall], notes: null });
    expect(parsed.awards[0]).toEqual(overall);
  });

  it("drops winner counts for genders the award doesn't include", () => {
    const parsed = parseRaceScoring({
      ageGroups: [],
      awards: [{ ...overall, genders: ["female"], winners: { male: 2, female: 5 } }],
      notes: null,
    });
    expect(parsed.awards[0].winners).toEqual({ female: 5 });
  });

  it("formats a shared count as Top N and uneven counts per gender", () => {
    expect(formatAwardListLine(overall)).toBe("Overall Top 3 · F/M · gun time");
    expect(formatAwardShort(overall)).toBe("Overall Top 3");
    const uneven: AwardRule = {
      ...overall,
      title: "Masters",
      minAge: 40,
      winners: { male: 1, female: 3 },
      basis: "chip",
    };
    expect(formatAwardListLine(uneven)).toBe("Masters (40 and over) · M 1 / F 3 · chip time");
    expect(formatAwardRule(uneven)).toBe("Masters (40 and over) · M 1 / F 3 · chip time");
    expect(formatAwardShort(uneven)).toBe("Masters (M 1 / F 3)");
  });

  it("leaves older text-only awards formatted as before", () => {
    const legacy: AwardRule = { title: "Overall Top 3", genders: ["male", "female"], minAge: null, maxAge: null };
    expect(formatAwardListLine(legacy)).toBe("Overall Top 3 · F/M");
  });
});

describe("upgradeLegacyAward", () => {
  it("pulls Top N, gun time and a repeated age range out of the title", () => {
    expect(
      upgradeLegacyAward({
        title: "Overall Top 10 (12 and Over, by Gun Time)",
        genders: ["male", "female"],
        minAge: 12,
        maxAge: null,
      }),
    ).toEqual({
      title: "Overall",
      genders: ["male", "female"],
      minAge: 12,
      maxAge: null,
      winners: { male: 10, female: 10 },
      basis: "gun",
    });
  });

  it("keeps other parenthetical detail and leaves plain titles alone", () => {
    expect(
      upgradeLegacyAward({ title: "Top 3 Doggie Duo (human + dog)", genders: ["combined"], minAge: null, maxAge: null }),
    ).toMatchObject({ title: "Doggie Duo (human + dog)", winners: { combined: 3 } });
    const plain: AwardRule = { title: "Costume contest", genders: ["combined"], minAge: null, maxAge: null };
    expect(upgradeLegacyAward(plain)).toBe(plain);
    expect(upgradeLegacyAward(overall)).toBe(overall);
  });
});

describe("age groups", () => {
  const split = [
    { genders: ["female" as const], minAge: 1, maxAge: 10, awardDepth: 3 },
    { genders: ["female" as const], minAge: 11, maxAge: 14, awardDepth: 3 },
    { genders: ["male" as const], minAge: 1, maxAge: 10, awardDepth: 3 },
    { genders: ["male" as const], minAge: 11, maxAge: 14, awardDepth: 1 },
    CONTACT_TIMER_AGE_BAND,
  ];

  it("merges bands that match except for gender", () => {
    expect(mergeAgeBandsAcrossGenders(split)).toEqual([
      { genders: ["male", "female"], minAge: 1, maxAge: 10, awardDepth: 3 },
      { genders: ["female"], minAge: 11, maxAge: 14, awardDepth: 3 },
      { genders: ["male"], minAge: 11, maxAge: 14, awardDepth: 1 },
      CONTACT_TIMER_AGE_BAND,
    ]);
  });

  it("imports merged and still exports one row per gender, F then M", () => {
    const scoring = scoringWithImportedAgeGroups(null, split);
    expect(scoring.ageGroups).toHaveLength(4);
    const file = exportAgeGroupFile([{ id: "r", name: "5K", scoring }]);
    expect(file.ageGroups["1"].map((row) => row.short_name)).toEqual([
      "F0110", "M0110", "F1114", "M1114", "0000",
    ]);
  });

  it("writes male + female + non-binary as three rows, not one combined row", () => {
    const file = exportAgeGroupFile([{
      id: "r",
      name: "5K",
      scoring: { ageGroups: [{ genders: ["male", "female", "non_binary"], minAge: 20, maxAge: 24, awardDepth: 3 }], awards: [], notes: null },
    }]);
    expect(file.ageGroups["1"].map((row) => row.short_name)).toEqual(["F2024", "M2024", "X2024", "0000"]);
  });

  it("warns about overlaps and skipped ages per gender", () => {
    expect(
      ageBandWarnings([
        { genders: ["male", "female"], minAge: 1, maxAge: 10, awardDepth: 3 },
        { genders: ["male", "female"], minAge: 10, maxAge: 14, awardDepth: 3 },
        { genders: ["female"], minAge: 20, maxAge: 24, awardDepth: 3 },
        CONTACT_TIMER_AGE_BAND,
      ]),
    ).toEqual([
      "Male: 10 and under overlaps 10–14",
      "Female: 10 and under overlaps 10–14",
      "Female: no age group for 15–19",
    ]);
  });

  it("summarizes structured awards with their counts", () => {
    expect(
      summarizeRaceScoring({ awards: [overall], ageGroups: mergeAgeBandsAcrossGenders(split), notes: null }),
    ).toBe("Overall Top 3 · 2 age groups");
  });
});
