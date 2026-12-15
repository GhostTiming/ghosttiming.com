import {
  ProviderRequestError,
  ProviderSetupError,
  type EventResultsStatus,
  type RaceResultsStatus,
} from "./types";

const ORIGIN = "https://raceroster.com";
const TIMEOUT_MS = 20_000;
const REFRESH_EARLY_MS = 5 * 60_000;

/**
 * Race Roster read access for the hub, signed in as the timer account with
 * the same settings the Race Roster adapter uses: RACE_ROSTER_CLIENT_ID,
 * RACE_ROSTER_CLIENT_SECRET, RACE_ROSTER_USERNAME, RACE_ROSTER_PASSWORD.
 * Only GET requests are sent.
 */

type Token = { access: string; refresh: string; expiresAt: number };
let token: Token | null = null;

function settings() {
  const s = {
    clientId: process.env.RACE_ROSTER_CLIENT_ID || "",
    clientSecret: process.env.RACE_ROSTER_CLIENT_SECRET || "",
    username: process.env.RACE_ROSTER_USERNAME || "",
    password: process.env.RACE_ROSTER_PASSWORD || "",
  };
  if (!s.clientId || !s.clientSecret || !s.username || !s.password) {
    throw new ProviderSetupError(
      "Race Roster is not connected. Set RACE_ROSTER_CLIENT_ID, RACE_ROSTER_CLIENT_SECRET, RACE_ROSTER_USERNAME and RACE_ROSTER_PASSWORD in the Vercel project.",
    );
  }
  return s;
}

export function raceRosterConfigured(): boolean {
  try {
    settings();
    return true;
  } catch {
    return false;
  }
}

type TokenPayload = { access_token?: string; refresh_token?: string; expires_in?: number };
type TokenEnvelope = TokenPayload & { data?: TokenPayload | TokenPayload[] };

function readToken(body: TokenEnvelope): Token {
  const payload = Array.isArray(body.data) ? body.data[0] : body.data?.access_token ? body.data : body;
  if (!payload?.access_token) throw new ProviderRequestError("Race Roster sign-in returned no token.");
  return {
    access: payload.access_token,
    refresh: payload.refresh_token || "",
    expiresAt: Date.now() + (payload.expires_in ?? 24 * 60 * 60) * 1000,
  };
}

async function postForm(path: string, form: Record<string, string>): Promise<Token> {
  let res: Response;
  try {
    res = await fetch(ORIGIN + path, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams(form).toString(),
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    throw new ProviderRequestError("Could not reach Race Roster to sign in.");
  }
  if (!res.ok) throw new ProviderRequestError(`Race Roster sign-in failed (HTTP ${res.status}).`, res.status);
  return readToken((await res.json()) as TokenEnvelope);
}

async function accessToken(forceNew = false): Promise<string> {
  const s = settings();
  if (token && !forceNew && Date.now() + REFRESH_EARLY_MS < token.expiresAt) return token.access;
  if (token?.refresh) {
    try {
      token = await postForm("/api/oauth/refresh", {
        client_id: s.clientId,
        client_secret: s.clientSecret,
        refresh_token: token.refresh,
        grant_type: "refresh_token",
      });
      return token.access;
    } catch {
      token = null;
    }
  }
  token = await postForm("/api/oauth/authorize", {
    client_id: s.clientId,
    client_secret: s.clientSecret,
    username: s.username,
    password: s.password,
    grant_type: "access_token",
  });
  return token.access;
}

async function rrGet<T>(path: string, query: Record<string, string> = {}, retried = false): Promise<T> {
  const url = new URL(`${ORIGIN}/api/v1${path}`);
  for (const [k, v] of Object.entries(query)) url.searchParams.set(k, v);
  let res: Response;
  try {
    res = await fetch(url, {
      headers: { Accept: "application/json", Authorization: `Bearer ${await accessToken(retried)}` },
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (err) {
    if (err instanceof ProviderSetupError || err instanceof ProviderRequestError) throw err;
    throw new ProviderRequestError("Could not reach Race Roster.");
  }
  if (res.status === 401 && !retried) return rrGet<T>(path, query, true);
  if (res.status === 404) throw new ProviderRequestError("Race Roster could not find that event.", 404);
  if (!res.ok) throw new ProviderRequestError(`Race Roster HTTP ${res.status}.`, res.status);
  return (await res.json()) as T;
}

function first<T>(data: T | T[] | undefined): T | undefined {
  return Array.isArray(data) ? data[0] : data;
}

type RrEvent = { name?: string; startDate?: string; resultsUrl?: string };
type RrResultsRace = {
  resultsRaceId: number;
  name: string;
  subEventId?: number | null;
  isPublic?: boolean;
  sortOrder?: number;
  resultsUrl?: string;
};
type RrResultSet = {
  resultSetId: number;
  resultsRaceId: number;
  dateCreated?: string;
  metaData?: { totalCount?: number };
};

/** "2026-05-02T14:05:34+0000" -> ISO 8601 that Date can read everywhere. */
function rrDate(value: string | undefined): string | null {
  if (!value) return null;
  const fixed = value.replace(/([+-]\d{2})(\d{2})$/, "$1:$2");
  const t = Date.parse(fixed);
  return Number.isNaN(t) ? null : new Date(t).toISOString();
}

export async function raceRosterResultsStatus(eventRef: string): Promise<EventResultsStatus> {
  const eventId = eventRef.trim();
  if (!/^[0-9a-fA-F-]{6,}$/.test(eventId)) {
    throw new ProviderRequestError("A Race Roster event ID looks like 1003aea3-7ec8-4ef9-9808-efce01e39f62.");
  }
  const id = encodeURIComponent(eventId);
  const now = Date.now();
  const event = first((await rrGet<{ data?: RrEvent | RrEvent[] }>(`/events/${id}`)).data) || {};
  const resultsRaces = (await rrGet<{ data?: RrResultsRace[] }>(`/events/${id}/results/races`)).data || [];
  // Page 1 of the results lists every result set with its total count.
  const sets = (await rrGet<{ data?: RrResultSet[] }>(`/events/${id}/results`, { page: "1" })).data || [];

  const races: RaceResultsStatus[] = [...resultsRaces]
    .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0))
    .map((race) => {
      const own = sets.filter((s) => s.resultsRaceId === race.resultsRaceId);
      const posted = own
        .map((s) => rrDate(s.dateCreated))
        .filter((d): d is string => Boolean(d))
        .sort()
        .pop();
      return {
        id: String(race.resultsRaceId),
        name: race.name,
        startTime: null,
        virtual: false,
        sets: own.map((s) => ({
          id: String(s.resultSetId),
          name: race.name,
          resultsCount: Number(s.metaData?.totalCount || 0),
          isPublic: race.isPublic !== false,
          preliminary: false,
        })),
        resultsCount: own.reduce((sum, s) => sum + Number(s.metaData?.totalCount || 0), 0),
        lastPosted: posted ? { kind: "exact", at: posted } : { kind: "unknown" },
        resultsUrl: race.resultsUrl || event.resultsUrl || null,
      };
    });

  return {
    provider: "raceroster",
    eventRef: eventId,
    eventName: event.name || "Race Roster event",
    eventDate: rrDate(event.startDate),
    checkedAt: new Date(now).toISOString(),
    races,
    warnings: [],
  };
}
