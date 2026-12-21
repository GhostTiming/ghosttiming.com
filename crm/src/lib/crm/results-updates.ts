import type { Pool } from "pg";
import { SITE_ORIGIN } from "./website-story";

/**
 * Results updates: participant fixes sent by crews and runners from
 * ghosttiming.com. The engine (lookup, award check, RunSignup write, backup)
 * lives in the website app; both apps share this database.
 *
 * The CRM is where Michelle reviews. It reads the requests straight from the
 * shared tables, and records each decision in public.update_actions, then
 * asks the website to run it. If that call can't get through, the website's
 * own cron runs the decision within ten minutes.
 *
 * Races are never entered for this: every live booking in its window is
 * listed, with a pause switch.
 */

export const UPDATE_TABS = ["needs_you", "by_hand", "waiting", "history", "races"] as const;
export type UpdateTab = (typeof UPDATE_TABS)[number];

export const updateTabLabels: Record<UpdateTab, string> = {
  needs_you: "Needs you",
  by_hand: "To do by hand",
  waiting: "Waiting on runner",
  history: "History",
  races: "Races",
};

const TAB_STATUSES: Record<Exclude<UpdateTab, "races">, string[]> = {
  needs_you: ["needs_review", "apply_failed"],
  by_hand: ["approved"],
  waiting: ["awaiting_email"],
  // History is the full record: every update for every race, whatever its state.
  history: ["applied", "rejected", "applying", "needs_review", "apply_failed", "approved", "awaiting_email"],
};

export function parseUpdateTab(value: string | undefined): UpdateTab {
  return UPDATE_TABS.includes(value as UpdateTab) ? (value as UpdateTab) : "needs_you";
}

export type UpdateChanges = {
  first_name?: string;
  last_name?: string;
  age?: number;
  gender?: string;
  bib?: string;
  event_id?: string;
  division?: string;
  finish_time?: string;
  other?: string;
};

export type UpdateImpact = {
  affects_awards?: boolean;
  reasons?: string[];
  results_posted?: boolean;
  award_source?: "posted_results" | "crm_scoring" | "none";
  categories?: string[];
};

export type UpdateRequestRow = {
  id: string;
  occurrenceId: string;
  raceName: string;
  providerRaceId: string;
  source: string;
  submittedBy: string | null;
  requested: UpdateChanges;
  /** What the sender typed to find the person, plus the runner's own email when they gave one. */
  lookupKey: { kind?: string; bib?: string; first_name?: string; last_name?: string; contact_email?: string; proof_url?: string } | null;
  /** Ids of the photos or screenshots the runner attached. */
  attachmentIds: string[];
  /** No registration matched, so nothing was checked or confirmed by email. */
  unverified: boolean;
  /** A registration matched, but the runner never tapped their confirmation link. */
  unconfirmed: boolean;
  finalChanges: UpdateChanges | null;
  before: { bib?: string; first_name?: string; last_name?: string; age?: number | null; gender?: string; event_name?: string | null; to_event_name?: string } | null;
  impact: UpdateImpact | null;
  note: string | null;
  status: string;
  decidedBy: string | null;
  reviewerNote: string | null;
  applyResult: { ok?: boolean; message?: string; manual?: string[] } | null;
  createdAt: string;
  decidedAt: string | null;
  appliedAt: string | null;
  verifyStatus: string | null;
  bookingId: string | null;
};

export const updateStatusLabels: Record<string, string> = {
  awaiting_email: "Waiting on runner",
  needs_review: "Needs your OK",
  approved: "Approved, not entered yet",
  applying: "Writing to RunSignup",
  applied: "Done",
  apply_failed: "Couldn't write",
  rejected: "Rejected",
};

export const verifyLabels: Record<string, string> = {
  waiting: "Not showing in results yet",
  alerted: "Still not showing in results (you were emailed)",
  reflected: "Showing in results",
  not_in_results: "Updated in RunSignup (not in the posted results, so nothing to check there)",
  gave_up: "Never appeared in posted results",
};

export function awardSourceLabel(source: UpdateImpact["award_source"]): string {
  if (source === "posted_results") return "Award categories read from the posted results";
  if (source === "crm_scoring") return "Award categories from this booking's scoring setup";
  return "";
}

/** "age 54 → 45, gender F → M" */
export function describeUpdate(changes: UpdateChanges, before: UpdateRequestRow["before"]): string[] {
  const b = before ?? {};
  const parts: string[] = [];
  if (changes.first_name !== undefined || changes.last_name !== undefined) {
    const was = [b.first_name, b.last_name].filter(Boolean).join(" ");
    const now = [changes.first_name ?? b.first_name, changes.last_name ?? b.last_name].filter(Boolean).join(" ");
    parts.push(`Name: ${was || "?"} → ${now}`);
  }
  if (changes.age !== undefined) parts.push(`Age: ${b.age ?? "?"} → ${changes.age}`);
  if (changes.gender !== undefined) parts.push(`Gender: ${b.gender || "?"} → ${changes.gender}`);
  if (changes.bib !== undefined) parts.push(`Bib: ${b.bib || "none"} → ${changes.bib}`);
  if (changes.event_id !== undefined) {
    parts.push(
      b.to_event_name
        ? `Results: move from ${b.event_name || "current sign-up"} to ${b.to_event_name}`
        : `Results: move from ${b.event_name || "current sign-up"} (RunSignup event ${changes.event_id})`,
    );
  }
  if (changes.division !== undefined) parts.push(`Division: ${changes.division}`);
  if (changes.finish_time !== undefined) parts.push(`Finish time: they say ${changes.finish_time}`);
  if (changes.other !== undefined) parts.push(`Something else: "${changes.other}"`);
  return parts;
}

/** True until the website's tables exist (before the feature's first deploy). */
function missingTable(error: unknown): boolean {
  return (error as { code?: string } | null)?.code === "42P01";
}

export async function countUpdatesNeedingYou(pool: Pool): Promise<number> {
  try {
    const result = await pool.query<{ count: string }>(
      `SELECT count(*)::text AS count FROM public.update_requests WHERE status IN ('needs_review', 'apply_failed')`,
    );
    return Number(result.rows[0]?.count ?? 0);
  } catch {
    return 0;
  }
}

export async function countUpdatesByTab(pool: Pool): Promise<Record<Exclude<UpdateTab, "races">, number>> {
  const counts = { needs_you: 0, by_hand: 0, waiting: 0, history: 0 };
  try {
    const result = await pool.query<{ status: string; count: string }>(
      `SELECT status, count(*)::text AS count FROM public.update_requests GROUP BY status`,
    );
    for (const row of result.rows) {
      for (const tab of Object.keys(TAB_STATUSES) as Array<keyof typeof TAB_STATUSES>) {
        if (TAB_STATUSES[tab].includes(row.status)) counts[tab] += Number(row.count);
      }
    }
  } catch (error) {
    if (!missingTable(error)) throw error;
  }
  return counts;
}

/** The most updates History loads at once. The page says so when it is reached. */
export const HISTORY_LIMIT = 2000;

/** Emails from the last week that failed on both mail routes and have not gone out since. */
export async function countUnsentEmails(pool: Pool): Promise<number> {
  try {
    const result = await pool.query<{ count: string }>(
      `SELECT count(*)::text AS count FROM public.update_messages WHERE sent = false AND created_at > now() - interval '7 days'`,
    );
    return Number(result.rows[0]?.count ?? 0);
  } catch {
    return 0;
  }
}

export async function listUpdateRequests(pool: Pool, tab: Exclude<UpdateTab, "races">): Promise<UpdateRequestRow[]> {
  try {
    const result = await pool.query<UpdateRequestRow>(
      `
        SELECT
          r.id::text,
          r.occurrence_id::text AS "occurrenceId",
          r.race_name AS "raceName",
          r.provider_race_id AS "providerRaceId",
          r.source,
          r.submitted_by AS "submittedBy",
          r.requested,
          r.lookup_key AS "lookupKey",
          (r.registration_id IS NULL) AS "unverified",
          (r.registration_id IS NOT NULL AND r.source = 'runner' AND r.confirmed_at IS NULL) AS "unconfirmed",
          COALESCE((SELECT array_agg(a.id::text ORDER BY a.created_at) FROM public.update_attachments a WHERE a.request_id = r.id), '{}') AS "attachmentIds",
          r.final_changes AS "finalChanges",
          r.before,
          r.impact,
          r.note,
          r.status,
          r.decided_by AS "decidedBy",
          r.reviewer_note AS "reviewerNote",
          r.apply_result AS "applyResult",
          r.created_at::text AS "createdAt",
          r.decided_at::text AS "decidedAt",
          r.applied_at::text AS "appliedAt",
          r.verify_status AS "verifyStatus",
          b.id::text AS "bookingId"
        FROM public.update_requests r
        LEFT JOIN crm.bookings b ON b.occurrence_id = r.occurrence_id
        WHERE r.status = ANY($1::text[])
        ORDER BY r.created_at DESC
        LIMIT ${tab === "history" ? HISTORY_LIMIT : 200}
      `,
      [TAB_STATUSES[tab]],
    );
    return result.rows;
  } catch (error) {
    if (missingTable(error)) return [];
    throw error;
  }
}

/** One email the feature sent about a request. */
export type UpdateMessageRow = {
  id: string;
  requestId: string;
  audience: string;
  kind: string;
  subject: string;
  body: string;
  sentTo: string;
  sent: boolean;
  /** Which mail route sent it: "gmail" (the connected Gmail) or "smtp" (the website's backup sender). */
  via: string | null;
  createdAt: string;
};

export const messageKindLabels: Record<string, string> = {
  confirm_link: "Confirmation link",
  applied: "Update confirmed",
  more_info: "Asked for more information",
  declined: "Declined",
  needs_you: "Needs you",
  not_me: "Runner said it wasn't them",
  unconfirmed: "Runner hasn't confirmed",
  done: "Done",
  problem: "Problem",
};

/** Every email sent about these requests, oldest first, keyed by request. */
export async function listUpdateMessages(pool: Pool, requestIds: string[]): Promise<Map<string, UpdateMessageRow[]>> {
  const byRequest = new Map<string, UpdateMessageRow[]>();
  if (!requestIds.length) return byRequest;
  try {
    const result = await pool.query<UpdateMessageRow>(
      `
        SELECT m.id::text, m.request_id::text AS "requestId", m.audience, m.kind, m.subject, m.body,
               m.sent_to AS "sentTo", m.sent, m.via, m.created_at::text AS "createdAt"
        FROM public.update_messages m
        WHERE m.request_id = ANY($1::uuid[])
        ORDER BY m.created_at
      `,
      [requestIds],
    );
    for (const row of result.rows) {
      const list = byRequest.get(row.requestId);
      if (list) list.push(row);
      else byRequest.set(row.requestId, [row]);
    }
  } catch (error) {
    if (!missingTable(error)) throw error;
  }
  return byRequest;
}

/** History is read race by race: the races in the order of their latest update, each with its updates newest first. */
export function groupByRace<T extends { occurrenceId: string; raceName: string }>(rows: T[]): Array<{ occurrenceId: string; raceName: string; rows: T[] }> {
  const groups = new Map<string, { occurrenceId: string; raceName: string; rows: T[] }>();
  for (const row of rows) {
    // Backup-form messages with no booking share one placeholder id: keep those apart by the race as typed.
    const key = row.occurrenceId === NO_BOOKING ? `${NO_BOOKING}:${row.raceName.trim().toLowerCase()}` : row.occurrenceId;
    const group = groups.get(key);
    if (group) group.rows.push(row);
    else groups.set(key, { occurrenceId: key, raceName: row.raceName, rows: [row] });
  }
  return [...groups.values()];
}

/** The placeholder the website's backup form files a message under when the race could not be worked out. */
export const NO_BOOKING = "00000000-0000-0000-0000-000000000000";

export type UpdateRaceRow = {
  occurrenceId: string;
  bookingId: string;
  name: string;
  raceDate: string | null;
  timezone: string | null;
  provider: "runsignup" | "race_roster" | null;
  providerRaceId: string | null;
  stage: string;
  paused: boolean;
  requests: number;
  hasScoring: boolean;
};

/** Days before race day that crews can start sending fixes, and days after that a race stays open. Keep in step with the website's races.ts. */
export const CREW_OPENS_DAYS_BEFORE = 3;
export const OPEN_DAYS_AFTER = 30;

/** Every live booking in its update window: the same rule the website uses. */
export async function listUpdateRaces(pool: Pool): Promise<UpdateRaceRow[]> {
  const settings = await pool
    .query(`SELECT to_regclass('public.update_race_settings') IS NOT NULL AS ready`)
    .then((r) => Boolean(r.rows[0]?.ready));
  const result = await pool.query<UpdateRaceRow>(
    `
      SELECT
        o.id::text AS "occurrenceId",
        b.id::text AS "bookingId",
        e.name,
        to_char(o.race_date AT TIME ZONE COALESCE(o.timezone, l.timezone, 'America/New_York'), 'YYYY-MM-DD') AS "raceDate",
        COALESCE(o.timezone, l.timezone) AS timezone,
        CASE
          WHEN e.source_type = 'runsignup' AND e.external_source_id ~ '^[0-9]+$' THEN 'runsignup'
          WHEN l.source_provider = 'runsignup' AND l.source_race_id::text ~ '^[0-9]+$' THEN 'runsignup'
          WHEN e.source_type = 'race_roster' OR l.source_provider = 'race_roster' OR o.registration_platform = 'race_roster' THEN 'race_roster'
        END AS provider,
        CASE
          WHEN e.source_type = 'runsignup' AND e.external_source_id ~ '^[0-9]+$' THEN e.external_source_id
          WHEN l.source_provider = 'runsignup' AND l.source_race_id::text ~ '^[0-9]+$' THEN l.source_race_id::text
        END AS "providerRaceId",
        s.name AS stage,
        ${settings ? "COALESCE(st.paused, false)" : "false"} AS paused,
        ${settings ? "(SELECT count(*)::int FROM public.update_requests q WHERE q.occurrence_id = o.id)" : "0"} AS requests,
        EXISTS (
          SELECT 1 FROM crm.occurrence_races r
          WHERE r.occurrence_id = o.id
            AND (jsonb_array_length(COALESCE(r.scoring -> 'awards', '[]'::jsonb)) > 0
              OR jsonb_array_length(COALESCE(r.scoring -> 'ageGroups', '[]'::jsonb)) > 1)
        ) AS "hasScoring"
      FROM crm.bookings b
      JOIN crm.event_occurrences o ON o.id = b.occurrence_id
      JOIN crm.events e ON e.id = o.event_id
      JOIN crm.pipeline_stages s ON s.id = b.stage_id
      LEFT JOIN catalog.race_listings l ON l.id = e.catalog_race_listing_id
      ${settings ? "LEFT JOIN public.update_race_settings st ON st.occurrence_id = o.id" : ""}
      WHERE b.archived_at IS NULL
        AND e.archived_at IS NULL
        AND s.key NOT IN ('closed_lost', 'awaiting_decision')
        AND o.race_date IS NOT NULL
        AND o.race_date >= now() - make_interval(days => $1::int)
        AND o.race_date <= now() + make_interval(days => $2::int)
      ORDER BY o.race_date DESC
      LIMIT 200
    `,
    [OPEN_DAYS_AFTER, CREW_OPENS_DAYS_BEFORE],
  );
  return result.rows;
}

export function raceUpdateState(race: Pick<UpdateRaceRow, "provider" | "providerRaceId" | "paused">): {
  open: boolean;
  label: string;
} {
  if (race.provider === "race_roster") return { open: false, label: "Not available: Race Roster doesn't allow registration edits" };
  if (race.provider !== "runsignup" || !race.providerRaceId) return { open: false, label: "Not linked to a RunSignup race" };
  if (race.paused) return { open: false, label: "Paused" };
  return { open: true, label: "Taking updates" };
}

/**
 * The one public link runners use, the same for every race. The page works
 * out the race from the results page it was tapped on, or shows the short
 * list of races taking updates.
 */
export function runnerUpdateUrl(): string {
  return `${siteOrigin()}/results/update`;
}

export function crewUpdateUrl(): string {
  return `${siteOrigin()}/crew/updates`;
}

function siteOrigin(): string {
  return (process.env.GHOSTTIMING_SITE_URL || SITE_ORIGIN).replace(/\/+$/, "");
}

export async function setRacePaused(pool: Pool, occurrenceId: string, paused: boolean, actor: string): Promise<void> {
  await pool.query(
    `
      INSERT INTO public.update_race_settings (occurrence_id, paused, updated_by, updated_at)
      VALUES ($1::uuid, $2, $3, now())
      ON CONFLICT (occurrence_id) DO UPDATE SET paused = EXCLUDED.paused, updated_by = EXCLUDED.updated_by, updated_at = now()
    `,
    [occurrenceId, paused, actor],
  );
}

export const UPDATE_ACTIONS = ["approve", "reject", "mark_applied", "retry_apply", "request_info"] as const;

/** One-tick things to ask a runner for. The wording they receive lives in the website (INFO_ASKS). */
export const INFO_ASK_OPTIONS = [
  { key: "app_screenshot", label: "Screenshot of their time from a watch or app" },
  { key: "workout_link", label: "Link to their public workout" },
  { key: "finish_photo", label: "Photo crossing the finish" },
  { key: "bib_photo", label: "Photo of their bib" },
] as const;
export type UpdateAction = (typeof UPDATE_ACTIONS)[number];

/** Which buttons a request shows. */
export function actionsForStatus(status: string): UpdateAction[] {
  if (status === "needs_review" || status === "awaiting_email") return ["approve", "reject", "request_info"];
  if (status === "approved") return ["mark_applied", "request_info"];
  if (status === "apply_failed") return ["retry_apply", "mark_applied", "request_info"];
  return [];
}

export type DecisionResult = { ran: boolean; ok: boolean; status: string | null; error: string | null };

/**
 * Record a decision, then ask the website to run it now.
 * `ran: false` means it is safely recorded and the website will pick it up by
 * itself within ten minutes.
 */
export async function recordAndRunDecision(
  pool: Pool,
  input: { requestId: string; action: UpdateAction; actor: string; note?: string; finalChanges?: UpdateChanges | null; asks?: string[] },
  fetchImpl: typeof fetch = fetch,
): Promise<DecisionResult> {
  const payload: Record<string, unknown> = {};
  if (input.note) payload.note = input.note;
  if (input.asks?.length) payload.asks = input.asks;
  if (input.finalChanges && Object.keys(input.finalChanges).length) payload.final_changes = input.finalChanges;
  const inserted = await pool.query<{ id: string }>(
    `
      INSERT INTO public.update_actions (request_id, action, payload, actor)
      VALUES ($1::uuid, $2, $3::jsonb, $4)
      RETURNING id::text
    `,
    [input.requestId, input.action, JSON.stringify(payload), input.actor],
  );
  const id = inserted.rows[0]?.id;
  if (!id) throw new Error("Could not record the decision.");
  try {
    const response = await fetchImpl(`${siteOrigin()}/api/updates/actions/run`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id }),
      cache: "no-store",
      signal: AbortSignal.timeout(100_000),
    });
    const body = (await response.json().catch(() => null)) as { ok?: boolean; status?: string | null; error?: string | null } | null;
    if (!response.ok || !body) return { ran: false, ok: false, status: null, error: null };
    return { ran: true, ok: Boolean(body.ok), status: body.status ?? null, error: body.error ?? null };
  } catch {
    return { ran: false, ok: false, status: null, error: null };
  }
}

/** Read the edit boxes on an approval form: only fields Michelle actually changed. */
export function readEditedChanges(form: { get(name: string): unknown }, requested: UpdateChanges): UpdateChanges | null {
  const out: UpdateChanges = { ...requested };
  let edited = false;
  const text = (name: string) => {
    const v = form.get(name);
    return typeof v === "string" ? v.trim() : "";
  };
  for (const key of ["first_name", "last_name"] as const) {
    if (requested[key] === undefined) continue;
    const v = text(key);
    if (v && v !== requested[key]) {
      out[key] = v.slice(0, 60);
      edited = true;
    }
  }
  if (requested.age !== undefined) {
    const v = text("age");
    if (v && Number(v) !== requested.age) {
      const age = Number(v);
      if (!Number.isInteger(age) || age < 1 || age > 110) throw new Error("Age must be a whole number from 1 to 110.");
      out.age = age;
      edited = true;
    }
  }
  if (requested.gender !== undefined) {
    const v = text("gender");
    if (v && v !== requested.gender) {
      if (!["M", "F", "X"].includes(v)) throw new Error("Gender must be M, F or X.");
      out.gender = v;
      edited = true;
    }
  }
  return edited ? out : null;
}

/** The one-line message shown at the top of the page after a decision. */
export function decisionNotice(action: UpdateAction, result: DecisionResult): string {
  if (!result.ran) {
    return "Saved. The website will carry this out within about ten minutes; nothing else is needed from you.";
  }
  if (!result.ok) {
    return result.error ? `That didn't go through: ${result.error}` : "That didn't go through. Nothing was changed.";
  }
  if (action === "request_info") return "Sent. The runner was emailed asking for more information. The request stays here until you decide.";
  if (action === "reject") return "Rejected. Nothing was changed. If the runner gave an email, they were told.";
  if (action === "mark_applied") return "Marked as done.";
  if (result.status === "applied") {
    return "Done. The change was written to RunSignup. The runner was emailed a confirmation if they gave an email. You'll only hear more if it doesn't show in the posted results.";
  }
  if (result.status === "approved") return "Approved. This one has to be entered by hand; it's now under To do by hand.";
  if (result.status === "apply_failed") return "Approved, but RunSignup didn't accept the change. See the request for the reason.";
  return "Saved.";
}
