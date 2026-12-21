import { gunzipSync } from "node:zlib";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { divisionsFromResults } from "./awards";
import { applyToRunSignup, changeAllowed, dobForAge, normalizeDob, parseTime, pickResultSet, readResultSet, setSharedSlotForTests } from "./runsignup";
import { isOwnOldFile, setBackupListerForTests, setBackupPutterForTests } from "./safeguards";

describe("dates and times", () => {
  it("reads RunSignup dates", () => {
    expect(normalizeDob("1990-03-07")).toBe("1990-03-07");
    expect(normalizeDob("3/7/1990")).toBe("1990-03-07");
    expect(normalizeDob("")).toBeUndefined();
  });
  it("moves the birth year by the age difference", () => {
    expect(dobForAge("1972-06-15", 54, 45)).toBe("1981-06-15");
    expect(dobForAge("1981-06-15", 45, 54)).toBe("1972-06-15");
    expect(dobForAge("2000-02-29", 26, 25)).toBe("2001-02-28");
    expect(dobForAge("2020-01-01", 6, 1)).toBe("2025-01-01");
    expect(dobForAge("2025-01-01", 1, -3 as number)).toBeNull();
    expect(dobForAge("bad", 30, 31)).toBeNull();
  });
  it("reads finish times", () => {
    expect(parseTime("17:23")).toBe(1043);
    expect(parseTime("1:02:03.5")).toBe(3723.5);
    expect(Number.isNaN(parseTime(""))).toBe(true);
  });
});

describe("readResultSet", () => {
  // Shape copied from a real RunSignup get-results reply.
  const set = {
    individual_result_set_id: 771166,
    individual_result_set_name: "5k Run/Walk Overall Results",
    results_headers: {
      result_id: "Result Id",
      place: "Place",
      bib: "Bib",
      "custom-field-681991": "Gender Place",
      "division-9321179-placement": "M 14-19",
      "division-9827007-placement": "M1419",
      "division-9827009-placement": "M3039",
    },
    results: [
      { place: 1, bib: 62, first_name: "A", last_name: "B", gender: "M", clock_time: "17:23", chip_time: "", age: 16, "division-9321179-placement": null, "division-9827007-placement": 1, "division-9827009-placement": null },
      { place: 2, bib: 84, first_name: "C", last_name: "D", gender: "M", clock_time: "20:18", chip_time: "", age: 35, "division-9827007-placement": null, "division-9827009-placement": 1 },
      { place: 3, bib: 232, first_name: "E", last_name: "F", gender: "M", clock_time: "20:52", chip_time: "", age: 39, "division-9827009-placement": 2 },
    ],
  };

  it("pulls out divisions and each finisher's places", () => {
    const parsed = readResultSet(set);
    expect(parsed.divisions).toEqual([
      { id: "9321179", name: "M 14-19" },
      { id: "9827007", name: "M1419" },
      { id: "9827009", name: "M3039" },
    ]);
    expect(parsed.rows[0]).toMatchObject({ bib: "62", age: 16, clock_seconds: 1043, placements: { "9827007": 1 } });
    expect(parsed.rows[2].placements).toEqual({ "9827009": 2 });
    const divisions = divisionsFromResults(parsed.divisions, parsed.rows);
    expect(divisions.map((d) => d.name)).toEqual(["M1419", "M3039"]);
  });

  it("picks the result set the bib is in", () => {
    const a = readResultSet(set);
    const b = readResultSet({ ...set, individual_result_set_id: 2, results: [{ bib: 900, gender: "F", age: 30, clock_time: "30:00" }] });
    expect(pickResultSet([a, b], "900")?.id).toBe("2");
    expect(pickResultSet([a, b], "1")?.id).toBe("771166");
    expect(pickResultSet([], "1")).toBeNull();
  });
});

describe("the only changes that can be sent", () => {
  it("allows participant edits and distance switches, nothing else", () => {
    expect(changeAllowed("POST", "/race/9/participants")).toBe(true);
    expect(changeAllowed("POST", "/race/9/switch-participant-events")).toBe(true);
    expect(changeAllowed("POST", "/race/9/results/delete")).toBe(false);
    expect(changeAllowed("POST", "/race/9/participants/delete")).toBe(false);
    expect(changeAllowed("GET", "/race/9/anything")).toBe(true);
  });
});

describe("applyToRunSignup against a fake RunSignup", () => {
  type State = { registration_id: number; event_id: number; bib_num: string; age: number; user: { first_name: string; last_name: string; gender: string; email: string; dob?: string } };
  let state: State;
  let others: State[];
  let posts: Array<{ path: string; participant?: Record<string, unknown> }>;
  let puts: Record<string, Buffer>;
  const env = { ...process.env };

  beforeEach(() => {
    state = { registration_id: 55, event_id: 2, bib_num: "101", age: 54, user: { first_name: "Bob", last_name: "Smith", gender: "F", email: "b@example.com", dob: "1972-06-15" } };
    others = [];
    posts = [];
    puts = {};
    process.env.RUNSIGNUP_API_KEY = "k";
    process.env.RUNSIGNUP_API_SECRET = "s";
    process.env.RESULTS_UPDATES_RSU_WRITE = "on";
    process.env.RUNSIGNUP_BACKUP_BLOB_STORE_ID = "store_test";
    delete process.env.RUNSIGNUP_BACKUP_BLOB_TOKEN;
    setSharedSlotForTests(null);
    setBackupPutterForTests(async (path, body) => {
      puts[path] = Buffer.isBuffer(body) ? body : Buffer.from(body);
    });
    // What is already in the backup store: whatever this test has saved so far.
    setBackupListerForTests(async (prefix) =>
      Object.keys(puts)
        .filter((k) => k.startsWith(prefix))
        .map((k) => ({ pathname: k, url: `https://store.test/${k}`, uploadedAt: new Date() })),
    );
    vi.stubGlobal("fetch", async (url: string | URL, init: RequestInit = {}) => {
      const u = new URL(String(url));
      const json = (o: unknown) => new Response(JSON.stringify(o), { status: 200 });
      if ((init.method || "GET") === "POST") {
        const req = JSON.parse(new URLSearchParams(String(init.body)).get("request")!);
        const p = req.participants?.[0];
        posts.push({ path: u.pathname, participant: p });
        if (p?.user?.gender) state.user.gender = p.user.gender;
        if (p?.bib_num !== undefined) state.bib_num = String(p.bib_num);
        if (p?.user?.dob) {
          state.user.dob = p.user.dob;
          state.age = 2026 - Number(String(p.user.dob).slice(0, 4));
        }
        // Like RunSignup: a bare age is ignored when there is a date of birth.
        if (p?.age && !state.user.dob) state.age = p.age;
        return json({ participants: [{ registration_id: 55 }] });
      }
      if (u.pathname === "/rest/race/9") return json({ race: { name: "Test 5K", timezone: "America/New_York", events: [{ event_id: 2, name: "5K" }] } });
      if (u.pathname === "/rest/race/9/participants") {
        const page = Number(u.searchParams.get("page") || 1);
        return json([{ event: { event_id: 2 }, participants: page > 1 ? [] : [structuredClone(state), ...others] }]);
      }
      return json({});
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    process.env = { ...env };
  });

  it("backs up first, writes, reads back, logs", async () => {
    const out = await applyToRunSignup("9", "55", { gender: "M" }, "2");
    expect(out.ok).toBe(true);
    const keys = Object.keys(puts);
    const gz = keys.find((k) => k.endsWith(".json.gz"))!;
    expect(gz).toMatch(/^backups\/race-9\/\d{4}-\d{2}-\d{2}\/\d{6}_results_update_[0-9a-f]{6}\.json\.gz$/);
    const doc = JSON.parse(gunzipSync(puts[gz]).toString());
    expect(doc.format).toBe("runsignup-race-backup/v1");
    expect(doc.participants[0].user.gender).toBe("F");
    expect(keys.some((k) => k.startsWith("changes/"))).toBe(true);
    expect(posts.map((p) => p.path)).toEqual(["/rest/race/9/participants"]);
  });

  it("assigns a bib and reads it back", async () => {
    state.bib_num = "";
    const out = await applyToRunSignup("9", "55", { bib: "202" }, "2");
    expect(posts[0].participant).toMatchObject({ registration_id: 55, bib_num: 202 });
    expect(out.ok).toBe(true);
    expect(out.message).toMatch(/bib/);
    expect(state.bib_num).toBe("202");
  });

  it("never hands out a bib someone else already has", async () => {
    state.bib_num = "";
    others = [{ registration_id: 77, event_id: 2, bib_num: "202", age: 30, user: { first_name: "Jo", last_name: "Kim", gender: "M", email: "j@example.com" } }];
    const out = await applyToRunSignup("9", "55", { bib: "202" }, "2");
    expect(out.ok).toBe(false);
    expect(out.message).toMatch(/already assigned/);
    expect(posts).toEqual([]);
  });

  it("turns an age fix into a birth-year fix so it sticks", async () => {
    const out = await applyToRunSignup("9", "55", { age: 45 }, "2");
    expect(posts[0].participant).toMatchObject({ registration_id: 55, user: { dob: "1981-06-15" } });
    expect(posts[0].participant).not.toHaveProperty("age");
    expect(out.ok).toBe(true);
    expect(state.age).toBe(45);
  });

  it("sends a plain age when there is no date of birth", async () => {
    delete state.user.dob;
    const out = await applyToRunSignup("9", "55", { age: 45 }, "2");
    expect(posts[0].participant).toMatchObject({ age: 45 });
    expect(out.ok).toBe(true);
  });

  it("keeps the date of birth out of the change log", async () => {
    await applyToRunSignup("9", "55", { age: 45 }, "2");
    const log = Object.keys(puts).find((k) => k.startsWith("changes/"))!;
    const text = puts[log].toString();
    expect(text).not.toMatch(/1972|1981|example\.com/);
  });

  it("takes the full backup once a day, then saves only the person's own record before each later change", async () => {
    await applyToRunSignup("9", "55", { gender: "M" }, "2");
    const fullAfterFirst = Object.keys(puts).filter((k) => k.endsWith(".json.gz"));
    expect(fullAfterFirst).toHaveLength(1);
    const out = await applyToRunSignup("9", "55", { gender: "X" }, "2");
    expect(out.ok).toBe(true);
    // Still one full backup; two participant records and two change-log entries.
    expect(Object.keys(puts).filter((k) => k.endsWith(".json.gz"))).toHaveLength(1);
    const records = Object.keys(puts).filter((k) => k.startsWith("participant-history/"));
    expect(records).toHaveLength(2);
    expect(Object.keys(puts).filter((k) => k.startsWith("changes/"))).toHaveLength(2);
    expect(out.backup_file).toBe(fullAfterFirst[0]);
    expect(out.message).toMatch(/record was saved first/);
  });

  it("the person's record holds them exactly as they stood before the change", async () => {
    await applyToRunSignup("9", "55", { gender: "M" }, "2");
    const file = Object.keys(puts).find((k) => k.startsWith("participant-history/"))!;
    expect(file).toMatch(/^participant-history\/race-9\/\d{4}-\d{2}-\d{2}\/\d{6}_results_update_[0-9a-f]{6}_reg-55_before\.json$/);
    const doc = JSON.parse(puts[file].toString());
    expect(doc.registration_id).toBe(55);
    expect(doc.participant.user.gender).toBe("F");
    expect(doc.participant.user.dob).toBe("1972-06-15");
    expect(doc.full_backup_of_the_day).toMatch(/\.json\.gz$/);
  });

  it("a full backup the connector took today counts as the day's backup", async () => {
    const day = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
    puts[`backups/race-9/${day}/070000_edit_participant_abc123.json.gz`] = Buffer.from("x");
    const out = await applyToRunSignup("9", "55", { gender: "M" }, "2");
    expect(out.ok).toBe(true);
    expect(Object.keys(puts).filter((k) => k.endsWith(".json.gz"))).toHaveLength(1);
    expect(out.backup_file).toContain("070000_edit_participant_abc123");
  });

  it("yesterday's backup does not count: a new day gets a new full backup", async () => {
    puts["backups/race-9/2001-01-01/070000_results_update_abc123.json.gz"] = Buffer.from("x");
    await applyToRunSignup("9", "55", { gender: "M" }, "2");
    expect(Object.keys(puts).filter((k) => k.endsWith(".json.gz"))).toHaveLength(2);
  });

  it("if the backup store can't be listed, it takes a fresh full backup to be safe", async () => {
    setBackupListerForTests(async () => {
      throw new Error("list down");
    });
    const out = await applyToRunSignup("9", "55", { gender: "M" }, "2");
    expect(out.ok).toBe(true);
    expect(Object.keys(puts).filter((k) => k.endsWith(".json.gz"))).toHaveLength(1);
  });

  it("sends nothing when the person's own record can't be saved, even with today's full backup in place", async () => {
    await applyToRunSignup("9", "55", { gender: "M" }, "2");
    posts = [];
    const saved = { ...puts };
    setBackupPutterForTests(async (path) => {
      if (path.startsWith("participant-history/")) throw new Error("store down");
    });
    setBackupListerForTests(async (prefix) =>
      Object.keys(saved)
        .filter((k) => k.startsWith(prefix))
        .map((k) => ({ pathname: k, url: `https://store.test/${k}`, uploadedAt: new Date() })),
    );
    await expect(applyToRunSignup("9", "55", { gender: "X" }, "2")).rejects.toThrow(/backup failed/);
    expect(posts).toEqual([]);
  });

  it("clean-up only ever picks files this site wrote, and only old ones", () => {
    const old = new Date("2026-01-01");
    const cutoff = new Date("2026-06-01");
    expect(isOwnOldFile("backups/race-9/2026-01-01/070000_results_update_abc123.json.gz", old, cutoff)).toBe(true);
    expect(isOwnOldFile("participant-history/race-9/2026-01-01/070000_results_update_abc123_reg-5_before.json", old, cutoff)).toBe(true);
    expect(isOwnOldFile("changes/race-9/2026-01-01/070000_results_update_abc123.json", old, cutoff)).toBe(true);
    // The race-day connector's own backups are never picked, however old.
    expect(isOwnOldFile("backups/race-9/2026-01-01/070000_edit_participant_abc123.json.gz", old, cutoff)).toBe(false);
    expect(isOwnOldFile("backups/race-9/2026-01-01/070000_backup_now_abc123.json.gz", old, cutoff)).toBe(false);
    // Recent files stay.
    expect(isOwnOldFile("backups/race-9/2026-07-01/070000_results_update_abc123.json.gz", new Date("2026-07-01"), cutoff)).toBe(false);
    // Anything outside the three folders stays.
    expect(isOwnOldFile("other/070000_results_update_abc123.json", old, cutoff)).toBe(false);
  });

  it("sends nothing when the backup fails", async () => {
    setBackupPutterForTests(async () => {
      throw new Error("store down");
    });
    await expect(applyToRunSignup("9", "55", { gender: "M" }, "2")).rejects.toThrow(/backup failed/);
    expect(posts).toEqual([]);
  });

  it("refuses to write when backup storage isn't set up", async () => {
    delete process.env.RUNSIGNUP_BACKUP_BLOB_STORE_ID;
    const out = await applyToRunSignup("9", "55", { gender: "M" }, "2");
    expect(out.ok).toBe(false);
    expect(posts).toEqual([]);
  });

  it("reports a field RunSignup didn't change", async () => {
    const out = await applyToRunSignup("9", "55", { last_name: "Jones" }, "2");
    expect(out.ok).toBe(false);
    expect(out.not_changed).toContain("last name");
  });
});
