import {
  ProviderRequestError,
  ProviderSetupError,
  type EventResultsStatus,
  type LastPosted,
  type RaceResultsStatus,
  type ResultSetStatus,
} from "./types";
import { lastPostedFromProbes, RECENCY_BUCKETS } from "./recency";

const BASE = "https://runsignup.com/rest";
const TIMEOUT_MS = 25_000;

/**
 * RunSignup read access for the hub.
 *
 * Auth: RunSignup's caller registration (RUNSIGNUP_API_REG_TOKEN and
 * RUNSIGNUP_API_REG_SECRET, the same pair getrunvibes.com and the race-day
 * connector use) is enough to read public results. RUNSIGNUP_API_KEY and
 * RUNSIGNUP_API_SECRET are optional, for results RunSignup only shows to the
 * race's timer (events more than a year old).
 *
 * RunSignup allows two calls at once for the whole account, so this sends
 * one call at a time.
 */

type Query = Record<string, string | number | undefined>;

let tail: Promise<unknown> = Promise.resolve();
function oneAtATime<T>(task: () => Promise<T>): Promise<T> {
  const result = tail.then(task, task);
  tail = result.then(
    () => undefined,
    () => undefined,
  );
  return result;
}

function credentials() {
  const regToken = (process.env.RUNSIGNUP_API_REG_TOKEN || "").trim();
  const regSecret = (process.env.RUNSIGNUP_API_REG_SECRET || "").trim();
  const apiKey = (process.env.RUNSIGNUP_API_KEY || "").trim();
  const apiSecret = (process.env.RUNSIGNUP_API_SECRET || "").trim();
  if (Boolean(regToken) !== Boolean(regSecret)) {
    throw new ProviderSetupError(
      "RunSignup caller registration is half set. Set both RUNSIGNUP_API_REG_TOKEN and RUNSIGNUP_API_REG_SECRET.",
    );
  }
  if (Boolean(apiKey) !== Boolean(apiSecret)) {
    throw new ProviderSetupError(
      "RunSignup API key is half set. Set both RUNSIGNUP_API_KEY and RUNSIGNUP_API_SECRET.",
    );
  }
  if (!regToken && !apiKey) {
    throw new ProviderSetupError(
      "RunSignup is not connected. Set RUNSIGNUP_API_REG_TOKEN and RUNSIGNUP_API_REG_SECRET in the Vercel project.",
    );
  }
  return { regToken, regSecret, apiKey, apiSecret };
}

export function runsignupConfigured(): boolean {
  try {
    credentials();
    return true;
  } catch {
    return false;
  }
}

async function rsuGet<T>(path: string, query: Query = {}): Promise<T> {
  const creds = credentials();
  const url = new URL(BASE + path);
  for (const [k, v] of Object.entries(query)) {
    if (v !== undefined && v !== "") url.searchParams.set(k, String(v));
  }
  url.searchParams.set("format", "json");
  const headers: Record<string, string> = { Accept: "application/json" };
  if (creds.regToken) {
    url.searchParams.set("rsu_api_reg", creds.regToken);
    headers["X-RSU-API-REG-SECRET"] = creds.regSecret;
  }
  if (creds.apiKey) {
    url.searchParams.set("rsu_api_key", creds.apiKey);
    headers["X-RSU-API-SECRET"] = creds.apiSecret;
  }
  const { status, text } = await oneAtATime(async () => {
    try {
      const res = await fetch(url, {
        headers,
        cache: "no-store",
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      return { status: res.status, text: await res.text() };
    } catch (err) {
      const why = err instanceof Error && err.name === "TimeoutError" ? "timed out" : "network error";
      throw new ProviderRequestError(`Could not reach RunSignup (${why}).`);
    }
  });
  let data: unknown;
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    throw new ProviderRequestError(`RunSignup returned a non-JSON response (HTTP ${status}).`, status);
  }
  const error = (data as { error?: { error_msg?: string } | string })?.error;
  if (error) {
    const msg = typeof error === "string" ? error : error.error_msg || "unknown error";
    throw new ProviderRequestError(`RunSignup: ${msg}`, status);
  }
  if (status >= 400) throw new ProviderRequestError(`RunSignup HTTP ${status}.`, status);
  return data as T;
}

type RsuEvent = {
  event_id: number;
  name: string;
  start_time?: string;
  event_type?: string;
};
type RsuRace = { race?: { name?: string; next_date?: string; events?: RsuEvent[] } };
type RsuResultSet = {
  individual_result_set_id: number;
  individual_result_set_name: string;
  public_results?: string;
  preliminary_results?: string;
  num_finishers?: number;
  results?: unknown[];
};
type RsuResultSets = { individual_results_sets?: RsuResultSet[] };

/** True when any result in the event changed after `sinceUnix`. */
async function changedSince(raceId: string, eventId: number, sinceUnix: number): Promise<boolean> {
  const data = await rsuGet<RsuResultSets>(`/race/${raceId}/results/get-results`, {
    event_id: eventId,
    modified_after_timestamp: sinceUnix,
    results_per_page: 1,
    supports_nb: "T",
  });
  return (data.individual_results_sets || []).some((s) => (s.results || []).length > 0);
}

/**
 * RunSignup gives no "last posted" time, so we ask whether anything changed
 * in the last 10 minutes, hour, 6 hours, day and week (newest first) and
 * stop at the first yes.
 */
async function lastPosted(raceId: string, eventId: number, now: number): Promise<LastPosted> {
  const probes: boolean[] = [];
  for (const bucket of RECENCY_BUCKETS) {
    const changed = await changedSince(raceId, eventId, Math.floor((now - bucket.ms) / 1000));
    probes.push(changed);
    if (changed) break;
  }
  return lastPostedFromProbes(probes, now);
}

function rsuDate(value: string | undefined): string | null {
  // RunSignup dates look like "11/15/2026 08:00" in the race's own time zone.
  if (!value) return null;
  const m = value.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2}))?/);
  if (!m) return null;
  const [, mo, d, y, h = "0", mi = "0"] = m;
  return `${y}-${mo.padStart(2, "0")}-${d.padStart(2, "0")}T${h.padStart(2, "0")}:${mi}`;
}

export async function runsignupResultsStatus(raceRef: string): Promise<EventResultsStatus> {
  const raceId = raceRef.trim();
  if (!/^\d+$/.test(raceId)) {
    throw new ProviderRequestError("A RunSignup race ID is a number, like 145306.");
  }
  const now = Date.now();
  const raceData = await rsuGet<RsuRace>(`/race/${raceId}`);
  const race = raceData.race;
  if (!race) throw new ProviderRequestError(`RunSignup has no race ${raceId}.`);
  const warnings: string[] = [];
  const races: RaceResultsStatus[] = [];
  for (const ev of race.events || []) {
    const virtual = (ev.event_type || "").includes("virtual");
    let sets: ResultSetStatus[] = [];
    let posted: LastPosted = { kind: "unknown" };
    try {
      const data = await rsuGet<RsuResultSets>(`/race/${raceId}/results/get-result-sets`, {
        event_id: ev.event_id,
        include_total_finishers: "T",
      });
      sets = (data.individual_results_sets || []).map((s) => ({
        id: String(s.individual_result_set_id),
        name: s.individual_result_set_name,
        resultsCount: Number(s.num_finishers || 0),
        isPublic: s.public_results !== "F",
        preliminary: s.preliminary_results === "T",
      }));
      if (sets.some((s) => s.resultsCount > 0)) {
        posted = await lastPosted(raceId, ev.event_id, now);
      }
    } catch (err) {
      warnings.push(`${ev.name}: ${err instanceof Error ? err.message : "could not read results"}`);
    }
    races.push({
      id: String(ev.event_id),
      name: ev.name,
      startTime: rsuDate(ev.start_time),
      virtual,
      sets,
      // Largest set: an overall set usually holds every finisher, so adding
      // sets together could count people twice. Each set is listed too.
      resultsCount: sets.length ? Math.max(...sets.map((s) => s.resultsCount)) : 0,
      lastPosted: posted,
      resultsUrl: `https://runsignup.com/Race/Results/${raceId}`,
    });
  }
  return {
    provider: "runsignup",
    eventRef: raceId,
    eventName: race.name || `Race ${raceId}`,
    eventDate: rsuDate(race.next_date),
    checkedAt: new Date(now).toISOString(),
    races,
    warnings,
  };
}
