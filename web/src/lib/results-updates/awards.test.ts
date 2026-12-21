import { describe, expect, it } from "vitest";
import { assessImpact, belongs, divisionsFromCrm, divisionsFromResults, parseDivisionName, type CrmScoring } from "./awards";
import type { ResultRow } from "./types";

function row(bib: number, gender: string, age: number, clock: number, placements: Record<string, number> = {}, chip = clock): ResultRow {
  return { bib: String(bib), first_name: `F${bib}`, last_name: `L${bib}`, gender, age, chip_seconds: chip, clock_seconds: clock, placements };
}

describe("parseDivisionName", () => {
  it.each([
    ["M1419", "age", "M", 14, 19],
    ["F0107", "age", "F", 1, 7],
    ["M7099", "age", "M", 70, null],
    ["F 30-39", "age", "F", 30, 39],
    ["M 50-99", "age", "M", 50, null],
    ["Male 70+", "age", "M", 70, null],
    ["Female 12 & Under", "age", "F", 0, 12],
    ["Women 60 and over", "age", "F", 60, null],
    ["X 20-29", "age", "X", 20, 29],
    ["0000", "age", null, 0, 0],
  ])("%s", (name, kind, gender, min, max) => {
    expect(parseDivisionName(name)).toMatchObject({ kind, gender, minAge: min, maxAge: max });
  });

  it.each([
    ["All Male", "M", null],
    ["All Female", "F", null],
    ["Top 3 Overall Female", "F", null],
    ["Overall Male 2026", "M", null],
    ["Masters Female", "F", 40],
    ["Grand Masters Male", "M", 50],
    ["Masters Male 45+", "M", 45],
    ["Clydesdale", null, null],
  ])("%s is not an age group", (name, gender, min) => {
    expect(parseDivisionName(name)).toMatchObject({ kind: "open", gender, minAge: min });
  });
});

describe("belongs", () => {
  it("checks gender and age range", () => {
    const d = { gender: "F" as const, minAge: 30, maxAge: 39, kind: "age" as const };
    expect(belongs(d, "F", 35)).toBe(true);
    expect(belongs(d, "F", 40)).toBe(false);
    expect(belongs(d, "M", 35)).toBe(false);
    expect(belongs(d, "F", null)).toBe(false);
  });
});

/** Age groups only, like a real race posted from RaceDay Scoring with unused old divisions attached. */
function ageGroupRace() {
  const defs = [
    { id: "1", name: "M 14-19" }, // old, unused
    { id: "10", name: "M1419" },
    { id: "11", name: "M2029" },
    { id: "12", name: "M3039" },
    { id: "20", name: "F2029" },
    { id: "21", name: "F3039" },
    { id: "99", name: "0000" },
  ];
  const rows = [
    row(1, "M", 16, 1000, { "10": 1 }),
    row(2, "M", 35, 1100, { "12": 1 }),
    row(3, "M", 39, 1150, { "12": 2 }),
    row(4, "M", 31, 1200, { "12": 3 }),
    row(5, "M", 33, 1300, { "12": 4 }),
    row(6, "M", 25, 1250, { "11": 1 }),
    row(7, "M", 22, 1400, { "11": 2 }),
    row(8, "M", 28, 1500, { "11": 3 }),
    row(9, "M", 29, 1600, { "11": 4 }),
    row(10, "F", 34, 1350, { "21": 1 }),
    row(11, "F", 27, 1450, { "20": 1 }),
  ];
  return { defs, rows, divisions: divisionsFromResults(defs, rows) };
}

describe("divisionsFromResults", () => {
  it("keeps only divisions with finishers and reads their ranges", () => {
    const { divisions } = ageGroupRace();
    expect(divisions.map((d) => d.name)).toEqual(["M1419", "M2029", "M3039", "F2029", "F3039"]);
    expect(divisions.find((d) => d.name === "M3039")).toMatchObject({ kind: "age", gender: "M", minAge: 30, maxAge: 39, depth: 3, finishers: 4 });
  });

  it("takes award depth from the CRM when it has the same age group", () => {
    const { defs, rows } = ageGroupRace();
    const crm: CrmScoring = { ageGroups: [{ genders: ["male", "female"], minAge: 30, maxAge: 39, awardDepth: 1 }] };
    const divisions = divisionsFromResults(defs, rows, crm);
    expect(divisions.find((d) => d.name === "M3039")?.depth).toBe(1);
    expect(divisions.find((d) => d.name === "M2029")?.depth).toBe(3);
  });

  it("treats a short list that doesn't hold everyone as winners only", () => {
    const defs = [{ id: "50", name: "Overall Female" }, { id: "51", name: "All Male" }];
    const rows = [
      row(1, "F", 30, 1000, { "50": 1 }),
      row(2, "F", 31, 1100, { "50": 2 }),
      row(3, "F", 32, 1200),
      row(4, "M", 30, 900, { "51": 1 }),
      row(5, "M", 31, 950, { "51": 2 }),
    ];
    const divisions = divisionsFromResults(defs, rows);
    expect(divisions.find((d) => d.id === "50")).toMatchObject({ kind: "open", depth: 2 });
    expect(divisions.find((d) => d.id === "51")).toMatchObject({ kind: "open", depth: 3 });
  });
});

describe("assessImpact with posted divisions", () => {
  const check = (bib: string, changes: Parameters<typeof assessImpact>[0]["changes"]) => {
    const { rows, divisions } = ageGroupRace();
    return assessImpact({ rows, divisions, source: "posted_results", bib, changes, resultsPosted: true });
  };

  it("name only never needs review", () => {
    expect(check("2", { first_name: "Robert" }).affects_awards).toBe(false);
  });

  it("distance and division always need review", () => {
    expect(check("5", { event_id: "77" }).affects_awards).toBe(true);
    expect(check("5", { division: "Clydesdale" }).affects_awards).toBe(true);
  });

  it("an age fix inside the same age group goes straight through", () => {
    const r = check("2", { age: 36 });
    expect(r.affects_awards).toBe(false);
    expect(r.categories).toContain("M3039");
  });

  it("a winner leaving their age group needs review", () => {
    const r = check("2", { age: 29 });
    expect(r.affects_awards).toBe(true);
    expect(r.reasons.join(" ")).toMatch(/1st in M3039/);
  });

  it("a non-winner moving into a winning place needs review", () => {
    // Bib 5 is 4th in M3039 with 1300; in M2029 that beats 1400 → 2nd.
    const r = check("5", { age: 29 });
    expect(r.affects_awards).toBe(true);
    expect(r.reasons.join(" ")).toMatch(/2nd in M2029/);
  });

  it("a non-winner moving to a non-winning place goes straight through", () => {
    // Bib 9 is 4th in M2029 with 1600; in M3039 that is 5th.
    expect(check("9", { age: 30 }).affects_awards).toBe(false);
  });

  it("moving into an age group nobody has finished in needs review", () => {
    const r = check("9", { age: 45 });
    expect(r.affects_awards).toBe(true);
    expect(r.reasons.join(" ")).toMatch(/would win it/);
  });

  it("a gender fix that lands in a winning place needs review", () => {
    // Bib 9 (M, 29, 1600) as F 20-29: only bib 11 (1450) is there → 2nd.
    const r = check("9", { gender: "F" });
    expect(r.affects_awards).toBe(true);
    expect(r.reasons.join(" ")).toMatch(/2nd in F2029/);
  });

  it("someone without a posted result can't move an award", () => {
    expect(check("999", { age: 12, gender: "F" }).affects_awards).toBe(false);
  });
});

describe("overall winners kept out of age groups", () => {
  const defs = [
    { id: "50", name: "Overall Male" },
    { id: "12", name: "M3039" },
    { id: "13", name: "M4049" },
  ];
  const rows = () => [
    row(1, "M", 35, 900, { "50": 1 }),
    row(2, "M", 41, 950, { "50": 2 }),
    row(3, "M", 36, 1000, { "12": 1 }),
    row(4, "M", 37, 1100, { "12": 2 }),
    row(5, "M", 38, 1200, { "12": 3 }),
    row(6, "M", 42, 1300, { "13": 1 }),
    row(7, "M", 39, 1400, { "12": 4 }),
  ];

  it("an overall winner's age fix doesn't touch the age groups", () => {
    const r0 = rows();
    const divisions = divisionsFromResults(defs, r0);
    expect(divisions.find((d) => d.id === "50")?.depth).toBe(2);
    const r = assessImpact({ rows: r0, divisions, source: "posted_results", bib: "1", changes: { age: 44 }, resultsPosted: true });
    expect(r.affects_awards).toBe(false);
  });

  it("someone fast enough for the overall list after a gender fix needs review", () => {
    const defs2 = [...defs, { id: "51", name: "Overall Female" }, { id: "22", name: "F3039" }];
    const r0 = [...rows(), row(8, "F", 33, 1250, { "51": 1 }), row(9, "F", 34, 1500, { "22": 1 })];
    const divisions = divisionsFromResults(defs2, r0);
    // Bib 7 (1400) as a woman: slower than the one overall winner (depth 1) but 1st in F3039.
    const r = assessImpact({ rows: r0, divisions, source: "posted_results", bib: "7", changes: { gender: "F" }, resultsPosted: true });
    expect(r.affects_awards).toBe(true);
    expect(r.reasons.join(" ")).toMatch(/1st in F3039/);
  });
});

describe("falling back to the CRM's scoring", () => {
  const crm: CrmScoring = {
    awards: [{ title: "Overall", genders: ["male", "female"], minAge: null, maxAge: null, winners: { male: 1, female: 1 }, basis: "gun" }],
    ageGroups: [
      { genders: ["male", "female"], minAge: 1, maxAge: 29, awardDepth: 2 },
      { genders: ["male", "female"], minAge: 30, maxAge: 99, awardDepth: 2 },
      { genders: ["combined"], minAge: 0, maxAge: 0, awardDepth: null },
    ],
  };
  const base = [row(1, "M", 25, 900), row(2, "M", 26, 1000), row(3, "M", 27, 1100), row(4, "M", 28, 1200), row(5, "M", 35, 1150), row(6, "M", 36, 1300)];

  it("builds overall and age groups, overall winner excluded", () => {
    const { divisions, rows } = divisionsFromCrm(base, crm);
    expect(divisions.map((d) => d.name)).toEqual(["Overall Male", "Overall Female", "M 29 & under", "F 29 & under", "M 30+", "F 30+"]);
    const first = rows.find((r) => r.bib === "1")!;
    expect(Object.keys(first.placements)).toEqual(["crm:award:0:M"]);
    expect(rows.find((r) => r.bib === "2")!.placements["crm:age:0:M"]).toBe(1);
  });

  it("flags a move into a winning place", () => {
    const { divisions, rows } = divisionsFromCrm(base, crm);
    // Bib 4 is 3rd in M 0-29 (depth 2). At 30+ their 1200 is 2nd.
    const r = assessImpact({ rows, divisions, source: "crm_scoring", bib: "4", changes: { age: 31 }, resultsPosted: true });
    expect(r.affects_awards).toBe(true);
  });

  it("passes a move that changes nothing", () => {
    const { divisions, rows } = divisionsFromCrm(base, crm);
    const r = assessImpact({ rows, divisions, source: "crm_scoring", bib: "4", changes: { age: 22 }, resultsPosted: true });
    expect(r.affects_awards).toBe(false);
  });
});

describe("no award categories anywhere", () => {
  it("sends a finisher's age change to review", () => {
    const rows = [row(1, "M", 25, 900)];
    const r = assessImpact({ rows, divisions: [], source: "none", bib: "1", changes: { age: 31 }, resultsPosted: true });
    expect(r.affects_awards).toBe(true);
  });
  it("lets a non-finisher through", () => {
    const r = assessImpact({ rows: [], divisions: [], source: "none", bib: "1", changes: { age: 31 }, resultsPosted: false });
    expect(r.affects_awards).toBe(false);
  });
});
