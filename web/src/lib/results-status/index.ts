import { raceRosterConfigured, raceRosterResultsStatus } from "./raceroster";
import { runsignupConfigured, runsignupResultsStatus } from "./runsignup";
import type { EventResultsStatus, ResultsProvider } from "./types";

export * from "./types";

export function providersConfigured(): Record<ResultsProvider, boolean> {
  return { runsignup: runsignupConfigured(), raceroster: raceRosterConfigured() };
}

/** Results posted status for one RunSignup race or Race Roster event. */
export function resultsStatus(provider: ResultsProvider, ref: string): Promise<EventResultsStatus> {
  return provider === "runsignup" ? runsignupResultsStatus(ref) : raceRosterResultsStatus(ref);
}

/** Reads `?rsu=` / `?rr=` style parameters into a provider and id. */
export function parseEventParam(params: {
  rsu?: string | string[] | null;
  rr?: string | string[] | null;
}): { provider: ResultsProvider; ref: string } | null {
  const one = (v: string | string[] | null | undefined) => (Array.isArray(v) ? v[0] : v)?.trim() || "";
  const rsu = one(params.rsu);
  if (rsu) return { provider: "runsignup", ref: rsu };
  const rr = one(params.rr);
  if (rr) return { provider: "raceroster", ref: rr };
  return null;
}
