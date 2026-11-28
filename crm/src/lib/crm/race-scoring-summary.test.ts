import { describe, expect, it } from "vitest";
import {
  CONTACT_TIMER_AGE_BAND,
  summarizeRaceScoring,
  type RaceScoring,
} from "./race-scoring";

describe("summarizeRaceScoring", () => {
  it("is empty when nothing is set", () => {
    expect(
      summarizeRaceScoring({ ageGroups: [CONTACT_TIMER_AGE_BAND], awards: [], notes: null }),
    ).toBe("");
  });

  it("lists award titles, counts age ranges once across genders, and a shared depth", () => {
    const scoring: RaceScoring = {
      awards: [
        { title: "Overall", genders: ["male", "female"], minAge: null, maxAge: null },
        { title: "Masters", genders: ["male", "female"], minAge: 40, maxAge: null },
        { title: "Overall", genders: ["non_binary"], minAge: null, maxAge: null },
      ],
      ageGroups: [
        CONTACT_TIMER_AGE_BAND,
        { genders: ["male"], minAge: 1, maxAge: 14, awardDepth: 3 },
        { genders: ["female"], minAge: 1, maxAge: 14, awardDepth: 3 },
        { genders: ["male", "female"], minAge: 15, maxAge: 19, awardDepth: 3 },
      ],
      notes: null,
    };
    expect(summarizeRaceScoring(scoring)).toBe("Overall, Masters · 2 age groups · top 3");
  });

  it("drops the depth when age groups differ", () => {
    expect(
      summarizeRaceScoring({
        awards: [],
        ageGroups: [
          { genders: ["male"], minAge: 1, maxAge: 14, awardDepth: 3 },
          { genders: ["male"], minAge: 15, maxAge: 19, awardDepth: 1 },
        ],
        notes: null,
      }),
    ).toBe("2 age groups");
  });
});
