import { backupsConfigured, findTodaysBackup, logChange, saveBackup, saveParticipantRecord, type RaceSnapshot } from "./safeguards";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import type { LookupKey, ParticipantRecord, RequestedChanges, ResultRow } from "./types";

/**
 * RunSignup access for results updates.
 *
 * Reading participants needs the race-level API key (RUNSIGNUP_API_KEY and
 * RUNSIGNUP_API_SECRET); caller registration (RUNSIGNUP_API_REG_TOKEN and
 * RUNSIGNUP_API_REG_SECRET) is added to every call when set, as RunSignup
 * requires from January 1, 2027. These are the same names the results-status
 * page uses.
 *
 * Writing is off unless RESULTS_UPDATES_RSU_WRITE is "on" and the backup
 * store is configured (see safeguards.ts). While it is off, approved changes
 * wait on the review page as an apply list. Every write follows the race-day
 * connector's rules: full backup first, allow-listed changes only, read back
 * afterwards, change-log entry.
 *
 * RunSignup allows two calls at once for the whole account. Calls from here go
 * one at a time, and each takes one of the two shared rows in
 * pipeline.rsu_api_request_slots (the count getrunvibes.com, Run Vibes Sync and
 * the race-day connector use), so everything together stays at two. Race day
 * comes first: if the shared count can't be reached or stays full for a few
 * seconds, the call goes ahead anyway.
 */

const BASE = "https://runsignup.com/rest";
const TIMEOUT_MS = 25_000;

export class RunSignupError extends Error {
  constructor(
    message: string,
    readonly setup = false,
  ) {
    super(message);
    this.name = "RunSignupError";
  }
}

let tail: Promise<unknown> = Promise.resolve();
function oneAtATime<T>(task: () => Promise<T>): Promise<T> {
  const result = tail.then(task, task);
  tail = result.then(
    () => undefined,
    () => undefined,
  );
  return result;
}

const SLOT_WAIT_MS = 4000;
const SLOT_LEASE_MS = 30_000;
const SLOT_POLL_MS = 150;

type SlotQuery = (kind: "acquire" | "release", token: string, slotId?: number) => Promise<number | null>;

const defaultSlotQuery: SlotQuery = async (kind, token, slotId) => {
  if (kind === "release") {
    await db.execute(sql`UPDATE pipeline.rsu_api_request_slots
      SET lease_token = NULL, lease_until = NULL, updated_at = now()
      WHERE slot_id = ${slotId} AND lease_token = ${token}`);
    return null;
  }
  const result = await db.execute(sql`UPDATE pipeline.rsu_api_request_slots
    SET lease_token = ${token}, lease_until = now() + make_interval(secs => ${SLOT_LEASE_MS / 1000}), updated_at = now()
    WHERE slot_id = (
      SELECT slot_id FROM pipeline.rsu_api_request_slots
      WHERE lease_until IS NULL OR lease_until < now()
      ORDER BY slot_id
      FOR UPDATE SKIP LOCKED
      LIMIT 1
    )
    RETURNING slot_id`);
  const row = result.rows[0];
  return row ? Number(row.slot_id) : null;
};

let slotQuery: SlotQuery | null = defaultSlotQuery;
/** Tests only: replace or switch off the shared RunSignup call count. */
export function setSharedSlotForTests(fn: SlotQuery | null) {
  slotQuery = fn;
}

/** Hold one shared slot while `task` runs. Never blocks a call for long, never fails one. */
async function withSharedSlot<T>(task: () => Promise<T>): Promise<T> {
  const query = slotQuery;
  if (!query) return task();
  const token = `gt-web-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  let slotId: number | null = null;
  try {
    const deadline = Date.now() + SLOT_WAIT_MS;
    for (;;) {
      slotId = await query("acquire", token);
      if (slotId !== null || Date.now() >= deadline) break;
      await new Promise((r) => setTimeout(r, SLOT_POLL_MS));
    }
  } catch {
    slotId = null;
  }
  try {
    return await task();
  } finally {
    if (slotId !== null) {
      try {
        await query("release", token, slotId);
      } catch {
        // The lease expires on its own.
      }
    }
  }
}

function creds() {
  const apiKey = (process.env.RUNSIGNUP_API_KEY || "").trim();
  const apiSecret = (process.env.RUNSIGNUP_API_SECRET || "").trim();
  // The CRM project calls the same token RUNSIGNUP_API_REG.
  const regToken = (process.env.RUNSIGNUP_API_REG_TOKEN || process.env.RUNSIGNUP_API_REG || "").trim();
  const regSecret = (process.env.RUNSIGNUP_API_REG_SECRET || "").trim();
  if (!apiKey || !apiSecret) {
    throw new RunSignupError(
      "RunSignup is not connected for results updates. Set RUNSIGNUP_API_KEY and RUNSIGNUP_API_SECRET in Vercel.",
      true,
    );
  }
  return { apiKey, apiSecret, regToken, regSecret };
}

export function runsignupReadConfigured(): boolean {
  try {
    creds();
    return true;
  } catch {
    return false;
  }
}

export function runsignupWriteEnabled(): boolean {
  return (
    runsignupReadConfigured() &&
    backupsConfigured() &&
    (process.env.RESULTS_UPDATES_RSU_WRITE || "").trim().toLowerCase() === "on"
  );
}

// SAFETY POLICY (same as the race-day connector): the only changes this site can
// ever send to RunSignup. Anything else is refused here, in code.
const POST_ALLOWED = [/^\/race\/\d+\/participants$/, /^\/race\/\d+\/switch-participant-events$/];
export function changeAllowed(method: "GET" | "POST", path: string): boolean {
  return method === "GET" || POST_ALLOWED.some((re) => re.test(path));
}

type Query = Record<string, string | number | undefined>;

async function call<T>(method: "GET" | "POST", path: string, query: Query = {}, form?: Record<string, string>): Promise<T> {
  if (!changeAllowed(method, path)) {
    throw new RunSignupError(`Blocked by safety policy: ${method} ${path} is not an allowed change.`);
  }
  const c = creds();
  const url = new URL(BASE + path);
  for (const [k, v] of Object.entries(query)) {
    if (v !== undefined && v !== "") url.searchParams.set(k, String(v));
  }
  url.searchParams.set("format", "json");
  url.searchParams.set("rsu_api_key", c.apiKey);
  const headers: Record<string, string> = { Accept: "application/json", "X-RSU-API-SECRET": c.apiSecret };
  if (c.regToken && c.regSecret) {
    url.searchParams.set("rsu_api_reg", c.regToken);
    headers["X-RSU-API-REG-SECRET"] = c.regSecret;
  }
  let body: string | undefined;
  if (form) {
    body = new URLSearchParams(form).toString();
    headers["Content-Type"] = "application/x-www-form-urlencoded";
  }
  const { status, text } = await oneAtATime(() =>
    withSharedSlot(async () => {
      try {
        const res = await fetch(url, { method, headers, body, cache: "no-store", signal: AbortSignal.timeout(TIMEOUT_MS) });
        return { status: res.status, text: await res.text() };
      } catch (err) {
        const why = err instanceof Error && err.name === "TimeoutError" ? "timed out" : "network error";
        throw new RunSignupError(`Could not reach RunSignup (${why}).`);
      }
    }),
  );
  let data: unknown;
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    throw new RunSignupError(`RunSignup returned a non-JSON response (HTTP ${status}).`);
  }
  const error = (data as { error?: { error_msg?: string } | string })?.error;
  if (error) {
    throw new RunSignupError(`RunSignup: ${typeof error === "string" ? error : error.error_msg || "unknown error"}`);
  }
  if (status >= 400) throw new RunSignupError(`RunSignup HTTP ${status}.`);
  return data as T;
}

export type RsuEvent = { event_id: string; name: string; distance?: string; event_type?: string };

type RsuRace = {
  name?: string;
  next_date?: string;
  timezone?: string;
  events?: Array<{ event_id: number; name: string; start_time?: string; distance?: string | null; event_type?: string | null }>;
};

/** The race and its current events (this year's, like the connector). */
export async function getRace(raceId: string): Promise<{ name: string; timezone?: string; next_date?: string; events: RsuEvent[]; raw: RsuRace }> {
  const path = `/race/${encodeURIComponent(raceId)}`;
  let race = (await call<{ race?: RsuRace }>("GET", path, { most_recent_events_only: "T" })).race ?? {};
  if (!race.events?.length) race = (await call<{ race?: RsuRace }>("GET", path)).race ?? {};
  return {
    name: String(race.name ?? `Race ${raceId}`),
    timezone: race.timezone,
    next_date: race.next_date,
    events: (race.events ?? []).map((e) => ({
      event_id: String(e.event_id),
      name: String(e.name),
      distance: e.distance ? String(e.distance) : undefined,
      event_type: e.event_type ? String(e.event_type) : undefined,
    })),
    raw: race,
  };
}

/**
 * One choice in the form's "which results should you be in?" list. Sign-up
 * options that are scored together (5K, 5K no swag, 5K youth) are one choice,
 * so nobody can use the form to hop between sign-up options.
 */
export type DistanceChoice = {
  /** The RunSignup event a person is moved into when they pick this. */
  event_id: string;
  name: string;
  /** Every sign-up option already counted in these results. */
  event_ids: string[];
};

export type ResultSetLink = { id: string; name: string; sort: number; event_id: string; alt_event_ids: string[] };

/** "5K Run/Walk Overall Results" -> "5K Run/Walk". */
export function cleanSetName(name: string): string {
  return name
    .replace(/\s*[-:|]?\s*(overall\s+)?results?\s*$/i, "")
    .replace(/\s*[-:|]\s*$/, "")
    .trim();
}

const sameCourse = (a: RsuEvent, b: RsuEvent) =>
  Boolean(a.distance) && a.distance === b.distance && (a.event_type ?? "") === (b.event_type ?? "");

/**
 * Work out the choices. With result sets: one choice per result set, and a
 * sign-up option that no result set names joins the one with the same distance
 * (when there is exactly one). Before any result set exists: sign-up options
 * of the same distance and type are one choice. Exported for tests.
 */
export function buildDistanceChoices(events: RsuEvent[], sets: ResultSetLink[]): DistanceChoice[] {
  const byId = new Map(events.map((e) => [e.event_id, e]));
  const choices: DistanceChoice[] = [];
  const claimed = new Set<string>();
  if (sets.length) {
    for (const set of [...sets].sort((a, b) => a.sort - b.sort)) {
      const primary = byId.get(set.event_id);
      if (!primary) continue;
      const members = [set.event_id, ...set.alt_event_ids].filter((id, i, all) => byId.has(id) && all.indexOf(id) === i);
      // A second result set over the same sign-up options (e.g. an awards list) is not another choice.
      if (members.some((id) => claimed.has(id))) continue;
      members.forEach((id) => claimed.add(id));
      choices.push({ event_id: set.event_id, name: cleanSetName(set.name) || primary.name, event_ids: members });
    }
    for (const event of events) {
      if (claimed.has(event.event_id)) continue;
      const homes = choices.filter((c) => sameCourse(byId.get(c.event_id)!, event));
      if (homes.length === 1) homes[0].event_ids.push(event.event_id);
    }
    return choices;
  }
  for (const event of events) {
    const home = choices.find((c) => sameCourse(byId.get(c.event_id)!, event));
    if (!home) {
      choices.push({ event_id: event.event_id, name: event.name, event_ids: [event.event_id] });
      continue;
    }
    home.event_ids.push(event.event_id);
    // The plainest name stands for the group ("5K Run/Walk - Chip Timed", not "... NO SWAG").
    if (event.name.length < home.name.length) {
      home.event_id = event.event_id;
      home.name = event.name;
    }
  }
  return choices;
}

const choiceCache = new Map<string, { at: number; choices: DistanceChoice[] }>();
const CHOICE_TTL_MS = 5 * 60 * 1000;

/** The race's result sets as form choices (kept for five minutes). */
export async function getDistanceChoices(raceId: string): Promise<DistanceChoice[]> {
  const hit = choiceCache.get(raceId);
  if (hit && Date.now() - hit.at < CHOICE_TTL_MS) return hit.choices;
  const { events } = await getRace(raceId);
  const sets: ResultSetLink[] = [];
  for (const event of events) {
    const data = await call<{
      individual_results_sets?: Array<{
        individual_result_set_id?: number;
        individual_result_set_name?: string;
        sort_order?: number;
        alt_event_ids?: Array<number | string>;
      }>;
    }>("GET", `/race/${encodeURIComponent(raceId)}/results/get-result-sets`, { event_id: event.event_id });
    for (const raw of data.individual_results_sets ?? []) {
      sets.push({
        id: String(raw.individual_result_set_id ?? ""),
        name: String(raw.individual_result_set_name ?? ""),
        sort: Number(raw.sort_order ?? 0),
        event_id: event.event_id,
        alt_event_ids: (raw.alt_event_ids ?? []).map(String),
      });
    }
  }
  const choices = buildDistanceChoices(events, sets);
  choiceCache.set(raceId, { at: Date.now(), choices });
  return choices;
}

type RsuParticipant = {
  registration_id: number;
  event_id?: number;
  bib_num?: string | number | null;
  age?: number | string | null;
  user?: { first_name?: string; last_name?: string; gender?: string; email?: string; dob?: string };
};

/** RunSignup dates come as YYYY-MM-DD or MM/DD/YYYY. */
export function normalizeDob(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const v = value.trim();
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(v);
  if (m) return `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}`;
  m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(v);
  if (m) return `${m[3]}-${m[1].padStart(2, "0")}-${m[2].padStart(2, "0")}`;
  return undefined;
}

/**
 * RunSignup works a person's age out from their date of birth, so an age fix
 * on someone who has a date of birth only sticks if the birth year moves.
 * Keeps the month and day, shifts the year by the difference in age.
 */
export function dobForAge(dob: string, currentAge: number, newAge: number): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dob);
  if (!m || !Number.isInteger(currentAge) || !Number.isInteger(newAge)) return null;
  const year = Number(m[1]) + (currentAge - newAge);
  if (year < 1900 || year > new Date().getUTCFullYear()) return null;
  let day = m[3];
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  if (m[2] === "02" && day === "29" && !leap) day = "28";
  return `${year}-${m[2]}-${day}`;
}

function flatten(data: unknown): RsuParticipant[] {
  const groups = Array.isArray(data)
    ? data
    : data && typeof data === "object" && Array.isArray((data as { participants?: unknown }).participants)
      ? [data]
      : data && typeof data === "object"
        ? Object.values(data)
        : [];
  const out: RsuParticipant[] = [];
  for (const g of groups as Array<{ event?: { event_id?: number }; participants?: RsuParticipant[] }>) {
    if (!g || typeof g !== "object") continue;
    for (const p of g.participants ?? []) out.push({ ...p, event_id: p.event_id ?? g.event?.event_id });
  }
  return out;
}

function toRecord(p: RsuParticipant, events: Map<string, string>): ParticipantRecord {
  const age = p.age === null || p.age === undefined || p.age === "" ? null : Number(p.age);
  const eventId = String(p.event_id ?? "");
  return {
    registration_id: String(p.registration_id),
    event_id: eventId,
    event_name: events.get(eventId),
    bib: p.bib_num === null || p.bib_num === undefined ? "" : String(p.bib_num),
    first_name: String(p.user?.first_name ?? ""),
    last_name: String(p.user?.last_name ?? ""),
    gender: String(p.user?.gender ?? ""),
    age: Number.isFinite(age) ? age : null,
    dob: normalizeDob(p.user?.dob),
    email: p.user?.email ? String(p.user.email) : undefined,
  };
}

function norm(s: string) {
  return s.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();
}

/** Every participant in the race with this bib, or (when no bib is given) this exact first + last name. */
export async function findParticipants(raceId: string, key: LookupKey): Promise<ParticipantRecord[]> {
  const race = await getRace(raceId);
  if (!race.events.length) return [];
  const events = new Map(race.events.map((e) => [e.event_id, e.name]));
  const query: Query = {
    event_id: race.events.map((e) => e.event_id).join(","),
    supports_nb: "T",
    results_per_page: 25,
  };
  const first = key.first_name ?? "";
  const last = key.last_name ?? "";
  if (key.bib) query.search_bib = key.bib;
  else if (first && last) {
    query.search_first_name = first;
    query.search_last_name = last;
  } else return [];
  const list = flatten(await call("GET", `/race/${encodeURIComponent(raceId)}/participants`, query)).map((p) =>
    toRecord(p, events),
  );
  // RunSignup's search is a "contains" search: keep exact matches only.
  if (key.bib) return list.filter((p) => p.bib === key.bib);
  return list.filter((p) => norm(p.first_name) === norm(first) && norm(p.last_name) === norm(last));
}

export type MatchResult =
  | { match: ParticipantRecord; how: "bib" | "name" }
  | { match: null; reason: string };

/**
 * Decide who a request is about from what was typed. Exported for tests.
 *
 * - The bib finds one person → that person, unless the name typed belongs to a
 *   different registration (someone wearing another runner's bib): that goes
 *   to a person to sort out.
 * - The bib finds nobody (not assigned yet) → the name decides. Two people
 *   with the same name are told apart by the email typed.
 */
export function pickMatch(
  key: LookupKey,
  byBib: ParticipantRecord[],
  byName: ParticipantRecord[],
  email?: string | null,
  /** Runners: a bib by itself is not enough. The first or last name, or the email typed, must also fit the registration. */
  opts: { requireNameOrEmail?: boolean } = {},
): MatchResult {
  const said = [key.bib ? `bib ${key.bib}` : "", key.first_name && key.last_name ? `the name ${key.first_name} ${key.last_name}` : ""]
    .filter(Boolean)
    .join(" or ");
  let named = byName;
  if (named.length > 1 && email) {
    const mine = named.filter((p) => p.email && norm(p.email) === norm(email));
    if (mine.length === 1) named = mine;
  }
  if (byBib.length === 1) {
    const holder = byBib[0];
    const other = named.find((p) => p.registration_id !== holder.registration_id);
    const holderNamed = named.some((p) => p.registration_id === holder.registration_id);
    if (other && !holderNamed) {
      return { match: null, reason: `Bib ${key.bib} is on file for someone else, and the name ${key.first_name} ${key.last_name} matches a different registration.` };
    }
    if (opts.requireNameOrEmail) {
      // Anyone can read a bib number off a results page. Before a confirmation link goes to that
      // bib's registration, something else typed has to fit it too.
      const nameFits =
        (key.first_name ? norm(holder.first_name) === norm(key.first_name) : false) ||
        (key.last_name ? norm(holder.last_name) === norm(key.last_name) : false);
      const emailFits = Boolean(email && holder.email && norm(holder.email) === norm(email));
      if (!nameFits && !emailFits) {
        return { match: null, reason: `Bib ${key.bib} is on file, but neither the name nor the email that was typed fits that registration, so no confirmation link was sent.` };
      }
    }
    return { match: holder, how: "bib" };
  }
  if (byBib.length > 1) return { match: null, reason: `More than one registration has bib ${key.bib}.` };
  if (named.length === 1) return { match: named[0], how: "name" };
  if (named.length > 1) return { match: null, reason: `More than one registration matches the name ${key.first_name} ${key.last_name}.` };
  return { match: null, reason: `No registration matches ${said || "what was entered"}.` };
}

/** Look the person up by bib and by name, then decide. */
export async function matchParticipant(
  raceId: string,
  key: LookupKey,
  email?: string | null,
  opts: { requireNameOrEmail?: boolean } = {},
): Promise<MatchResult> {
  const byBib = key.bib ? await findParticipants(raceId, { bib: key.bib }) : [];
  const byName = key.first_name && key.last_name ? await findParticipants(raceId, { first_name: key.first_name, last_name: key.last_name }) : [];
  return pickMatch(key, byBib, byName, email, opts);
}

/** "1:02:03.4", "25:31", "25:31.20" → seconds. */
export function parseTime(value: unknown): number {
  if (typeof value !== "string" || !value.trim()) return NaN;
  const parts = value.trim().split(":").map(Number);
  if (parts.some((n) => !Number.isFinite(n))) return NaN;
  return parts.reduce((acc, n) => acc * 60 + n, 0);
}

type RsuResult = Record<string, unknown>;

type RsuResultSet = {
  individual_result_set_id?: number;
  individual_result_set_name?: string;
  results_headers?: Record<string, string>;
  results?: RsuResult[];
};

/** One posted result set: its finishers and the division columns RaceDay Scoring posted with it. */
export type PostedResultSet = {
  id: string;
  name: string;
  /** Division columns (award categories) as posted: id and name. */
  divisions: Array<{ id: string; name: string }>;
  rows: ResultRow[];
};

const DIVISION_KEY = /^division-(\d+)-placement$/;

/** Turn one page of a RunSignup result set into rows. Exported for tests. */
export function readResultSet(set: RsuResultSet): PostedResultSet {
  const divisions: PostedResultSet["divisions"] = [];
  for (const [key, label] of Object.entries(set.results_headers ?? {})) {
    const m = DIVISION_KEY.exec(key);
    if (m) divisions.push({ id: m[1], name: String(label ?? "") });
  }
  const rows: ResultRow[] = [];
  for (const r of set.results ?? []) {
    const bib = r.bib === undefined || r.bib === null ? "" : String(r.bib);
    if (!bib) continue;
    const age = r.age === null || r.age === undefined || r.age === "" ? null : Number(r.age);
    const placements: Record<string, number> = {};
    for (const [key, value] of Object.entries(r)) {
      const m = DIVISION_KEY.exec(key);
      if (!m || value === null || value === undefined || value === "") continue;
      const place = Number(value);
      if (Number.isInteger(place) && place > 0) placements[m[1]] = place;
    }
    rows.push({
      bib,
      first_name: String(r.first_name ?? ""),
      last_name: String(r.last_name ?? ""),
      gender: String(r.gender ?? ""),
      age: Number.isFinite(age) ? age : null,
      chip_seconds: parseTime(r.chip_time),
      clock_seconds: parseTime(r.clock_time),
      placements,
    });
  }
  return {
    id: String(set.individual_result_set_id ?? ""),
    name: String(set.individual_result_set_name ?? ""),
    divisions,
    rows,
  };
}

/**
 * Everything posted for one distance: every result set, every finisher, with
 * division places. An empty list means no results are posted yet.
 */
export async function getPostedResults(raceId: string, eventId: string): Promise<PostedResultSet[]> {
  const sets = new Map<string, PostedResultSet>();
  const per = 1000;
  for (let page = 1; page <= 20; page += 1) {
    const data = await call<{ individual_results_sets?: RsuResultSet[] }>(
      "GET",
      `/race/${encodeURIComponent(raceId)}/results/get-results`,
      { event_id: eventId, supports_nb: "T", results_per_page: per, page },
    );
    const batch = data.individual_results_sets ?? [];
    if (!batch.length) break;
    let more = false;
    for (const raw of batch) {
      const set = readResultSet(raw);
      const have = sets.get(set.id);
      if (!have) sets.set(set.id, set);
      else have.rows.push(...set.rows);
      if ((raw.results ?? []).length >= per) more = true;
    }
    if (!more) break;
  }
  return [...sets.values()];
}

/**
 * Posted results for the distance a person signed up for. A sign-up option
 * scored inside another one's results (5K no swag inside the 5K) has none of
 * its own, so look in the results it is counted in.
 */
export async function getPostedResultsFor(raceId: string, eventId: string): Promise<PostedResultSet[]> {
  const sets = await getPostedResults(raceId, eventId);
  if (sets.length) return sets;
  const home = (await getDistanceChoices(raceId).catch(() => [])).find((c) => c.event_ids.includes(eventId));
  return home && home.event_id !== eventId ? getPostedResults(raceId, home.event_id) : sets;
}

/** The result set a bib is in; otherwise the first (main) one. */
export function pickResultSet(sets: PostedResultSet[], bib: string | null): PostedResultSet | null {
  if (!sets.length) return null;
  if (bib) {
    const hit = sets.find((s) => s.rows.some((r) => r.bib === bib));
    if (hit) return hit;
  }
  return sets[0];
}

/** Every participant in every current event, for the pre-change backup. */
async function snapshotRace(raceId: string): Promise<RaceSnapshot> {
  const race = await getRace(raceId);
  if (!race.raw.events?.length) throw new RunSignupError(`Race ${raceId} has no events visible to this account.`);
  const all = new Map<string, Record<string, unknown>>();
  const events: RaceSnapshot["events"] = [];
  for (const ev of race.raw.events) {
    let count = 0;
    for (let page = 1; ; page += 1) {
      if (page > 400) throw new RunSignupError(`Too many pages for event ${ev.event_id}.`);
      const list = flatten(
        await call("GET", `/race/${encodeURIComponent(raceId)}/participants`, {
          event_id: ev.event_id,
          supports_nb: "T",
          page,
          results_per_page: 500,
          include_questions: "T",
          sort: "registration_id ASC",
        }),
      );
      let added = 0;
      for (const p of list) {
        const k = String(p.registration_id);
        if (!all.has(k)) {
          all.set(k, p as unknown as Record<string, unknown>);
          added += 1;
          count += 1;
        }
      }
      if (list.length === 0 || added === 0) break;
    }
    events.push({ event_id: ev.event_id, name: ev.name, start_time: ev.start_time, participant_count: count });
  }
  return {
    race: { race_id: raceId, name: race.name, next_date: race.next_date, timezone: race.timezone },
    events,
    participants: [...all.values()],
  };
}

async function getByRegistrationId(raceId: string, regId: string): Promise<ParticipantRecord | null> {
  const race = await getRace(raceId);
  const names = new Map(race.events.map((e) => [e.event_id, e.name]));
  const n = Number(regId);
  const list = flatten(
    await call("GET", `/race/${encodeURIComponent(raceId)}/participants`, {
      event_id: race.events.map((e) => e.event_id).join(","),
      supports_nb: "T",
      results_per_page: 10,
      after_registration_id: n - 1,
      before_registration_id: n + 1,
    }),
  ).filter((p) => Number(p.registration_id) === n);
  return list[0] ? toRecord(list[0], names) : null;
}

/** One registration exactly as RunSignup returns it (with its questions), for the before-change record. */
async function getRawRegistration(raceId: string, regId: string): Promise<{ raw: Record<string, unknown> | null; timezone?: string }> {
  const race = await getRace(raceId);
  const n = Number(regId);
  const list = flatten(
    await call("GET", `/race/${encodeURIComponent(raceId)}/participants`, {
      event_id: race.events.map((e) => e.event_id).join(","),
      supports_nb: "T",
      results_per_page: 10,
      include_questions: "T",
      after_registration_id: n - 1,
      before_registration_id: n + 1,
    }),
  ).filter((p) => Number(p.registration_id) === n);
  return { raw: (list[0] as unknown as Record<string, unknown>) ?? null, timezone: race.timezone };
}

export type ApplyOutcome = {
  ok: boolean;
  message: string;
  manual?: string[];
  backup_file?: string;
  participants_backed_up?: number;
  new_registration_id?: string;
  not_changed?: string[];
  warning?: string;
};

function publicView(p: ParticipantRecord | null) {
  if (!p) return null;
  // Email and date of birth stay out of logs and stored results.
  const { email: _email, dob: _dob, ...rest } = p;
  void _email;
  void _dob;
  return rest;
}

/**
 * Write approved changes to RunSignup, following the race-day connector's rules:
 * full participant backup first (nothing is sent if it fails), then the
 * participant update (name/age/gender) and/or distance switch (bib and chip
 * carry over), then read the registration back and log the change beside the
 * backup. Division has no general API: it is left for a manual fix.
 */
export async function applyToRunSignup(
  raceId: string,
  registrationId: string,
  changes: RequestedChanges,
  currentEventId: string,
): Promise<ApplyOutcome> {
  if (!runsignupWriteEnabled()) {
    return { ok: false, message: "Direct RunSignup writes are switched off." };
  }
  const manual: string[] = [];
  const done: string[] = [];
  const user: Record<string, string> = {};
  if (changes.first_name !== undefined) user.first_name = changes.first_name;
  if (changes.last_name !== undefined) user.last_name = changes.last_name;
  if (changes.gender !== undefined) user.gender = changes.gender;
  const participant: Record<string, unknown> = { registration_id: Number(registrationId) };
  if (Object.keys(user).length) participant.user = user;
  if (changes.bib !== undefined) participant.bib_num = /^\d+$/.test(changes.bib) ? Number(changes.bib) : changes.bib;
  const wantsAge = changes.age !== undefined;
  const wantsEdit = wantsAge || Object.keys(participant).length > 1;
  const wantsSwitch = changes.event_id !== undefined && changes.event_id !== currentEventId;
  if (changes.division !== undefined) manual.push(`Division → ${changes.division}`);
  if (changes.finish_time !== undefined) manual.push(`Finish time → ${changes.finish_time} (fix it in scoring)`);
  if (changes.other !== undefined) manual.push(`Something else: ${changes.other}`);
  if (!wantsEdit && !wantsSwitch) {
    return { ok: true, message: "Nothing to write to RunSignup.", manual: manual.length ? manual : undefined };
  }

  const before = await getByRegistrationId(raceId, registrationId);
  if (!before) throw new RunSignupError(`Registration ${registrationId} was not found in RunSignup.`);
  if (changes.bib !== undefined && before.bib !== changes.bib) {
    // Same rule as the race-day connector: never hand out a bib someone else already holds.
    const holders = (await findParticipants(raceId, { bib: changes.bib })).filter((p) => p.registration_id !== registrationId);
    if (holders.length) {
      return { ok: false, message: `Bib ${changes.bib} is already assigned to another registration, so nothing was written. Sort out who has which bib, then enter it by hand.` };
    }
  }
  if (wantsAge) {
    // RunSignup derives age from date of birth: move the birth year when there is one.
    const newDob = before.dob && before.age !== null ? dobForAge(before.dob, before.age, changes.age!) : null;
    if (newDob) user.dob = newDob;
    else participant.age = changes.age;
    if (Object.keys(user).length) participant.user = user;
  }
  // What was asked for, without the date of birth.
  const asked = { ...changes, new_event_id: wantsSwitch ? changes.event_id : undefined, event_id: undefined };
  const summary = `reg ${registrationId}: ${JSON.stringify(asked)}`;
  // Two safeguards, and nothing is sent unless both are in place (each throws BackupError if it can't be saved):
  // 1. a full backup of the race from today: the first change of the day takes it, later ones reuse it;
  // 2. this one registration, in full, exactly as it stands right now.
  const current = await getRawRegistration(raceId, registrationId);
  if (!current.raw) throw new RunSignupError(`Registration ${registrationId} was not found in RunSignup.`);
  const backup = (await findTodaysBackup(raceId, current.timezone)) ?? (await saveBackup(await snapshotRace(raceId), summary));
  const record = await saveParticipantRecord(raceId, current.timezone, registrationId, current.raw, summary, backup.file);

  let regId = registrationId;
  if (wantsEdit) {
    await call("POST", `/race/${encodeURIComponent(raceId)}/participants`, {}, {
      event_id: currentEventId,
      restrict_potential_dup: "F",
      request_format: "json",
      request: JSON.stringify({ participants: [participant] }),
    });
    if (wantsAge || participant.user) done.push("name/age/gender");
    if (changes.bib !== undefined) done.push("bib");
  }
  if (wantsSwitch) {
    let resp: { participants?: Array<{ registration_id?: number }> };
    try {
      resp = await call<{ participants?: Array<{ registration_id?: number }> }>(
        "POST",
        `/race/${encodeURIComponent(raceId)}/switch-participant-events`,
        {},
        {
          request_format: "json",
          transfer_bibs: "T",
          preserve_teams: "F",
          request: JSON.stringify({ registrations: [{ registration_id: Number(registrationId), new_event_id: Number(changes.event_id) }] }),
        },
      );
    } catch (err) {
      // Say plainly which half went through, so a retry or a fix by hand starts from the truth.
      const why = err instanceof Error ? err.message : String(err);
      return {
        ok: false,
        message: `${done.length ? `Already written to RunSignup: ${done.join(", ")}. ` : ""}The distance move did not go through (${why}). Check this person in RunSignup before retrying. This person's record was saved first: ${record.file}.`,
        manual: manual.length ? manual : undefined,
        backup_file: backup.file,
        participants_backed_up: backup.participants_backed_up ?? undefined,
      };
    }
    const newId = resp.participants?.[0]?.registration_id;
    if (newId) regId = String(newId);
    done.push("distance");
  }

  // Read back and check every requested field, like the connector does.
  const after = await getByRegistrationId(raceId, regId);
  const notChanged: string[] = [];
  const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
  if (!after) notChanged.push("registration (could not read it back)");
  else {
    if (changes.first_name !== undefined && !same(after.first_name, changes.first_name)) notChanged.push("first name");
    if (changes.last_name !== undefined && !same(after.last_name, changes.last_name)) notChanged.push("last name");
    if (changes.gender !== undefined && !same(after.gender, changes.gender)) notChanged.push("gender");
    if (changes.age !== undefined && after.age !== changes.age) notChanged.push("age");
    if (changes.bib !== undefined && after.bib !== changes.bib) notChanged.push("bib");
    if (wantsSwitch && after.event_id !== changes.event_id) notChanged.push("distance");
  }
  const warning = await logChange(raceId, backup, {
    registration_id: Number(registrationId),
    new_registration_id: regId !== registrationId ? Number(regId) : undefined,
    requested: asked,
    before: publicView(before),
    after: publicView(after),
    not_changed: notChanged.length ? notChanged : undefined,
    participant_record: record.file,
  }, record.changeBase);

  const backupNote = backup.reused
    ? `This person's record was saved first (${record.file}); today's full backup of the race is ${backup.file}.`
    : `Full backup saved first: ${backup.participants_backed_up} participants → ${backup.file}. This person's record: ${record.file}.`;
  if (notChanged.length) {
    return {
      ok: false,
      message: `RunSignup accepted the change but these did not update: ${notChanged.join(", ")}. (Account holders can be locked by Safe Sync; age normally follows date of birth.) ${backupNote}`,
      manual: manual.length ? manual : undefined,
      backup_file: backup.file,
      participants_backed_up: backup.participants_backed_up ?? undefined,
      new_registration_id: regId !== registrationId ? regId : undefined,
      not_changed: notChanged,
      warning: warning ?? undefined,
    };
  }
  return {
    ok: true,
    message: `Written to RunSignup and verified: ${done.join(", ")}. ${backupNote}`,
    manual: manual.length ? manual : undefined,
    backup_file: backup.file,
    participants_backed_up: backup.participants_backed_up ?? undefined,
    new_registration_id: regId !== registrationId ? regId : undefined,
    warning: warning ?? undefined,
  };
}
