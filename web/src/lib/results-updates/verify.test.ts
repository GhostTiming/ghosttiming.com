import { describe, expect, it } from "vitest";
import { missingFields, nextCheckAfter } from "./verify";
import type { ResultRow } from "./types";

const row: ResultRow = { bib: "5", first_name: "Ann", last_name: "Lee", gender: "F", age: 41, chip_seconds: 1, clock_seconds: 1, placements: {} };

describe("missingFields", () => {
  it("is null when the person isn't in the results", () => {
    expect(missingFields({ age: 41 }, undefined)).toBeNull();
  });
  it("lists what still shows the old value", () => {
    expect(missingFields({ age: 41, gender: "F" }, row)).toEqual([]);
    expect(missingFields({ age: 40, last_name: "LEE" }, row)).toEqual(["age"]);
  });
});

describe("nextCheckAfter", () => {
  const applied = new Date("2026-12-20T12:00:00Z");
  const at = (min: number) => new Date(applied.getTime() + min * 60_000);
  const gap = (now: Date, alerted: boolean) => (nextCheckAfter(applied, now, alerted).getTime() - now.getTime()) / 60_000;

  it("checks every minute until the alert", () => {
    expect(gap(at(2), false)).toBe(1);
  });
  it("backs off after the alert, up to six hours", () => {
    expect(gap(at(5), true)).toBe(10);
    expect(gap(at(40), true)).toBe(40);
    expect(gap(at(60 * 24), true)).toBe(360);
  });
});

describe("findResultRow", () => {
  const rows: ResultRow[] = [row, { ...row, bib: "", first_name: "Bo", last_name: "Kim" }, { ...row, bib: "9", first_name: "Sam", last_name: "Roe" }, { ...row, bib: "10", first_name: "Sam", last_name: "Roe" }];
  it("finds by bib", async () => {
    const { findResultRow } = await import("./verify");
    expect(findResultRow(rows, "5", { first: "", last: "" })?.first_name).toBe("Ann");
  });
  it("falls back to name when there is no bib, only on a single match", async () => {
    const { findResultRow } = await import("./verify");
    expect(findResultRow(rows, "", { first: "bo", last: "KIM" })?.last_name).toBe("Kim");
    expect(findResultRow(rows, "", { first: "Sam", last: "Roe" })).toBeUndefined();
    expect(findResultRow(rows, "", { first: "", last: "Kim" })).toBeUndefined();
  });
});
