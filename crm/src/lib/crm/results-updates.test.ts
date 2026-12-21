import { describe, expect, it, vi } from "vitest";
import type { Pool } from "pg";
import {
  actionsForStatus,
  decisionNotice,
  describeUpdate,
  parseUpdateTab,
  raceUpdateState,
  readEditedChanges,
  recordAndRunDecision,
} from "./results-updates";

function form(values: Record<string, string>) {
  return { get: (name: string) => values[name] ?? null };
}

describe("results updates (CRM side)", () => {
  it("falls back to the needs-you tab", () => {
    expect(parseUpdateTab("races")).toBe("races");
    expect(parseUpdateTab("nope")).toBe("needs_you");
    expect(parseUpdateTab(undefined)).toBe("needs_you");
  });

  it("describes a change as before → after", () => {
    expect(describeUpdate({ age: 45, gender: "M" }, { age: 54, gender: "F" })).toEqual(["Age: 54 → 45", "Gender: F → M"]);
    expect(describeUpdate({ last_name: "Smith" }, { first_name: "Ann", last_name: "Smyth" })).toEqual(["Name: Ann Smyth → Ann Smith"]);
  });

  it("offers only the buttons a status allows", () => {
    expect(actionsForStatus("needs_review")).toEqual(["approve", "reject", "request_info"]);
    expect(actionsForStatus("approved")).toEqual(["mark_applied", "request_info"]);
    expect(actionsForStatus("apply_failed")).toEqual(["retry_apply", "mark_applied", "request_info"]);
    expect(actionsForStatus("applied")).toEqual([]);
    expect(actionsForStatus("applying")).toEqual([]);
  });

  it("says why a race is not taking updates", () => {
    expect(raceUpdateState({ provider: "runsignup", providerRaceId: "6301", paused: false }).open).toBe(true);
    expect(raceUpdateState({ provider: "runsignup", providerRaceId: "6301", paused: true })).toEqual({ open: false, label: "Paused" });
    expect(raceUpdateState({ provider: "race_roster", providerRaceId: null, paused: false }).open).toBe(false);
    expect(raceUpdateState({ provider: null, providerRaceId: null, paused: false }).open).toBe(false);
  });

  it("keeps only values that were really edited", () => {
    expect(readEditedChanges(form({ age: "45" }), { age: 45 })).toBeNull();
    expect(readEditedChanges(form({ age: "46" }), { age: 45 })).toEqual({ age: 46 });
    expect(readEditedChanges(form({ age: "46", gender: "F" }), { age: 45 })).toEqual({ age: 46 });
    expect(() => readEditedChanges(form({ age: "400" }), { age: 45 })).toThrow();
    expect(() => readEditedChanges(form({ gender: "Q" }), { gender: "M" })).toThrow();
  });

  it("records the decision, then asks the website to run it", async () => {
    const query = vi.fn().mockResolvedValue({ rows: [{ id: "a1" }] });
    const fetchImpl = vi.fn().mockResolvedValue(new Response(JSON.stringify({ ok: true, status: "applied" }), { status: 200 }));
    const result = await recordAndRunDecision(
      { query } as unknown as Pool,
      { requestId: "r1", action: "approve", actor: "Michelle", finalChanges: { age: 46 } },
      fetchImpl as unknown as typeof fetch,
    );
    expect(result).toEqual({ ran: true, ok: true, status: "applied", error: null });
    expect(query.mock.calls[0][1]).toEqual(["r1", "approve", JSON.stringify({ final_changes: { age: 46 } }), "Michelle"]);
    expect(String(fetchImpl.mock.calls[0][0])).toMatch(/\/api\/updates\/actions\/run$/);
    expect(JSON.parse(fetchImpl.mock.calls[0][1].body)).toEqual({ id: "a1" });
  });

  it("still counts as saved when the website can't be reached", async () => {
    const query = vi.fn().mockResolvedValue({ rows: [{ id: "a1" }] });
    const fetchImpl = vi.fn().mockRejectedValue(new Error("offline"));
    const result = await recordAndRunDecision(
      { query } as unknown as Pool,
      { requestId: "r1", action: "reject", actor: "Michelle" },
      fetchImpl as unknown as typeof fetch,
    );
    expect(result.ran).toBe(false);
    expect(decisionNotice("reject", result)).toMatch(/within about ten minutes/);
  });

  it("explains the outcome in plain words", () => {
    expect(decisionNotice("approve", { ran: true, ok: true, status: "applied", error: null })).toMatch(/written to RunSignup/);
    expect(decisionNotice("approve", { ran: true, ok: true, status: "approved", error: null })).toMatch(/by hand/);
    expect(decisionNotice("approve", { ran: true, ok: false, status: null, error: "Already handled." })).toMatch(/Already handled/);
  });
});

describe("history by race", () => {
  it("groups updates under their race, keeping the order they came in", async () => {
    const { groupByRace } = await import("./results-updates");
    const rows = [
      { occurrenceId: "a", raceName: "Mount Dora", id: 1 },
      { occurrenceId: "b", raceName: "Daytona", id: 2 },
      { occurrenceId: "a", raceName: "Mount Dora", id: 3 },
    ];
    const groups = groupByRace(rows);
    expect(groups.map((g) => g.raceName)).toEqual(["Mount Dora", "Daytona"]);
    expect(groups[0].rows.map((r) => r.id)).toEqual([1, 3]);
  });
});
