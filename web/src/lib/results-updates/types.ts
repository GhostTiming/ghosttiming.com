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
  | "rejected"
  | "applied"
  | "apply_failed";

/** How the submitter identified the participant. Never shown back to them. */
export type LookupKey =
  | { kind: "bib"; bib: string }
  | { kind: "name"; first_name: string; last_name: string };

/** The fields a crew or runner can ask to change. */
export type RequestedChanges = {
  first_name?: string;
  last_name?: string;
  age?: number;
  gender?: "M" | "F" | "X";
  /** Move to another distance (RunSignup event id). */
  event_id?: string;
  /** Free text, e.g. "Clydesdale" or "Masters". Always reviewed, applied by hand. */
  division?: string;
};

export const CHANGE_FIELDS = ["first_name", "last_name", "age", "gender", "event_id", "division"] as const;
export type ChangeField = (typeof CHANGE_FIELDS)[number];

/**
 * Award settings for one race, applied to each distance separately.
 * Standard road-race rules: overall winners per gender come out of age groups
 * unless `overall_in_age_groups` is true.
 */
export type AwardConfig = {
  /** Overall places per gender (0 = no overall awards). */
  overall_depth: number;
  /** Masters places per gender (0 = none). */
  masters_depth: number;
  masters_min_age: number;
  /** Age-group places per gender per bracket (0 = no age groups). */
  age_group_depth: number;
  /** Inclusive age brackets, e.g. [[0,14],[15,19],...,[70,120]]. */
  age_brackets: Array<[number, number]>;
  /** True if an overall winner can also win their age group. */
  overall_in_age_groups: boolean;
  /** Which time decides places. */
  time_field: "chip" | "clock";
};

export const DEFAULT_AWARD_CONFIG: AwardConfig = {
  overall_depth: 3,
  masters_depth: 0,
  masters_min_age: 40,
  age_group_depth: 3,
  age_brackets: [
    [0, 14],
    [15, 19],
    [20, 24],
    [25, 29],
    [30, 34],
    [35, 39],
    [40, 44],
    [45, 49],
    [50, 54],
    [55, 59],
    [60, 64],
    [65, 69],
    [70, 120],
  ],
  overall_in_age_groups: false,
  time_field: "chip",
};

/** One finisher, as the award check needs it. */
export type Finisher = {
  /** Stable id: registration id when known, else "bib:<n>". */
  id: string;
  bib: string;
  gender: string;
  age: number | null;
  seconds: number;
};

export type AwardSlot = { category: string; place: number; id: string };

/** What the award check found. Stored on the request for the reviewer. */
export type Impact = {
  affects_awards: boolean;
  /** Plain-English reasons, e.g. "Changes F 35-39 3rd place". */
  reasons: string[];
  /** Award slots that change, before vs after (participant ids only). */
  changed_slots: Array<{ category: string; place: number; before: string | null; after: string | null }>;
  results_posted: boolean;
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
  /** Used only to send the runner's confirmation link. Never stored on the request. */
  email?: string;
};
