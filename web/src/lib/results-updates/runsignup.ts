import { backupsConfigured, logChange, saveBackup, type RaceSnapshot } from "./safeguards";
import type { Finisher, LookupKey, ParticipantRecord, RequestedChanges } from "./types";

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
 * RunSignup allows two calls at once for the whole account, so calls go one
 * at a time.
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

function creds() {
  const apiKey = (process.env.RUNSIGNUP_API_KEY || "").trim();
  const apiSecret = (process.env.RUNSIGNUP_API_SECRET || "").trim();
  const regToken = (process.env.RUNSIGNUP_API_REG_TOKEN || "").trim();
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
  const { status, text } = await oneAtATime(async () => {
    try {
      const res = await fetch(url, { method, headers, body, cache: "no-store", signal: AbortSignal.timeout(TIMEOUT_MS) });
      return { status: res.status, text: await res.text() };
    } catch (err) {
      const why = err instanceof Error && err.name === "TimeoutError" ? "timed out" : "network error";
      throw new RunSignupError(`Could not reach RunSignup (${why}).`);
    }
  });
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

export type RsuEvent = { event_id: string; name: string };

type RsuRace = {
  name?: string;
  next_date?: string;
  timezone?: string;
  events?: Array<{ event_id: number; name: string; start_time?: string }>;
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
    events: (race.events ?? []).map((e) => ({ event_id: String(e.event_id), name: String(e.name) })),
    raw: race,
  };
}

type RsuParticipant = {
  registration_id: number;
  event_id?: number;
  bib_num?: string | number | null;
  age?: number | string | null;
  user?: { first_name?: string; last_name?: string; gender?: string; email?: string };
};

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
    email: p.user?.email ? String(p.user.email) : undefined,
  };
}

function norm(s: string) {
  return s.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();
}

/** Every participant in the race matching the bib or the exact first + last name. */
export async function findParticipants(raceId: string, key: LookupKey): Promise<ParticipantRecord[]> {
  const race = await getRace(raceId);
  if (!race.events.length) return [];
  const events = new Map(race.events.map((e) => [e.event_id, e.name]));
  const query: Query = {
    event_id: race.events.map((e) => e.event_id).join(","),
    supports_nb: "T",
    results_per_page: 25,
  };
  if (key.kind === "bib") query.search_bib = key.bib;
  else {
    query.search_first_name = key.first_name;
    query.search_last_name = key.last_name;
  }
  const list = flatten(await call("GET", `/race/${encodeURIComponent(raceId)}/participants`, query)).map((p) =>
    toRecord(p, events),
  );
  // RunSignup's search is a "contains" search: keep exact matches only.
  if (key.kind === "bib") return list.filter((p) => p.bib === key.bib);
  return list.filter((p) => norm(p.first_name) === norm(key.first_name) && norm(p.last_name) === norm(key.last_name));
}

/** "1:02:03.4", "25:31", "25:31.20" → seconds. */
export function parseTime(value: unknown): number {
  if (typeof value !== "string" || !value.trim()) return NaN;
  const parts = value.trim().split(":").map(Number);
  if (parts.some((n) => !Number.isFinite(n))) return NaN;
  return parts.reduce((acc, n) => acc * 60 + n, 0);
}

type RsuResult = {
  bib?: string | number;
  first_name?: string;
  last_name?: string;
  gender?: string;
  age?: number | string | null;
  chip_time?: string;
  clock_time?: string;
};

/** One posted result row, as the award check and the "is it showing yet?" check need it. */
export type ResultRow = {
  bib: string;
  first_name: string;
  last_name: string;
  gender: string;
  age: number | null;
  chip_seconds: number;
  clock_seconds: number;
};

/**
 * Posted results for one distance, from the first (main) result set.
 * posted=false when no result set exists yet.
 */
export async function getResultRows(raceId: string, eventId: string): Promise<{ posted: boolean; rows: ResultRow[] }> {
  const rows: ResultRow[] = [];
  let posted = false;
  const per = 1000;
  for (let page = 1; page <= 20; page += 1) {
    const data = await call<{
      individual_results_sets?: Array<{ results?: RsuResult[] }>;
    }>("GET", `/race/${encodeURIComponent(raceId)}/results/get-results`, {
      event_id: eventId,
      supports_nb: "T",
      results_per_page: per,
      page,
    });
    const set = data.individual_results_sets?.[0];
    if (!set) break;
    posted = true;
    const batch = set.results ?? [];
    for (const r of batch) {
      const bib = r.bib === undefined || r.bib === null ? "" : String(r.bib);
      if (!bib) continue;
      const age = r.age === null || r.age === undefined || r.age === "" ? null : Number(r.age);
      rows.push({
        bib,
        first_name: String(r.first_name ?? ""),
        last_name: String(r.last_name ?? ""),
        gender: String(r.gender ?? ""),
        age: Number.isFinite(age) ? age : null,
        chip_seconds: parseTime(r.chip_time),
        clock_seconds: parseTime(r.clock_time),
      });
    }
    if (batch.length < per) break;
  }
  return { posted, rows };
}

export function toFinishers(rows: ResultRow[], timeField: "chip" | "clock"): Finisher[] {
  return rows.map((r) => {
    const primary = timeField === "clock" ? r.clock_seconds : r.chip_seconds;
    const fallback = timeField === "clock" ? r.chip_seconds : r.clock_seconds;
    return {
      id: `bib:${r.bib}`,
      bib: r.bib,
      gender: r.gender,
      age: r.age,
      seconds: Number.isFinite(primary) ? primary : fallback,
    };
  });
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
  const { email: _email, ...rest } = p;
  void _email;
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
  if (changes.age !== undefined) participant.age = changes.age;
  const wantsEdit = Object.keys(participant).length > 1;
  const wantsSwitch = changes.event_id !== undefined && changes.event_id !== currentEventId;
  if (changes.division !== undefined) manual.push(`Division → ${changes.division}`);
  if (!wantsEdit && !wantsSwitch) {
    return { ok: true, message: "Nothing to write to RunSignup.", manual: manual.length ? manual : undefined };
  }

  const before = await getByRegistrationId(raceId, registrationId);
  if (!before) throw new RunSignupError(`Registration ${registrationId} was not found in RunSignup.`);
  const summary = `reg ${registrationId}: ${JSON.stringify({ ...participant, registration_id: undefined, new_event_id: wantsSwitch ? changes.event_id : undefined })}`;
  // Throws BackupError (and sends nothing) if the backup can't be saved.
  const backup = await saveBackup(await snapshotRace(raceId), summary);

  let regId = registrationId;
  if (wantsEdit) {
    await call("POST", `/race/${encodeURIComponent(raceId)}/participants`, {}, {
      event_id: currentEventId,
      restrict_potential_dup: "F",
      request_format: "json",
      request: JSON.stringify({ participants: [participant] }),
    });
    done.push("name/age/gender");
  }
  if (wantsSwitch) {
    const resp = await call<{ participants?: Array<{ registration_id?: number }> }>(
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
    if (wantsSwitch && after.event_id !== changes.event_id) notChanged.push("distance");
  }
  const warning = await logChange(raceId, backup, {
    registration_id: Number(registrationId),
    new_registration_id: regId !== registrationId ? Number(regId) : undefined,
    requested: { ...participant, new_event_id: wantsSwitch ? changes.event_id : undefined },
    before: publicView(before),
    after: publicView(after),
    not_changed: notChanged.length ? notChanged : undefined,
  });

  const backupNote = `Backup saved first: ${backup.participants_backed_up} participants → ${backup.file}.`;
  if (notChanged.length) {
    return {
      ok: false,
      message: `RunSignup accepted the change but these did not update: ${notChanged.join(", ")}. (Account holders can be locked by Safe Sync; age normally follows date of birth.) ${backupNote}`,
      manual: manual.length ? manual : undefined,
      backup_file: backup.file,
      participants_backed_up: backup.participants_backed_up,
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
    participants_backed_up: backup.participants_backed_up,
    new_registration_id: regId !== registrationId ? regId : undefined,
    warning: warning ?? undefined,
  };
}
