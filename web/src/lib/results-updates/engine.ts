import { and, desc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { updateRaces, updateRequests } from "@/db/schema";
import { assessImpact } from "./awards";
import { markVerifyPending } from "./pending-flag";
import { notifyReviewer, sendRunnerConfirmation, siteUrl } from "./notify";
import { applyToRunSignup, findParticipants, getRace, getResultRows, runsignupWriteEnabled, toFinishers } from "./runsignup";
import { signConfirmToken } from "./tokens";
import {
  DEFAULT_AWARD_CONFIG,
  type AwardConfig,
  type Impact,
  type LookupKey,
  type ParticipantRecord,
  type RequestedChanges,
  type UpdateSource,
  type UpdateStatus,
} from "./types";

/**
 * The one approval engine for results updates.
 *
 * submitUpdate() takes a request from any source, finds the participant,
 * and either queues it for the runner's email confirmation (runners) or
 * routes it straight away (crews). routeRequest() runs the award check:
 * no award change → approved automatically; award change → needs Michelle.
 * Approved requests are written to RunSignup when direct writes are on,
 * otherwise they wait on the review page as an apply list.
 */

export type UpdateRace = typeof updateRaces.$inferSelect;
export type UpdateRequest = typeof updateRequests.$inferSelect;

export type SubmitOutcome =
  | { kind: "approved"; message: string }
  | { kind: "applied"; message: string }
  | { kind: "needs_review"; message: string }
  | { kind: "awaiting_email"; message: string }
  | { kind: "no_change"; message: string }
  | { kind: "not_found"; message: string }
  | { kind: "ambiguous"; message: string };

const RUNNER_GENERIC =
  "Thanks. If we found your registration, we've emailed a confirmation link to the address on it. Nothing changes until you click it.";

function oneLine(v: unknown, max: number): string {
  if (typeof v !== "string") return "";
  return v.replace(/[\u0000-\u001F\u007F<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
}

export function readAwardConfig(raw: unknown): AwardConfig {
  const c = (raw && typeof raw === "object" ? raw : {}) as Partial<AwardConfig>;
  const int = (v: unknown, d: number, lo: number, hi: number) => {
    const n = Number(v);
    return Number.isInteger(n) && n >= lo && n <= hi ? n : d;
  };
  const brackets = Array.isArray(c.age_brackets)
    ? c.age_brackets
        .filter((b): b is [number, number] => Array.isArray(b) && b.length === 2 && b.every((n) => Number.isInteger(n)))
        .slice(0, 40)
    : DEFAULT_AWARD_CONFIG.age_brackets;
  return {
    overall_depth: int(c.overall_depth, DEFAULT_AWARD_CONFIG.overall_depth, 0, 20),
    masters_depth: int(c.masters_depth, DEFAULT_AWARD_CONFIG.masters_depth, 0, 20),
    masters_min_age: int(c.masters_min_age, DEFAULT_AWARD_CONFIG.masters_min_age, 1, 120),
    age_group_depth: int(c.age_group_depth, DEFAULT_AWARD_CONFIG.age_group_depth, 0, 20),
    age_brackets: brackets.length ? brackets : DEFAULT_AWARD_CONFIG.age_brackets,
    overall_in_age_groups: Boolean(c.overall_in_age_groups),
    time_field: c.time_field === "clock" ? "clock" : "chip",
  };
}

/** Clean what a submitter typed. Returns null when nothing usable was asked for. */
export function sanitizeChanges(raw: unknown): RequestedChanges | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const out: RequestedChanges = {};
  const first = oneLine(r.first_name, 60);
  const last = oneLine(r.last_name, 60);
  if (first) out.first_name = first;
  if (last) out.last_name = last;
  if (r.age !== undefined && r.age !== null && r.age !== "") {
    const age = Number(r.age);
    if (!Number.isInteger(age) || age < 1 || age > 110) return null;
    out.age = age;
  }
  if (r.gender === "M" || r.gender === "F" || r.gender === "X") out.gender = r.gender;
  const ev = oneLine(r.event_id, 20);
  if (ev) {
    if (!/^\d+$/.test(ev)) return null;
    out.event_id = ev;
  }
  const division = oneLine(r.division, 60);
  if (division) out.division = division;
  return Object.keys(out).length ? out : null;
}

export function sanitizeLookup(raw: unknown): LookupKey | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const bib = oneLine(r.bib, 12);
  if (bib) return /^[A-Za-z0-9-]+$/.test(bib) ? { kind: "bib", bib } : null;
  const first = oneLine(r.first_name, 60);
  const last = oneLine(r.last_name, 60);
  if (first && last) return { kind: "name", first_name: first, last_name: last };
  return null;
}

/** Drop fields that already match the registration. */
function onlyRealChanges(changes: RequestedChanges, p: ParticipantRecord): RequestedChanges {
  const out: RequestedChanges = { ...changes };
  const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
  if (out.first_name !== undefined && same(out.first_name, p.first_name)) delete out.first_name;
  if (out.last_name !== undefined && same(out.last_name, p.last_name)) delete out.last_name;
  if (out.age !== undefined && out.age === p.age) delete out.age;
  if (out.gender !== undefined && same(out.gender, p.gender)) delete out.gender;
  if (out.event_id !== undefined && out.event_id === p.event_id) delete out.event_id;
  return out;
}

/** The registration's current values for the fields being changed (reviewer only). */
function snapshotBefore(p: ParticipantRecord) {
  return {
    bib: p.bib,
    first_name: p.first_name,
    last_name: p.last_name,
    age: p.age,
    gender: p.gender,
    event_id: p.event_id,
    event_name: p.event_name ?? null,
  };
}

export async function getRaceByCode(code: string): Promise<UpdateRace | null> {
  const rows = await db.select().from(updateRaces).where(eq(updateRaces.code, code)).limit(1);
  return rows[0] ?? null;
}

export async function getRaceById(id: string): Promise<UpdateRace | null> {
  const rows = await db.select().from(updateRaces).where(eq(updateRaces.id, id)).limit(1);
  return rows[0] ?? null;
}

export async function submitUpdate(input: {
  race: UpdateRace;
  source: UpdateSource;
  submittedBy?: string;
  key: LookupKey;
  changes: RequestedChanges;
  note?: string;
}): Promise<SubmitOutcome> {
  const { race, source } = input;
  const matches = await findParticipants(race.providerRaceId, input.key);

  if (source === "runner") {
    // Runners never learn whether a bib or name matched.
    if (matches.length !== 1 || !matches[0].email) return { kind: "awaiting_email", message: RUNNER_GENERIC };
  } else if (matches.length === 0) {
    return { kind: "not_found", message: "No registration matches that. Check the bib, or try first and last name." };
  } else if (matches.length > 1) {
    return { kind: "ambiguous", message: `${matches.length} registrations match that name. Use the bib number instead.` };
  }

  const p = matches[0];
  if (input.changes.event_id !== undefined) {
    const { events } = await getRace(race.providerRaceId);
    if (!events.some((e) => e.event_id === input.changes.event_id)) {
      return source === "runner"
        ? { kind: "awaiting_email", message: RUNNER_GENERIC }
        : { kind: "not_found", message: "That distance isn't part of this race." };
    }
  }
  const changes = onlyRealChanges(input.changes, p);
  if (!Object.keys(changes).length) {
    return source === "runner"
      ? { kind: "awaiting_email", message: RUNNER_GENERIC }
      : { kind: "no_change", message: "Nothing to change: the registration already has that." };
  }

  const [row] = await db
    .insert(updateRequests)
    .values({
      raceId: race.id,
      source,
      submittedBy: input.submittedBy ? oneLine(input.submittedBy, 60) : null,
      lookupKey: input.key,
      registrationId: p.registration_id,
      providerEventId: p.event_id,
      requested: changes,
      before: snapshotBefore(p),
      note: input.note ? oneLine(input.note, 500) : null,
      status: source === "runner" ? "awaiting_email" : "needs_review",
    })
    .returning();

  if (source === "runner") {
    const token = await signConfirmToken(row.id);
    await sendRunnerConfirmation(p.email!, race.name, `${siteUrl()}/results/update/confirm?token=${encodeURIComponent(token)}`);
    return { kind: "awaiting_email", message: RUNNER_GENERIC };
  }
  return routeRequest(row.id);
}

/** Runner clicked the email link. */
export async function confirmRunnerRequest(requestId: string): Promise<SubmitOutcome> {
  const rows = await db.select().from(updateRequests).where(eq(updateRequests.id, requestId)).limit(1);
  const row = rows[0];
  if (!row) return { kind: "not_found", message: "This link is no longer valid." };
  if (row.status !== "awaiting_email") {
    return { kind: "no_change", message: "This request was already confirmed. Thanks!" };
  }
  await db.update(updateRequests).set({ confirmedAt: new Date(), status: "needs_review" }).where(eq(updateRequests.id, row.id));
  return routeRequest(row.id);
}

function describeChanges(c: RequestedChanges, eventNames?: Map<string, string>): string {
  const parts: string[] = [];
  if (c.first_name !== undefined || c.last_name !== undefined) {
    parts.push(`name → ${[c.first_name, c.last_name].filter(Boolean).join(" ")}`);
  }
  if (c.age !== undefined) parts.push(`age → ${c.age}`);
  if (c.gender !== undefined) parts.push(`gender → ${c.gender}`);
  if (c.event_id !== undefined) parts.push(`distance → ${eventNames?.get(c.event_id) ?? c.event_id}`);
  if (c.division !== undefined) parts.push(`division → ${c.division}`);
  return parts.join(", ");
}

/** Award check, then approve automatically or send to Michelle. */
export async function routeRequest(requestId: string): Promise<SubmitOutcome> {
  const rows = await db.select().from(updateRequests).where(eq(updateRequests.id, requestId)).limit(1);
  const row = rows[0];
  if (!row) return { kind: "not_found", message: "Request not found." };
  const race = await getRaceById(row.raceId);
  if (!race) return { kind: "not_found", message: "Race not found." };
  const config = readAwardConfig(race.awardConfig);
  const changes = row.requested as RequestedChanges;
  const before = (row.before ?? {}) as { bib?: string };

  let impact: Impact;
  try {
    let results: Awaited<ReturnType<typeof getResultRows>> = { posted: false, rows: [] };
    if ((changes.age !== undefined || changes.gender !== undefined) && row.providerEventId) {
      results = await getResultRows(race.providerRaceId, row.providerEventId);
    }
    impact = assessImpact({
      finishers: toFinishers(results.rows, config.time_field),
      config,
      targetId: before.bib ? `bib:${before.bib}` : null,
      changes,
      resultsPosted: results.posted,
    });
  } catch (err) {
    // Could not read results: be safe and send it to Michelle.
    impact = {
      affects_awards: true,
      reasons: [`Could not check results (${err instanceof Error ? err.message : "error"}). Sent for review.`],
      changed_slots: [],
      results_posted: false,
    };
  }

  if (impact.affects_awards) {
    await db.update(updateRequests).set({ impact, status: "needs_review" }).where(eq(updateRequests.id, row.id));
    await notifyReviewer(`Results update needs you: ${race.name}`, [
      `${row.source === "crew" ? `Crew${row.submittedBy ? ` (${row.submittedBy})` : ""}` : "Runner (email confirmed)"} asked: ${describeChanges(changes)}`,
      `Bib ${before.bib || "?"}`,
      ...impact.reasons,
      row.note ? `Note: ${row.note}` : "",
    ].filter(Boolean));
    return {
      kind: "needs_review",
      message:
        row.source === "crew"
          ? "This could change an award, so it's gone to Michelle for approval."
          : "Thanks, confirmed. This one could change an award, so the timer will review it.",
    };
  }

  await db
    .update(updateRequests)
    .set({ impact, status: "approved", decidedBy: "auto", decidedAt: new Date() })
    .where(eq(updateRequests.id, row.id));
  const applied = await tryApply(row.id);
  if (applied === "applied") {
    return {
      kind: "applied",
      message: "Done. This doesn't change any awards, so it's been updated in RunSignup and will show in results shortly.",
    };
  }
  return {
    kind: "approved",
    message: "Approved automatically (no award changes). It will show in results after the next update.",
  };
}

/** Write an approved request to RunSignup, if direct writes are on. */
export async function tryApply(requestId: string): Promise<"applied" | "waiting" | "failed"> {
  if (!runsignupWriteEnabled()) return "waiting";
  const rows = await db.select().from(updateRequests).where(eq(updateRequests.id, requestId)).limit(1);
  const row = rows[0];
  if (!row || row.status !== "approved" || !row.registrationId || !row.providerEventId) return "waiting";
  const race = await getRaceById(row.raceId);
  if (!race) return "failed";
  const changes = (row.finalChanges ?? row.requested) as RequestedChanges;
  const before = (row.before ?? {}) as { bib?: string };
  const failed = async (message: string, applyResult: unknown) => {
    await db.update(updateRequests).set({ status: "apply_failed", applyResult }).where(eq(updateRequests.id, row.id));
    await notifyReviewer(`Results update could not be written: ${race.name}`, [
      `Bib ${before.bib || "?"}: ${describeChanges(changes)}`,
      message,
      "Open the review page to retry or make the change by hand.",
    ]);
    return "failed" as const;
  };
  try {
    const outcome = await applyToRunSignup(race.providerRaceId, row.registrationId, changes, row.providerEventId);
    if (!outcome.ok) return failed(outcome.message, outcome);
    const fullyDone = !outcome.manual?.length;
    await db
      .update(updateRequests)
      .set({
        applyResult: outcome,
        registrationId: outcome.new_registration_id ?? row.registrationId,
        status: fullyDone ? "applied" : "approved",
        appliedAt: fullyDone ? new Date() : null,
        verifyStatus: fullyDone ? "waiting" : null,
      })
      .where(eq(updateRequests.id, row.id));
    if (fullyDone) await markVerifyPending();
    return fullyDone ? "applied" : "waiting";
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return failed(message, { ok: false, message });
  }
}

export type ReviewAction = "approve" | "reject" | "mark_applied" | "retry_apply";

/** Michelle's decision on the review page. */
export async function decide(
  requestId: string,
  action: ReviewAction,
  opts: { finalChanges?: RequestedChanges | null; note?: string } = {},
): Promise<{ ok: boolean; status?: UpdateStatus; error?: string }> {
  const rows = await db.select().from(updateRequests).where(eq(updateRequests.id, requestId)).limit(1);
  const row = rows[0];
  if (!row) return { ok: false, error: "Request not found." };
  const note = opts.note ? oneLine(opts.note, 500) : row.reviewerNote;

  if (action === "approve" || action === "reject") {
    if (!["needs_review", "awaiting_email"].includes(row.status)) {
      return { ok: false, error: `This request is already ${row.status.replace("_", " ")}.` };
    }
    await db
      .update(updateRequests)
      .set({
        status: action === "approve" ? "approved" : "rejected",
        decidedBy: "michelle",
        decidedAt: new Date(),
        reviewerNote: note,
        finalChanges: action === "approve" ? (opts.finalChanges ?? null) : null,
      })
      .where(eq(updateRequests.id, row.id));
    if (action === "approve") await tryApply(row.id);
  } else if (action === "mark_applied") {
    if (!["approved", "apply_failed"].includes(row.status)) return { ok: false, error: "Only approved requests can be marked done." };
    await db
      .update(updateRequests)
      .set({ status: "applied", appliedAt: new Date(), reviewerNote: note, verifyStatus: "waiting" })
      .where(eq(updateRequests.id, row.id));
    await markVerifyPending();
  } else if (action === "retry_apply") {
    if (row.status !== "apply_failed") return { ok: false, error: "Only failed writes can be retried." };
    await db.update(updateRequests).set({ status: "approved" }).where(eq(updateRequests.id, row.id));
    await tryApply(row.id);
  }
  const after = await db.select({ status: updateRequests.status }).from(updateRequests).where(eq(updateRequests.id, row.id));
  return { ok: true, status: after[0]?.status as UpdateStatus };
}

/** Requests for the review page, newest first. */
export async function listRequests(statuses: UpdateStatus[], limit = 200) {
  return db
    .select({ request: updateRequests, raceName: updateRaces.name, raceProviderId: updateRaces.providerRaceId })
    .from(updateRequests)
    .innerJoin(updateRaces, eq(updateRequests.raceId, updateRaces.id))
    .where(inArray(updateRequests.status, statuses))
    .orderBy(desc(updateRequests.createdAt))
    .limit(limit);
}

export async function listRaces(filter?: { acceptCrew?: boolean }) {
  const q = db.select().from(updateRaces);
  const rows = filter?.acceptCrew ? await q.where(and(eq(updateRaces.acceptCrew, true))) : await q;
  return rows.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
}
