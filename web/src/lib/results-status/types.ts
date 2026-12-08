/** Results posted status for one event on RunSignup or Race Roster. */

export type ResultsProvider = "runsignup" | "raceroster";

export type ResultSetStatus = {
  /** Provider id of the result set. */
  id: string;
  name: string;
  /** Results currently online in this set. */
  resultsCount: number;
  /** False when the set is hidden from the public results page. */
  isPublic: boolean;
  /** RunSignup can mark a set as preliminary. */
  preliminary: boolean;
};

export type LastPosted =
  /** An exact time the provider gave us. */
  | { kind: "exact"; at: string }
  /** The newest change is after `after` (and before the next, older bucket when given). */
  | { kind: "within"; after: string; label: string }
  /** Results exist but nothing changed in the window we checked. */
  | { kind: "older"; before: string; label: string }
  | { kind: "unknown" };

export type RaceResultsStatus = {
  /** Event (RunSignup) or results race (Race Roster) id. */
  id: string;
  name: string;
  startTime: string | null;
  /** True for RunSignup virtual events, which usually have no timed results. */
  virtual: boolean;
  sets: ResultSetStatus[];
  resultsCount: number;
  lastPosted: LastPosted;
  /** Public results page for this race, when the provider gives one. */
  resultsUrl: string | null;
};

export type EventResultsStatus = {
  provider: ResultsProvider;
  /** RunSignup race id or Race Roster event id, as entered. */
  eventRef: string;
  eventName: string;
  eventDate: string | null;
  checkedAt: string;
  races: RaceResultsStatus[];
  /** Problems that did not stop the whole check (one race failed, etc.). */
  warnings: string[];
};

export class ProviderSetupError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ProviderSetupError";
  }
}

export class ProviderRequestError extends Error {
  status?: number;
  constructor(message: string, status?: number) {
    super(message);
    this.name = "ProviderRequestError";
    this.status = status;
  }
}
