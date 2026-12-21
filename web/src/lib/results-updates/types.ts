/**
 * Shared types for results updates (crew and runner participant fixes).
 *
 * One approval engine serves every way a request can arrive. Today that is the
 * crew page and the runner page; later sources (a "questions about your
 * results" button on getrunvibes.com, a crew console, a request feed) call the
 * same submitUpdate() with their own `source` value.
 */

export type UpdateSource = "crew" | "runner";

export type UpdateStatus =
  | "awaiting_email"
  | "needs_review"
  | "approved"
  | "applying"
  | "rejected"
  | "applied"
  | "apply_failed";

/**
 * How the submitter identified the participant: a bib, a first and last name,
 * or both. Never shown back to them.
 */
export type LookupKey = { bib?: string; first_name?: string; last_name?: string };

/** What is stored with the lookup: the runner's own contact email and a link to their proof, when they gave them. */
export type StoredLookup = LookupKey & { contact_email?: string; proof_url?: string };

/** The fields a crew or runner can ask to change. */
export type RequestedChanges = {
  first_name?: string;
  last_name?: string;
  age?: number;
  gender?: "M" | "F" | "X";
  /** Give them this bib number (they have none on file, or a different one). Always reviewed. */
  bib?: string;
  /** Move to another distance (RunSignup event id). */
  event_id?: string;
  /** Free text, e.g. "Clydesdale" or "Masters". Always reviewed, applied by hand. */
  division?: string;
  /** The finish time they believe they ran, as typed (e.g. "28:45"). Always reviewed, fixed in scoring by hand. */
  finish_time?: string;
  /** "Something else" typed in the submitter's own words. Always reviewed, handled by hand. */
  other?: string;
};

export const CHANGE_FIELDS = ["first_name", "last_name", "age", "gender", "bib", "event_id", "division", "finish_time", "other"] as const;
export type ChangeField = (typeof CHANGE_FIELDS)[number];

/** One division (award category) as posted with the results, or built from the CRM's scoring setup. */
export type Division = {
  id: string;
  name: string;
  /** "age" = an age group; "open" = overall, masters or any other non-age-group category. */
  kind: "age" | "open";
  gender: "M" | "F" | "X" | null;
  minAge: number | null;
  maxAge: number | null;
  /** Places that win an award in this division. */
  depth: number;
  /** How many finishers are placed in it. */
  finishers: number;
};

/** One posted result row, with the person's place in every division they are in. */
export type ResultRow = {
  bib: string;
  first_name: string;
  last_name: string;
  gender: string;
  age: number | null;
  chip_seconds: number;
  clock_seconds: number;
  /** division id → place in that division. */
  placements: Record<string, number>;
};

/** Where the award categories came from. */
export type AwardSource = "posted_results" | "crm_scoring" | "none";

/** What the award check found. Stored on the request for the reviewer. */
export type Impact = {
  affects_awards: boolean;
  /** Plain-English reasons, e.g. "Would place 2nd in F3039". */
  reasons: string[];
  results_posted: boolean;
  award_source: AwardSource;
  /** The award categories the check used (names only), so the reviewer can see what was detected. */
  categories: string[];
  /** The person has a posted result (set by the award check; absent on requests that skipped it). */
  finisher?: boolean;
};

/** The participant as the registration system has it. Private: reviewer only. */
export type ParticipantRecord = {
  registration_id: string;
  event_id: string;
  event_name?: string;
  bib: string;
  first_name: string;
  last_name: string;
  gender: string;
  age: number | null;
  /** Date of birth (YYYY-MM-DD) when the registration has one. Used only to turn an age fix into a birth-year fix. */
  dob?: string;
  /** Used only to send the runner's confirmation link. Never stored on the request. */
  email?: string;
};
