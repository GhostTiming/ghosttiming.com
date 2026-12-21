import { and, desc, eq, gt, inArray, isNull, lt, sql } from "drizzle-orm";
import { db } from "@/db";
import { updateActions, updateRequests } from "@/db/schema";
import { assessImpact, divisionsFromCrm, divisionsFromResults } from "./awards";
import { markWorkDue } from "./pending-flag";
import { notifyReviewer, sendRunnerConfirmation, siteUrl } from "./notify";
import { getRace as getCrmRace, scoringForEvent, type UpdateRace } from "./races";
import {
  applyToRunSignup,
  getDistanceChoices,
  getPostedResultsFor,
  matchParticipant,
  pickResultSet,
  runsignupWriteEnabled,
} from "./runsignup";
import { signConfirmToken } from "./tokens";
import type { AwardSource, Division, Impact, LookupKey, ParticipantRecord, RequestedChanges, ResultRow, UpdateSource, UpdateStatus } from "./types";

/**
 * The one approval engine for results updates.
 *
 * submitUpdate() takes a request from any source, finds the participant, and
 * either queues it for the runner's email confirmation (runners) or routes it
 * straight away (crews). routeRequest() runs the award check: no award change
 * → approved automatically and written to RunSignup; award change → waits for
 * Michelle in the CRM. Her decisions arrive through runAction().
 *
 * Every status change is a single conditional UPDATE, so a double click, a
 * retried request or two servers handling the same thing can't write to
 * RunSignup twice.
 */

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
  "Thanks, we have your request. If it matched a registration under a different email address, a confirmation link went to that address, so check that inbox. Otherwise the timing team will review it and reach you at the email you gave.";

/** A runner's registration gets at most this many confirmation emails a day, and one every few minutes. */
const RUNNER_EMAILS_PER_DAY = 3;
const RUNNER_EMAIL_GAP_MS = 5 * 60 * 1000;
/** A write that has been "in progress" this long was interrupted. */
const STUCK_APPLY_MS = 5 * 60 * 1000;

function oneLine(v: unknown, max: number): string {
  if (typeof v !== "string") return "";
  return v.replace(/[\u0000-\u001F\u007F<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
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
  const other = oneLine(r.other, 1000);
  if (other) out.other = other;
  return Object.keys(out).length ? out : null;
}

export function sanitizeLookup(raw: unknown): LookupKey | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const key: LookupKey = {};
  const bib = oneLine(r.bib, 12);
  if (bib) {
    if (!/^[A-Za-z0-9-]+$/.test(bib)) return null;
    key.bib = bib;
  }
  const first = oneLine(r.first_name, 60);
  const last = oneLine(r.last_name, 60);
  if (first && last) {
    key.first_name = first;
    key.last_name = last;
  }
  return key.bib || key.first_name ? key : null;
}

/** A contact email a runner typed. Null when it isn't a usable address. */
export function sanitizeEmail(raw: unknown): string | null {
  const v = oneLine(raw, 120).toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v) ? v : null;
}

/** "Verified update" (runner clicked their email link), "Crew update", or "Unverified update" (no registration matched). */
export function updateLabel(row: { source: string; registrationId: string | null }): string {
  if (!row.registrationId) return "Unverified update";
  return row.source === "crew" ? "Crew update" : "Verified update";
}

function lookupWords(key: LookupKey): string {
  return [key.bib ? `bib ${key.bib}` : "", key.first_name && key.last_name ? `the name ${key.first_name} ${key.last_name}` : ""]
    .filter(Boolean)
    .join(" and ");
}

/** Drop fields that already match the registration. */
export function onlyRealChanges(changes: RequestedChanges, p: ParticipantRecord): RequestedChanges {
  const out: RequestedChanges = { ...changes };
  const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
  if (out.first_name !== undefined && same(out.first_name, p.first_name)) delete out.first_name;
  if (out.last_name !== undefined && same(out.last_name, p.last_name)) delete out.last_name;
  if (out.age !== undefined && out.age === p.age) delete out.age;
  if (out.gender !== undefined && same(out.gender, p.gender)) delete out.gender;
  if (out.bib !== undefined && out.bib === p.bib) delete out.bib;
  if (out.event_id !== undefined && out.event_id === p.event_id) delete out.event_id;
  return out;
}

/** The registration's current values for the fields being changed (reviewer only; no email, no date of birth). */
function snapshotBefore(p: ParticipantRecord, moveTo?: string) {
  return {
    ...(moveTo ? { to_event_name: moveTo } : {}),
    bib: p.bib,
    first_name: p.first_name,
    last_name: p.last_name,
    age: p.age,
    gender: p.gender,
    event_id: p.event_id,
    event_name: p.event_name ?? null,
  };
}

async function loadRequest(id: string): Promise<UpdateRequest | null> {
  const rows = await db.select().from(updateRequests).where(eq(updateRequests.id, id)).limit(1);
  return rows[0] ?? null;
}

/** Has this registration been sent too many confirmation emails lately? */
async function runnerEmailAllowed(providerRaceId: string, registrationId: string, now: Date): Promise<boolean> {
  const recent = await db
    .select({ createdAt: updateRequests.createdAt })
    .from(updateRequests)
    .where(
      and(
        eq(updateRequests.providerRaceId, providerRaceId),
        eq(updateRequests.registrationId, registrationId),
        eq(updateRequests.source, "runner"),
        gt(updateRequests.createdAt, new Date(now.getTime() - 24 * 60 * 60 * 1000)),
      ),
    )
    .orderBy(desc(updateRequests.createdAt))
    .limit(RUNNER_EMAILS_PER_DAY);
  if (recent.length >= RUNNER_EMAILS_PER_DAY) return false;
  return !recent[0] || now.getTime() - recent[0].createdAt.getTime() >= RUNNER_EMAIL_GAP_MS;
}

export async function submitUpdate(input: {
  /** The booked race. For a runner link shared by two bookings, pass every candidate. */
  races: UpdateRace[];
  source: UpdateSource;
  submittedBy?: string;
  key: LookupKey;
  changes: RequestedChanges;
  note?: string;
  /** Runner's own email, so Michelle can follow up when nothing matched. */
  contactEmail?: string | null;
  /** Crew: file it for Michelle even though no registration matched. */
  sendAnyway?: boolean;
}): Promise<SubmitOutcome> {
  const { source } = input;
  const first = input.races[0];
  if (!first?.providerRaceId) return { kind: "not_found", message: "This race isn't taking updates." };
  const providerRaceId = first.providerRaceId;
  const found = await matchParticipant(providerRaceId, input.key, input.contactEmail);

  // No single registration to work on: nobody is turned away. Runners always, crew when they ask, go to Michelle unverified.
  const noMatch = !found.match
    ? found.reason
    : source === "runner" && !found.match.email
      ? "The registration that matched has no email address, so the runner could not be sent a confirmation link."
      : null;
  if (noMatch || !found.match) {
    if (source === "runner" || input.sendAnyway) return fileUnverified(input, noMatch ?? "No match.");
    return /more than one/i.test(noMatch ?? "")
      ? { kind: "ambiguous", message: "More than one registration matches that. Add the bib number, or check the spelling." }
      : { kind: "not_found", message: "No single registration matches that. Check the bib and the spelling of the name." };
  }

  const p = found.match;
  // Found by name while wearing a bib that isn't on their registration: the fix is to give them that bib.
  const wearing = found.how === "name" && input.key.bib && input.key.bib !== p.bib ? input.key.bib : undefined;
  // The email typed is the one on the registration: they can be told plainly that a link is coming.
  const ownEmail = Boolean(input.contactEmail && p.email && input.contactEmail.trim().toLowerCase() === p.email.trim().toLowerCase());
  const runnerSent = (): SubmitOutcome => ({
    kind: "awaiting_email",
    message: ownEmail ? `We found your registration and emailed a confirmation link to ${input.contactEmail}. Click it to finish. Nothing changes until you do.` : RUNNER_GENERIC,
  });
  // Two bookings can share one RunSignup race (Saturday 5K, Sunday half): file it under the one with this distance.
  const race = input.races.find((r) => r.distances.some((d) => d.providerEventId === p.event_id)) ?? first;

  const asked: RequestedChanges = { ...input.changes };
  if (wearing) asked.bib = wearing;
  let moveTo: string | undefined;
  if (asked.event_id !== undefined) {
    const choice = (await getDistanceChoices(providerRaceId)).find((c) => c.event_id === asked.event_id);
    if (!choice) {
      return source === "runner"
        ? { kind: "awaiting_email", message: RUNNER_GENERIC }
        : { kind: "not_found", message: "Those results aren't part of this race." };
    }
    // Already counted in those results (e.g. a "no swag" sign-up picking 5K): nothing to move.
    if (choice.event_ids.includes(p.event_id)) delete asked.event_id;
    else moveTo = choice.name;
  }
  const changes = onlyRealChanges(asked, p);
  if (!Object.keys(changes).length) {
    if (source !== "runner") return { kind: "no_change", message: "Nothing to change: the registration already has that." };
    if (ownEmail) {
      return {
        kind: "no_change",
        message: "We found your registration and it already has those details, so there was nothing to change. If something else is wrong, describe it under Something else and send again.",
      };
    }
    // Not their own email: say nothing about the registration, and let a person look.
    return fileUnverified(input, "A registration matched, but it already has the details that were asked for, so there was nothing to change.");
  }

  // Confirmation links are capped per registration so nobody's inbox can be flooded. Past the cap the
  // request is not dropped: it skips the link and waits for Michelle, who can approve it as usual.
  const overLimit = source === "runner" && !(await runnerEmailAllowed(providerRaceId, p.registration_id, new Date()));

  const [row] = await db
    .insert(updateRequests)
    .values({
      occurrenceId: race.occurrenceId,
      raceName: race.name,
      provider: "runsignup",
      providerRaceId,
      source,
      submittedBy: input.submittedBy ? oneLine(input.submittedBy, 60) || null : null,
      lookupKey: input.contactEmail ? { ...input.key, contact_email: input.contactEmail } : input.key,
      registrationId: p.registration_id,
      providerEventId: p.event_id,
      requested: changes,
      before: snapshotBefore(p, moveTo),
      note: input.note ? oneLine(input.note, 500) || null : null,
      status: source === "runner" && !overLimit ? "awaiting_email" : "needs_review",
      ...(overLimit
        ? {
            impact: {
              affects_awards: true,
              reasons: [
                "Not confirmed by the runner: this registration was already sent a confirmation link in the last few minutes, or 3 today, so no new link went out.",
                "Approve it to make the change, or reject it.",
              ],
              results_posted: false,
              award_source: "none",
              categories: [],
            } satisfies Impact,
          }
        : {}),
    })
    .returning();

  if (overLimit) {
    await notifyReviewer(`Unconfirmed update needs approval: ${race.name}`, [
      `A runner entered ${lookupWords(input.key)} and asked: ${describeChanges(changes)}`,
      "It matched a registration, but that registration has already been sent the most confirmation links allowed for now, so no link went out and the runner did not confirm it.",
      input.contactEmail ? `Their email: ${input.contactEmail}` : "",
      "Nothing was changed. It is waiting under Needs you on the review page.",
    ].filter(Boolean));
    return {
      kind: "awaiting_email",
      message: ownEmail
        ? "We found your registration and have your request. You've sent a few updates already, so this one went straight to the timing team to review. There is no link to click this time."
        : RUNNER_GENERIC,
    };
  }

  if (source === "runner") {
    const token = await signConfirmToken(row.id);
    await sendRunnerConfirmation(p.email!, race.name, `${siteUrl()}/results/update/confirm?token=${encodeURIComponent(token)}`);
    return runnerSent();
  }
  return routeRequest(row.id);
}

/**
 * A request nobody could be matched to (not registered, no bib yet, a typo, or
 * two people with the same name). It skips the confirmation link and goes to
 * Michelle to sort out, marked unverified. The submitter is told the same
 * thing either way, so the form never reveals who is registered.
 */
async function fileUnverified(
  input: Parameters<typeof submitUpdate>[0],
  reason: string,
): Promise<SubmitOutcome> {
  const race = input.races[0];
  const changes: RequestedChanges = { ...input.changes };
  let moveTo: string | undefined;
  if (changes.event_id !== undefined) {
    const choice = (await getDistanceChoices(race.providerRaceId!).catch(() => [])).find((c) => c.event_id === changes.event_id);
    if (choice) moveTo = choice.name;
    else delete changes.event_id;
  }
  const impact: Impact = {
    affects_awards: true,
    reasons: [`Unverified: ${reason}`, "Nothing was checked or changed. Approve it to put it on your do-by-hand list, or reject it."],
    results_posted: false,
    award_source: "none",
    categories: [],
  };
  const sender = input.source === "crew" ? `Crew${input.submittedBy ? ` (${oneLine(input.submittedBy, 60)})` : ""}` : "A runner";
  // Only a name and the bib they wore: the ask is to get that bib on file.
  if (!Object.keys(changes).length && input.key.bib && input.key.first_name) changes.bib = input.key.bib;
  if (!Object.keys(changes).length) {
    return input.source === "runner" ? { kind: "awaiting_email", message: RUNNER_GENERIC } : { kind: "no_change", message: "Nothing to send." };
  }
  await db.insert(updateRequests).values({
    occurrenceId: race.occurrenceId,
    raceName: race.name,
    provider: "runsignup",
    providerRaceId: race.providerRaceId!,
    source: input.source,
    submittedBy: input.submittedBy ? oneLine(input.submittedBy, 60) || null : null,
    lookupKey: input.contactEmail ? { ...input.key, contact_email: input.contactEmail } : input.key,
    registrationId: null,
    providerEventId: null,
    requested: changes,
    before: moveTo ? { to_event_name: moveTo } : null,
    impact,
    note: input.note ? oneLine(input.note, 500) || null : null,
    status: "needs_review",
  });
  await notifyReviewer(`Unverified update: ${race.name}`, [
    `${sender} entered ${lookupWords(input.key)} and asked: ${describeChanges(changes)}`,
    reason,
    input.contactEmail ? `Their email: ${input.contactEmail}` : "",
    "Nothing was changed. It is waiting under Needs you on the review page.",
  ].filter(Boolean));
  return input.source === "runner"
    ? { kind: "awaiting_email", message: RUNNER_GENERIC }
    : { kind: "needs_review", message: "Sent to Michelle to sort out by hand." };
}

/** Runner clicked the email link. */
export async function confirmRunnerRequest(requestId: string): Promise<SubmitOutcome> {
  const claimed = await db
    .update(updateRequests)
    .set({ confirmedAt: new Date(), status: "needs_review" })
    .where(and(eq(updateRequests.id, requestId), eq(updateRequests.status, "awaiting_email")))
    .returning({ id: updateRequests.id });
  if (!claimed.length) {
    const row = await loadRequest(requestId);
    if (!row) return { kind: "not_found", message: "This link is no longer valid." };
    return { kind: "no_change", message: "This request was already confirmed. Thanks!" };
  }
  return routeRequest(requestId);
}

export function describeChanges(c: RequestedChanges): string {
  const parts: string[] = [];
  if (c.first_name !== undefined || c.last_name !== undefined) {
    parts.push(`name → ${[c.first_name, c.last_name].filter(Boolean).join(" ")}`);
  }
  if (c.age !== undefined) parts.push(`age → ${c.age}`);
  if (c.gender !== undefined) parts.push(`gender → ${c.gender}`);
  if (c.bib !== undefined) parts.push(`assign bib ${c.bib}`);
  if (c.event_id !== undefined) parts.push("distance change");
  if (c.division !== undefined) parts.push(`division → ${c.division}`);
  if (c.other !== undefined) parts.push(`something else: "${c.other}"`);
  return parts.join(", ");
}

/**
 * Read the race's award categories and check the change against them.
 * Categories come from the posted results; the CRM's scoring setup fills in
 * how many places win, and stands in when results carry no divisions.
 */
export async function checkAwards(input: {
  race: UpdateRace | null;
  providerRaceId: string;
  providerEventId: string | null;
  bib: string | null;
  changes: RequestedChanges;
}): Promise<Impact> {
  const { changes } = input;
  let rows: ResultRow[] = [];
  let divisions: Division[] = [];
  let source: AwardSource = "none";
  let posted = false;
  if ((changes.age !== undefined || changes.gender !== undefined) && input.providerEventId) {
    const sets = await getPostedResultsFor(input.providerRaceId, input.providerEventId);
    const set = pickResultSet(sets, input.bib);
    if (set) {
      posted = true;
      rows = set.rows;
      const crm = input.race ? scoringForEvent(input.race, input.providerEventId) : null;
      divisions = divisionsFromResults(set.divisions, rows, crm);
      if (divisions.length) source = "posted_results";
      else if (crm) {
        const built = divisionsFromCrm(rows, crm);
        rows = built.rows;
        divisions = built.divisions;
        if (divisions.length) source = "crm_scoring";
      }
    }
  }
  return assessImpact({ rows, divisions, source, bib: input.bib, changes, resultsPosted: posted });
}

/** Award check, then approve automatically or send to Michelle. */
export async function routeRequest(requestId: string): Promise<SubmitOutcome> {
  const row = await loadRequest(requestId);
  if (!row) return { kind: "not_found", message: "Request not found." };
  if (row.status !== "needs_review") return { kind: "no_change", message: "This request was already handled." };
  const changes = row.requested as RequestedChanges;
  const before = (row.before ?? {}) as { bib?: string };

  // Only a typed "something else": there is nothing to check or write, so it goes straight to the do-by-hand list.
  if (Object.keys(changes).every((k) => k === "other")) {
    const impact: Impact = {
      affects_awards: false,
      reasons: ["Typed in their own words: read it and handle it by hand."],
      results_posted: false,
      award_source: "none",
      categories: [],
    };
    const moved = await db
      .update(updateRequests)
      .set({ impact, status: "approved", decidedBy: "auto", decidedAt: new Date() })
      .where(and(eq(updateRequests.id, row.id), eq(updateRequests.status, "needs_review")))
      .returning({ id: updateRequests.id });
    if (!moved.length) return { kind: "no_change", message: "This request was already handled." };
    await notifyReviewer(`${updateLabel(row)} to do by hand: ${row.raceName}`, [
      `${row.source === "crew" ? `Crew${row.submittedBy ? ` (${row.submittedBy})` : ""}` : "Runner (email confirmed)"} wrote: "${changes.other ?? ""}"`,
      `Bib ${before.bib || "?"}`,
      "It is on the To do by hand list on the review page.",
    ]);
    return {
      kind: "needs_review",
      message: row.source === "crew" ? "Sent to Michelle to handle by hand." : "Thanks, confirmed. The timing team will take a look.",
    };
  }

  let impact: Impact;
  try {
    impact = await checkAwards({
      race: await getCrmRace(row.occurrenceId),
      providerRaceId: row.providerRaceId,
      providerEventId: row.providerEventId,
      bib: changes.bib ?? (before.bib || null),
      changes,
    });
  } catch (err) {
    // Could not read results: be safe and send it to Michelle.
    impact = {
      affects_awards: true,
      reasons: [`Could not check the results (${err instanceof Error ? err.message : "error"}), so this was sent for review.`],
      results_posted: false,
      award_source: "none",
      categories: [],
    };
  }

  if (impact.affects_awards) {
    await db.update(updateRequests).set({ impact }).where(and(eq(updateRequests.id, row.id), eq(updateRequests.status, "needs_review")));
    await notifyReviewer(`${updateLabel(row)} needs approval: ${row.raceName}`, [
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

  const approved = await db
    .update(updateRequests)
    .set({ impact, status: "approved", decidedBy: "auto", decidedAt: new Date() })
    .where(and(eq(updateRequests.id, row.id), eq(updateRequests.status, "needs_review")))
    .returning({ id: updateRequests.id });
  if (!approved.length) return { kind: "no_change", message: "This request was already handled." };
  const applied = await tryApply(row.id);
  if (applied === "applied") {
    return {
      kind: "applied",
      message: "Done. This doesn't change any awards, so it's been updated in RunSignup and will show in results shortly.",
    };
  }
  return {
    kind: "approved",
    message: "Approved (no award changes). It's on the timer's list and will show in results once it's entered.",
  };
}

/**
 * Write an approved request to RunSignup, if direct writes are on.
 * Claims the request first (approved → applying), so it can only be written once.
 */
export async function tryApply(requestId: string): Promise<"applied" | "waiting" | "failed"> {
  if (!runsignupWriteEnabled()) return "waiting";
  const claimed = await db
    .update(updateRequests)
    .set({ status: "applying", applyStartedAt: new Date() })
    .where(and(eq(updateRequests.id, requestId), eq(updateRequests.status, "approved")))
    .returning();
  const row = claimed[0];
  if (!row) return "waiting";
  const changes = (row.finalChanges ?? row.requested) as RequestedChanges;
  const before = (row.before ?? {}) as { bib?: string };
  const finish = (set: Partial<typeof updateRequests.$inferInsert>) =>
    db.update(updateRequests).set(set).where(and(eq(updateRequests.id, row.id), eq(updateRequests.status, "applying")));
  const failed = async (message: string, applyResult: unknown) => {
    await finish({ status: "apply_failed", applyResult });
    await notifyReviewer(`Results update could not be written: ${row.raceName}`, [
      `Bib ${before.bib || "?"}: ${describeChanges(changes)}`,
      message,
      "Open the review page to retry or make the change by hand.",
    ]);
    return "failed" as const;
  };
  if (!row.registrationId || !row.providerEventId) {
    // Unverified request Michelle accepted: there is no registration to write to, so it is hers to enter.
    await finish({ status: "approved", applyResult: { ok: true, message: "No matching registration: enter this by hand.", manual: [describeChanges(changes)] } });
    return "waiting";
  }
  try {
    const outcome = await applyToRunSignup(row.providerRaceId, row.registrationId, changes, row.providerEventId);
    if (!outcome.ok) return failed(outcome.message, outcome);
    const fullyDone = !outcome.manual?.length;
    const now = new Date();
    await finish({
      applyResult: outcome,
      registrationId: outcome.new_registration_id ?? row.registrationId,
      // A part that has to be done by hand (division) keeps it on the do-by-hand list.
      status: fullyDone ? "applied" : "approved",
      appliedAt: fullyDone ? now : null,
      verifyStatus: fullyDone ? "waiting" : null,
      verifyNextAt: fullyDone ? now : null,
    });
    if (fullyDone) await markWorkDue(now);
    return fullyDone ? "applied" : "waiting";
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return failed(message, { ok: false, message });
  }
}

export type ReviewAction = "approve" | "reject" | "mark_applied" | "retry_apply";
const REVIEW_ACTIONS: ReviewAction[] = ["approve", "reject", "mark_applied", "retry_apply"];

/** Michelle's decision from the CRM review page. */
export async function decide(
  requestId: string,
  action: ReviewAction,
  opts: { actor: string; finalChanges?: RequestedChanges | null; note?: string },
): Promise<{ ok: boolean; status?: UpdateStatus; error?: string }> {
  const row = await loadRequest(requestId);
  if (!row) return { ok: false, error: "Request not found." };
  const note = opts.note ? oneLine(opts.note, 500) || row.reviewerNote : row.reviewerNote;
  const actor = oneLine(opts.actor, 80) || "reviewer";
  const now = new Date();
  const already = { ok: false, error: `This request is already ${row.status.replace(/_/g, " ")}.` };

  if (action === "approve" || action === "reject") {
    const moved = await db
      .update(updateRequests)
      .set({
        status: action === "approve" ? "approved" : "rejected",
        decidedBy: actor,
        decidedAt: now,
        reviewerNote: note,
        finalChanges: action === "approve" ? (opts.finalChanges ?? null) : null,
      })
      .where(and(eq(updateRequests.id, row.id), inArray(updateRequests.status, ["needs_review", "awaiting_email"])))
      .returning({ id: updateRequests.id });
    if (!moved.length) return already;
    if (action === "approve") await tryApply(row.id);
  } else if (action === "mark_applied") {
    // Only fields that appear in posted results can be looked for afterwards.
    const done = (row.finalChanges ?? row.requested) as RequestedChanges;
    const checkable = Object.keys(done).some((k) => k !== "other" && k !== "division");
    const moved = await db
      .update(updateRequests)
      .set({ status: "applied", appliedAt: now, reviewerNote: note, verifyStatus: checkable ? "waiting" : null, verifyNextAt: checkable ? now : null })
      .where(and(eq(updateRequests.id, row.id), inArray(updateRequests.status, ["approved", "apply_failed"])))
      .returning({ id: updateRequests.id });
    if (!moved.length) return { ok: false, error: "Only approved requests can be marked done." };
    await markWorkDue(now);
  } else if (action === "retry_apply") {
    const moved = await db
      .update(updateRequests)
      .set({ status: "approved" })
      .where(and(eq(updateRequests.id, row.id), eq(updateRequests.status, "apply_failed")))
      .returning({ id: updateRequests.id });
    if (!moved.length) return { ok: false, error: "Only failed writes can be retried." };
    await tryApply(row.id);
  }
  const after = await loadRequest(row.id);
  return { ok: true, status: after?.status as UpdateStatus };
}

/**
 * Run one decision queued by the CRM. Claims it first, so it runs once however
 * many times it is asked for.
 */
export async function runAction(actionId: string): Promise<{ ok: boolean; status?: UpdateStatus; error?: string; skipped?: boolean }> {
  const claimed = await db
    .update(updateActions)
    .set({ processedAt: new Date() })
    .where(and(eq(updateActions.id, actionId), isNull(updateActions.processedAt)))
    .returning();
  const action = claimed[0];
  if (!action) return { ok: true, skipped: true };
  let result: { ok: boolean; status?: UpdateStatus; error?: string };
  try {
    if (!REVIEW_ACTIONS.includes(action.action as ReviewAction)) {
      result = { ok: false, error: "Unknown action." };
    } else {
      const payload = (action.payload ?? {}) as { final_changes?: unknown; note?: unknown };
      const finalChanges = payload.final_changes ? sanitizeChanges(payload.final_changes) : null;
      if (payload.final_changes && !finalChanges) {
        result = { ok: false, error: "The edited values weren't valid (check the age is a number)." };
      } else {
        result = await decide(action.requestId, action.action as ReviewAction, {
          actor: action.actor,
          finalChanges,
          note: typeof payload.note === "string" ? payload.note : undefined,
        });
      }
    }
  } catch (err) {
    console.error("[results-updates] action failed", err instanceof Error ? err.message : err);
    result = { ok: false, error: "Something went wrong running this. Check the request before trying again." };
  }
  await db.update(updateActions).set({ result }).where(eq(updateActions.id, action.id));
  return result;
}

/** Cron: run decisions the CRM queued but could not hand over (site was unreachable). */
export async function runQueuedActions(now = new Date()): Promise<number> {
  const waiting = await db
    .select({ id: updateActions.id })
    .from(updateActions)
    .where(and(isNull(updateActions.processedAt), lt(updateActions.createdAt, new Date(now.getTime() - 20_000))))
    .orderBy(updateActions.createdAt)
    .limit(25);
  for (const a of waiting) await runAction(a.id);
  return waiting.length;
}

/**
 * Cron: a write that never finished (the server stopped mid-way) is marked
 * failed and Michelle is told to check RunSignup before retrying, because the
 * change may or may not have gone through.
 */
export async function failStuckApplies(now = new Date()): Promise<number> {
  const stuck = await db
    .update(updateRequests)
    .set({
      status: "apply_failed",
      applyResult: { ok: false, message: "The write was interrupted. Check this person in RunSignup before retrying: the change may already be there." },
    })
    .where(and(eq(updateRequests.status, "applying"), lt(updateRequests.applyStartedAt, new Date(now.getTime() - STUCK_APPLY_MS))))
    .returning({ raceName: updateRequests.raceName, before: updateRequests.before });
  for (const r of stuck) {
    const bib = (r.before as { bib?: string } | null)?.bib;
    await notifyReviewer(`Results update was interrupted: ${r.raceName}`, [
      `Bib ${bib || "?"}: the write to RunSignup did not finish.`,
      "Check this person in RunSignup before retrying. The change may already be there.",
    ]);
  }
  return stuck.length;
}

/** How many unprocessed decisions and unfinished writes exist (cron uses this to decide when to look again). */
export async function hasOpenWork(): Promise<boolean> {
  const result = await db.execute(sql`
    SELECT (
      EXISTS (SELECT 1 FROM update_actions WHERE processed_at IS NULL)
      OR EXISTS (SELECT 1 FROM update_requests WHERE status = 'applying')
    ) AS open`);
  return Boolean(result.rows[0]?.open);
}
