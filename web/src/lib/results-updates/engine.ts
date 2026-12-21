import { and, desc, eq, gt, inArray, isNull, lt, sql } from "drizzle-orm";
import { db } from "@/db";
import { updateActions, updateMessages, updateRequests } from "@/db/schema";
import { assessImpact, changesAwardCategory, divisionsFromCrm, divisionsFromResults } from "./awards";
import { markWorkDue } from "./pending-flag";
import { notifyReviewer, sendRunnerConfirmation, siteUrl } from "./notify";
import { INFO_ASKS, confirmedRows, emailRunnerApplied, emailRunnerDeclined, emailRunnerMoreInfo, runnerContact } from "./outcome-email";
import { allowHitShared } from "./rate-limit";
import { getRace as getCrmRace, scoringForEvent, type UpdateRace } from "./races";
import {
  applyToRunSignup,
  getDistanceChoices,
  getPostedResultsFor,
  matchParticipant,
  type MatchResult,
  pickResultSet,
  runsignupWriteEnabled,
} from "./runsignup";
import { signConfirmToken } from "./tokens";
import type { AwardSource, Division, Impact, LookupKey, ParticipantRecord, RequestedChanges, ResultRow, StoredLookup, UpdateSource, UpdateStatus } from "./types";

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

/** The outcome, plus the saved request's id (server only: used to attach the runner's proof). */
export type Submitted = SubmitOutcome & { requestId?: string };

/**
 * The one reply every runner gets, whatever was found. It must not change with
 * what matched, or the form could be used to check who is registered, which
 * email is on a registration, or what age is on file.
 */
const RUNNER_GENERIC =
  "Thanks, we have your request. If it matched a registration, a confirmation link was emailed to the address on that registration, so check your inbox (and the inbox of any other address you may have signed up with). Otherwise the timing team will review it and reach you at the email you gave.";

/** Confirmation links one race can send in an hour, across every registration. */
const RACE_LINKS_PER_HOUR = 300;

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
  const finish = oneLine(r.finish_time, 20);
  if (finish) out.finish_time = finish;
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

/** A link to a public workout the runner pasted as proof. Kept as typed; only shown to the reviewer. */
export function sanitizeProofUrl(raw: unknown): string | null {
  const v = oneLine(raw, 300);
  return v || null;
}

/** "Verified update" (runner clicked their email link), "Crew update", or "Unverified update" (no registration matched). */
export function updateLabel(row: { source: string; registrationId: string | null; confirmedAt?: Date | string | null }): string {
  if (!row.registrationId) return "Unverified update";
  if (row.source === "crew") return "Crew update";
  // A registration matched, but the runner never tapped their confirmation link.
  return row.confirmedAt ? "Verified update" : "Unconfirmed update";
}

const GENDER_WORDS: Record<string, string> = { F: "Female", M: "Male", X: "Non-binary" };

/** A change as label and value pairs, for the timer's emails. */
export function changeRows(c: RequestedChanges, toEventName?: string | null): Array<[string, string]> {
  const rows: Array<[string, string]> = [];
  if (c.first_name !== undefined || c.last_name !== undefined) rows.push(["Change name to", [c.first_name, c.last_name].filter(Boolean).join(" ")]);
  if (c.age !== undefined) rows.push(["Change age to", String(c.age)]);
  if (c.gender !== undefined) rows.push(["Change gender to", GENDER_WORDS[c.gender] ?? c.gender]);
  if (c.bib !== undefined) rows.push(["Assign bib", c.bib]);
  if (c.event_id !== undefined) rows.push(["Move to results", toEventName || "A different distance (see the review page)"]);
  if (c.division !== undefined) rows.push(["Change division to", c.division]);
  if (c.finish_time !== undefined) rows.push(["Finish time they believe they ran", c.finish_time]);
  if (c.other !== undefined) rows.push(["In their own words", c.other]);
  return rows;
}

function senderWords(row: { source: string; submittedBy?: string | null }, confirmed = true): string {
  if (row.source === "crew") return `Crew${row.submittedBy ? ` (${row.submittedBy})` : ""}`;
  return confirmed ? "The runner (confirmed by email)" : "A runner (not confirmed)";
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
  // Names are compared exactly: "JOHN SMITH" to "John Smith" is a real fix.
  const sameName = (a: string, b: string) => a.trim() === b.trim();
  if (out.first_name !== undefined && sameName(out.first_name, p.first_name)) delete out.first_name;
  if (out.last_name !== undefined && sameName(out.last_name, p.last_name)) delete out.last_name;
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
  /** A workout link the runner pasted as proof. */
  proofUrl?: string | null;
  /** The runner attached a picture (saved by the caller once the request exists). */
  hasAttachment?: boolean;
}): Promise<Submitted> {
  const { source } = input;
  const first = input.races[0];
  if (!first?.providerRaceId) return { kind: "not_found", message: "This race isn't taking updates." };
  const providerRaceId = first.providerRaceId;
  let found: MatchResult;
  try {
    found = await matchParticipant(providerRaceId, input.key, input.contactEmail, { requireNameOrEmail: source === "runner" });
  } catch (err) {
    // RunSignup is down or refused us: the request is still kept, for Michelle to sort out.
    console.error("[results-updates] lookup failed", err instanceof Error ? err.message : err);
    return fileUnverified(input, "RunSignup could not be reached to look this person up, so nothing was checked.");
  }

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
  const runnerSent = (): SubmitOutcome => ({ kind: "awaiting_email", message: RUNNER_GENERIC });
  // Two bookings can share one RunSignup race (Saturday 5K, Sunday half): file it under the one with this distance.
  const race = input.races.find((r) => r.distances.some((d) => d.providerEventId === p.event_id)) ?? first;

  const asked: RequestedChanges = { ...input.changes };
  if (wearing) asked.bib = wearing;
  let moveTo: string | undefined;
  if (asked.event_id !== undefined) {
    const choice = (await getDistanceChoices(providerRaceId)).find((c) => c.event_id === asked.event_id);
    if (!choice) {
      return source === "runner"
        ? fileUnverified(input, "They picked results that are not part of this race.")
        : { kind: "not_found", message: "Those results aren't part of this race." };
    }
    // Already counted in those results (e.g. a "no swag" sign-up picking 5K): nothing to move.
    if (choice.event_ids.includes(p.event_id)) delete asked.event_id;
    else moveTo = choice.name;
  }
  const changes = onlyRealChanges(asked, p);
  if (!Object.keys(changes).length) {
    if (source !== "runner") return { kind: "no_change", message: "Nothing to change: the registration already has that." };
    // Nothing to change, but it is still kept and Michelle is told. The runner gets the usual reply.
    return fileUnverified(input, "A registration matched, but it already has the details that were asked for, so there was nothing to change.");
  }

  // Confirmation links are capped per registration so nobody's inbox can be flooded. Past the cap the
  // request is not dropped: it skips the link and waits for Michelle, who can approve it as usual.
  let limitNote = "";
  if (source === "runner") {
    if (!(await runnerEmailAllowed(providerRaceId, p.registration_id, new Date()))) {
      limitNote = "this registration was already sent a confirmation link in the last few minutes, or 3 today, so no new link went out.";
    } else if (!(await allowHitShared(`confirm-links:${providerRaceId}`, RACE_LINKS_PER_HOUR, 60 * 60 * 1000))) {
      limitNote = `this race has already sent ${RACE_LINKS_PER_HOUR} confirmation links in the last hour, so no new link went out.`;
    }
  }
  const overLimit = Boolean(limitNote);

  const [row] = await db
    .insert(updateRequests)
    .values({
      occurrenceId: race.occurrenceId,
      raceName: race.name,
      provider: "runsignup",
      providerRaceId,
      source,
      submittedBy: input.submittedBy ? oneLine(input.submittedBy, 60) || null : null,
      lookupKey: storedLookup(input),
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
                `Not confirmed by the runner: ${limitNote}`,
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
    await notifyReviewer({
      requestId: row.id,
      kind: "needs_you",
      subject: `Unconfirmed update needs approval: ${race.name}`,
      tone: "action",
      status: "Needs your approval",
      title: "Unconfirmed update",
      race: race.name,
      asked: changeRows(changes),
      details: [["From", "A runner (not confirmed)"], ["They entered", lookupWords(input.key)], ["Their email", input.contactEmail ?? ""], ...proofRows(input)],
      notes: [`It matched a registration, but ${limitNote} The runner did not confirm it.`],
      next: "Nothing was changed. Approve it or ask for more info under Needs you.",
    });
    return {
      kind: "awaiting_email",
      requestId: row.id,
      message: RUNNER_GENERIC,
    };
  }

  if (source === "runner") {
    const token = await signConfirmToken(row.id);
    const sent = await sendRunnerConfirmation(
      p.email!,
      race.name,
      `${siteUrl()}/results/update/confirm?token=${encodeURIComponent(token)}`,
      row.id,
      // Only what was typed on the form, so the person can see what they are agreeing to.
      confirmedRows(changes, moveTo),
    );
    if (!sent) {
      // The link never left: don't leave it waiting on an email nobody got.
      await db
        .update(updateRequests)
        .set({
          status: "needs_review",
          impact: {
            affects_awards: true,
            reasons: ["Not confirmed by the runner: the confirmation email could not be sent.", "Approve it to make the change, or reject it."],
            results_posted: false,
            award_source: "none",
            categories: [],
          } satisfies Impact,
        })
        .where(and(eq(updateRequests.id, row.id), eq(updateRequests.status, "awaiting_email")));
      await notifyReviewer({
        requestId: row.id,
        kind: "needs_you",
        subject: `Unconfirmed update needs approval: ${race.name}`,
        tone: "action",
        status: "Needs your approval",
        title: "Unconfirmed update",
        race: race.name,
        asked: changeRows(changes),
        details: [["From", "A runner (not confirmed)"], ["They entered", lookupWords(input.key)], ["Their email", input.contactEmail ?? ""], ...proofRows(input)],
        notes: ["It matched a registration, but the confirmation email could not be sent, so the runner did not confirm it."],
        next: "Nothing was changed. Approve it or ask for more info under Needs you.",
      });
      return { kind: "awaiting_email", message: RUNNER_GENERIC, requestId: row.id };
    }
    // No email to Michelle yet: one request, one email. If the runner hasn't
    // tapped the link after a while, alertUnconfirmed() tells her then.
    return { ...runnerSent(), requestId: row.id };
  }
  return { ...(await routeRequest(row.id)), requestId: row.id };
}

function storedLookup(input: { key: LookupKey; contactEmail?: string | null; proofUrl?: string | null }): StoredLookup {
  return {
    ...input.key,
    ...(input.contactEmail ? { contact_email: input.contactEmail } : {}),
    ...(input.proofUrl ? { proof_url: input.proofUrl } : {}),
  };
}

/** Lines for Michelle's email about any proof that came with the request. */
function proofRows(input: { proofUrl?: string | null; hasAttachment?: boolean }): Array<[string, string]> {
  return [
    ...(input.proofUrl ? ([["Workout link", input.proofUrl]] as Array<[string, string]>) : []),
    ...(input.hasAttachment ? ([["Photo", "Attached. Open the request on the review page to see it."]] as Array<[string, string]>) : []),
  ];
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
  /** What to tell a runner instead of the usual reply. */
  runnerMessage?: string,
): Promise<Submitted> {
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
  // Nothing specific was asked for: it is still kept, so no request is ever lost.
  if (!Object.keys(changes).length) changes.other = "(No specific change was entered.)";
  const [saved] = await db.insert(updateRequests).values({
    occurrenceId: race.occurrenceId,
    raceName: race.name,
    provider: "runsignup",
    providerRaceId: race.providerRaceId!,
    source: input.source,
    submittedBy: input.submittedBy ? oneLine(input.submittedBy, 60) || null : null,
    lookupKey: storedLookup(input),
    registrationId: null,
    providerEventId: null,
    requested: changes,
    before: moveTo ? { to_event_name: moveTo } : null,
    impact,
    note: input.note ? oneLine(input.note, 500) || null : null,
    status: "needs_review",
  }).returning({ id: updateRequests.id });
  await notifyReviewer({
    requestId: saved?.id,
    kind: "needs_you",
    subject: `Unverified update: ${race.name}`,
    tone: "action",
    status: "Needs you: we couldn't match this to a registration",
    title: "Unverified update",
    race: race.name,
    asked: changeRows(changes, moveTo),
    details: [["From", sender], ["They entered", lookupWords(input.key)], ["Their email", input.contactEmail ?? ""], ...proofRows(input)],
    notes: [reason],
    next: "Nothing was changed. Sort it out under Needs you.",
  });
  return input.source === "runner"
    ? { kind: "awaiting_email", message: runnerMessage ?? RUNNER_GENERIC, requestId: saved?.id }
    : { kind: "needs_review", message: "Sent to Michelle to sort out by hand.", requestId: saved?.id };
}

/**
 * Runner pressed Confirm. Marks the request confirmed (once) and says whether
 * it still has to be routed. The routing itself (award check, backup, write)
 * can take a while, so the caller runs routeRequest() after it has answered
 * the runner; if that never happens, the cron's routeOrphans() picks it up.
 */
export async function claimRunnerConfirm(requestId: string): Promise<{ outcome: SubmitOutcome; route: boolean }> {
  const claimed = await db
    .update(updateRequests)
    .set({ confirmedAt: new Date(), status: "needs_review" })
    .where(and(eq(updateRequests.id, requestId), eq(updateRequests.status, "awaiting_email")))
    .returning({ id: updateRequests.id });
  if (!claimed.length) {
    const row = await loadRequest(requestId);
    if (!row) return { outcome: { kind: "not_found", message: "This link is no longer valid." }, route: false };
    if (row.status === "rejected" && !row.confirmedAt) {
      return { outcome: { kind: "no_change", message: "This request was cancelled, so nothing will change." }, route: false };
    }
    return { outcome: { kind: "no_change", message: "This request was already confirmed. Thanks!" }, route: false };
  }
  return {
    outcome: {
      kind: "approved",
      message:
        "Thanks, confirmed. Fixes that don't affect an award show in the results within a few minutes. Anything that could affect an award goes to the timing team to review first.",
    },
    route: true,
  };
}

/** Runner clicked the email link and confirmed (kept for callers that want the routed outcome). */
export async function confirmRunnerRequest(requestId: string): Promise<SubmitOutcome> {
  const { outcome, route } = await claimRunnerConfirm(requestId);
  return route ? routeRequest(requestId) : outcome;
}

/**
 * What the confirm page shows before anything is pressed: the race and what
 * was asked for, in the words typed on the form. Nothing from the registration.
 */
export async function previewRunnerRequest(
  requestId: string,
): Promise<{ race: string; asked: Array<[string, string]>; open: boolean } | null> {
  const row = await loadRequest(requestId);
  if (!row || row.source !== "runner") return null;
  const to = (row.before as { to_event_name?: string } | null)?.to_event_name;
  return { race: row.raceName, asked: confirmedRows(row.requested as RequestedChanges, to), open: row.status === "awaiting_email" };
}

/** The person on the registration said "this wasn't me". Nothing changes; the timer is told. */
export async function cancelRunnerRequest(requestId: string): Promise<SubmitOutcome> {
  const cancelled = await db
    .update(updateRequests)
    .set({ status: "rejected", decidedBy: "runner (said it wasn't them)", decidedAt: new Date() })
    .where(and(eq(updateRequests.id, requestId), eq(updateRequests.status, "awaiting_email")))
    .returning();
  const row = cancelled[0];
  if (!row) return { kind: "no_change", message: "This request was already handled. Nothing more is needed." };
  const key = (row.lookupKey ?? {}) as StoredLookup;
  await notifyReviewer({
    requestId: row.id,
    kind: "not_me",
    subject: `Update cancelled by the registered runner: ${row.raceName}`,
    tone: "info",
    status: "Cancelled. Nothing was changed.",
    title: "Runner said it wasn't them",
    race: row.raceName,
    asked: changeRows(row.requested as RequestedChanges, (row.before as { to_event_name?: string } | null)?.to_event_name),
    details: [["They entered", lookupWords(key)], ["Email they typed", key.contact_email ?? ""]],
    notes: ["The confirmation link went to the email on the registration, and the person who opened it pressed This wasn't me. Someone else may have entered their bib or name."],
    next: "Nothing needed, unless you see this more than once for the same race.",
  });
  return { kind: "no_change", message: "Thanks for telling us. This request is cancelled and nothing will change." };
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
  if (c.finish_time !== undefined) parts.push(`finish time → ${c.finish_time}`);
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
    await notifyReviewer({
      requestId: row.id,
      kind: "needs_you",
      subject: `${updateLabel(row)} to do by hand: ${row.raceName}`,
      tone: "action",
      status: "To do by hand",
      title: updateLabel(row),
      race: row.raceName,
      asked: changeRows(changes),
      details: [["From", senderWords(row)], ["Bib", before.bib || "None on file"]],
      next: "This one is in their own words, so it can't be made automatically. It is on your To do by hand list.",
    });
    return {
      kind: "needs_review",
      message: row.source === "crew" ? "Sent to Michelle to handle by hand." : "Thanks, confirmed. The timing team will take a look.",
    };
  }

  let impact: Impact;
  let crmRace: UpdateRace | null = null;
  try {
    crmRace = await getCrmRace(row.occurrenceId);
    impact = await checkAwards({
      race: crmRace,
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

  // A runner changing their own age or gender before they have a posted result: nothing can be
  // compared yet, so it only goes through by itself when it keeps them in the same award category.
  if (
    !impact.affects_awards &&
    row.source === "runner" &&
    !impact.finisher &&
    (changes.age !== undefined || changes.gender !== undefined)
  ) {
    const was = (row.before ?? {}) as { age?: number | null; gender?: string | null };
    const moves = changesAwardCategory(was, changes, crmRace ? scoringForEvent(crmRace, row.providerEventId) : null);
    if (moves !== false) {
      impact = {
        ...impact,
        affects_awards: true,
        reasons: [
          moves
            ? "They have no posted result yet, and this would put them in a different award category when they finish."
            : "They have no posted result yet, and this race's award categories couldn't be read from the booking, so it can't be ruled out that this moves them into a different one.",
          ...impact.reasons,
        ],
      };
    }
  }

  // A finish time is never changed without a person looking at the proof.
  if (changes.finish_time !== undefined) {
    impact = {
      ...impact,
      affects_awards: true,
      reasons: [
        `Finish time correction: they say they finished in ${changes.finish_time}. Check their proof, then fix the time in scoring. Times are never changed automatically.`,
        ...impact.reasons,
      ],
    };
  }

  if (impact.affects_awards) {
    await db.update(updateRequests).set({ impact }).where(and(eq(updateRequests.id, row.id), eq(updateRequests.status, "needs_review")));
    await notifyReviewer({
      requestId: row.id,
      kind: "needs_you",
      subject: `${updateLabel(row)} needs approval: ${row.raceName}`,
      tone: "action",
      status: "Needs your approval",
      title: updateLabel(row),
      race: row.raceName,
      asked: changeRows(changes, (row.before as { to_event_name?: string } | null)?.to_event_name),
      details: [["From", senderWords(row)], ["Bib", before.bib || "None on file"], ["Their note", row.note ?? ""]],
      notes: impact.reasons,
      next: "Nothing was changed. Approve, decline or ask for more info under Needs you.",
    });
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
export async function tryApply(requestId: string, noteForRunner?: string | null): Promise<"applied" | "waiting" | "failed"> {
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
    await notifyReviewer({
      requestId: row.id,
      kind: "problem",
      subject: `Results update could not be written: ${row.raceName}`,
      tone: "problem",
      status: "Problem: the change did not save to RunSignup",
      title: "Update could not be written",
      race: row.raceName,
      asked: changeRows(changes, (row.before as { to_event_name?: string } | null)?.to_event_name),
      details: [["Bib", before.bib || "None on file"]],
      notes: [message],
      next: "Open the review page to try again, or make the change by hand.",
    });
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
    if (fullyDone) {
      await markWorkDue(now);
      // Tell the runner it is done: only the new details they asked for, never what was there before.
      await emailRunnerApplied(row, changes, noteForRunner);
    }
    return fullyDone ? "applied" : "waiting";
  } catch (err) {
    const raw = err instanceof Error ? err.message : String(err);
    // A timeout or dropped connection says nothing about whether RunSignup took the change.
    const unsure = /timed out|network error|non-JSON|HTTP 5\d\d/i.test(raw);
    const message = unsure ? `${raw} The change may or may not have gone through: check this person in RunSignup before retrying.` : raw;
    return failed(message, { ok: false, message });
  }
}

export type ReviewAction = "approve" | "reject" | "mark_applied" | "retry_apply" | "request_info";
const REVIEW_ACTIONS: ReviewAction[] = ["approve", "reject", "mark_applied", "retry_apply", "request_info"];
const ASKED_PREFIX = "Asked for more information";

/** Michelle's decision from the CRM review page. */
export async function decide(
  requestId: string,
  action: ReviewAction,
  opts: { actor: string; finalChanges?: RequestedChanges | null; note?: string; asks?: string[] },
): Promise<{ ok: boolean; status?: UpdateStatus; error?: string }> {
  const row = await loadRequest(requestId);
  if (!row) return { ok: false, error: "Request not found." };
  const note = opts.note ? oneLine(opts.note, 500) || row.reviewerNote : row.reviewerNote;
  const actor = oneLine(opts.actor, 80) || "reviewer";
  const now = new Date();
  /** What Michelle typed just now, which is what the runner is sent. */
  const typed = opts.note ? oneLine(opts.note, 500) : "";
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
    if (action === "approve") await tryApply(row.id, typed || null);
    else await emailRunnerDeclined(row, typed || null);
  } else if (action === "request_info") {
    // Ask the runner for proof or detail. The request stays where it is until Michelle decides.
    if (!["needs_review", "awaiting_email", "approved", "apply_failed"].includes(row.status)) return already;
    if (!runnerContact(row)) return { ok: false, error: "There is no email address for this person, so there is nobody to ask." };
    const asks = (opts.asks ?? []).filter((k) => Object.prototype.hasOwnProperty.call(INFO_ASKS, k));
    const sent = await emailRunnerMoreInfo(row, asks, typed || null);
    if (!sent) return { ok: false, error: "The email could not be sent. Nothing was changed." };
    const asked = [...asks.map((k) => INFO_ASKS[k]), typed].filter(Boolean).join("; ");
    await db
      .update(updateRequests)
      .set({ reviewerNote: `${ASKED_PREFIX} on ${now.toISOString().slice(0, 10)}: ${asked}`.slice(0, 900) })
      .where(eq(updateRequests.id, row.id));
  } else if (action === "mark_applied") {
    // Only fields that appear in posted results can be looked for afterwards.
    const done = (row.finalChanges ?? row.requested) as RequestedChanges;
    const checkable = Object.keys(done).some((k) => k !== "other" && k !== "division" && k !== "finish_time");
    const moved = await db
      .update(updateRequests)
      .set({ status: "applied", appliedAt: now, reviewerNote: note, verifyStatus: checkable ? "waiting" : null, verifyNextAt: checkable ? now : null })
      .where(and(eq(updateRequests.id, row.id), inArray(updateRequests.status, ["approved", "apply_failed"])))
      .returning({ id: updateRequests.id });
    if (!moved.length) return { ok: false, error: "Only approved requests can be marked done." };
    await markWorkDue(now);
    const kept = row.reviewerNote && !row.reviewerNote.startsWith(ASKED_PREFIX) ? row.reviewerNote : null;
    await emailRunnerApplied(row, done, typed || kept);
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
      const payload = (action.payload ?? {}) as { final_changes?: unknown; note?: unknown; asks?: unknown };
      const finalChanges = payload.final_changes ? sanitizeChanges(payload.final_changes) : null;
      if (payload.final_changes && !finalChanges) {
        result = { ok: false, error: "The edited values weren't valid (check the age is a number)." };
      } else {
        result = await decide(action.requestId, action.action as ReviewAction, {
          actor: action.actor,
          finalChanges,
          note: typeof payload.note === "string" ? payload.note : undefined,
          asks: Array.isArray(payload.asks) ? payload.asks.filter((a): a is string => typeof a === "string") : undefined,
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
    .returning({ id: updateRequests.id, raceName: updateRequests.raceName, before: updateRequests.before });
  for (const r of stuck) {
    const bib = (r.before as { bib?: string } | null)?.bib;
    await notifyReviewer({
      requestId: r.id,
      kind: "problem",
      subject: `Results update was interrupted: ${r.raceName}`,
      tone: "problem",
      status: "Problem: a change to RunSignup did not finish",
      title: "Update was interrupted",
      race: r.raceName,
      details: [["Bib", bib || "None on file"]],
      next: "Check this person in RunSignup before retrying. The change may already be there.",
    });
  }
  return stuck.length;
}

/** A request or decision left half-way this long was interrupted (a write is allowed two minutes). */
const ORPHAN_AFTER_MS = 3 * 60 * 1000;

/**
 * Cron: a request that was confirmed (or sent by crew) but never routed,
 * because the server stopped between the two steps. It shows as "needs
 * review" with no award check and no email to Michelle; route it now.
 */
export async function routeOrphans(now = new Date()): Promise<number> {
  const orphans = await db
    .select({ id: updateRequests.id })
    .from(updateRequests)
    .where(
      and(
        eq(updateRequests.status, "needs_review"),
        isNull(updateRequests.impact),
        sql`COALESCE(${updateRequests.confirmedAt}, ${updateRequests.createdAt}) < ${new Date(now.getTime() - ORPHAN_AFTER_MS)}`,
      ),
    )
    .orderBy(updateRequests.createdAt)
    .limit(25);
  for (const o of orphans) {
    try {
      await routeRequest(o.id);
    } catch (err) {
      console.error("[results-updates] could not route an interrupted request", err instanceof Error ? err.message : err);
    }
  }
  return orphans.length;
}

/**
 * Cron: a decision that was picked up but never finished (the server stopped
 * mid-way), so it has no result. An approval whose write never started is
 * carried out now; anything else is reported to Michelle to look at.
 */
export async function finishInterruptedActions(now = new Date()): Promise<number> {
  const stuck = await db
    .select()
    .from(updateActions)
    .where(and(lt(updateActions.processedAt, new Date(now.getTime() - ORPHAN_AFTER_MS)), isNull(updateActions.result)))
    .orderBy(updateActions.createdAt)
    .limit(25);
  for (const action of stuck) {
    const row = await loadRequest(action.requestId);
    let result: { ok: boolean; status?: UpdateStatus; error?: string };
    try {
      if (row && (action.action === "approve" || action.action === "retry_apply") && row.status === "approved" && !row.applyResult && row.registrationId) {
        await tryApply(row.id);
        result = { ok: true, status: (await loadRequest(row.id))?.status as UpdateStatus };
      } else {
        result = { ok: false, status: row?.status as UpdateStatus | undefined, error: "This decision was interrupted before it finished." };
        if (row && row.status !== "applying") {
          await notifyReviewer({
            requestId: row.id,
            kind: "problem",
            subject: `A results update decision was interrupted: ${row.raceName}`,
            tone: "problem",
            status: "Problem: your decision may not have been carried out",
            title: "Decision was interrupted",
            race: row.raceName,
            details: [["Your decision", action.action.replace(/_/g, " ")], ["The request is now", row.status.replace(/_/g, " ")]],
            next: "Open the review page and check this request. If it still shows its buttons, press the one you meant again.",
          });
        }
      }
    } catch (err) {
      console.error("[results-updates] could not finish an interrupted decision", err instanceof Error ? err.message : err);
      result = { ok: false, error: "This decision was interrupted and could not be finished." };
    }
    await db.update(updateActions).set({ result }).where(and(eq(updateActions.id, action.id), isNull(updateActions.result)));
  }
  return stuck.length;
}

/** How long a runner gets to tap their confirmation link before Michelle is told it is still waiting. */
export const UNCONFIRMED_ALERT_MS = 30 * 60_000;

/**
 * A runner's request that matched a registration but was never confirmed by
 * email. Michelle is told once, after UNCONFIRMED_ALERT_MS, so a request can
 * never sit unseen. (Requests older than a day are left alone: their link has
 * expired and they predate this alert.)
 */
export async function alertUnconfirmed(now = new Date()): Promise<number> {
  const waiting = await db
    .select()
    .from(updateRequests)
    .where(
      and(
        eq(updateRequests.status, "awaiting_email"),
        lt(updateRequests.createdAt, new Date(now.getTime() - UNCONFIRMED_ALERT_MS)),
        gt(updateRequests.createdAt, new Date(now.getTime() - 24 * 60 * 60_000)),
        sql`NOT EXISTS (SELECT 1 FROM ${updateMessages} m WHERE m.request_id = ${updateRequests.id} AND m.audience = 'timer')`,
      ),
    )
    .limit(25);
  for (const row of waiting) {
    const key = (row.lookupKey ?? {}) as StoredLookup;
    await notifyReviewer({
      requestId: row.id,
      kind: "unconfirmed",
      subject: `Runner hasn't confirmed an update: ${row.raceName}`,
      tone: "action",
      status: "Waiting on the runner for 30 minutes. Your call.",
      title: "Unconfirmed update",
      race: row.raceName,
      asked: changeRows(row.requested as RequestedChanges, (row.before as { to_event_name?: string } | null)?.to_event_name),
      details: [
        ["From", "A runner (not confirmed yet)"],
        ["They entered", lookupWords(key)],
        ["Email they typed", key.contact_email ?? ""],
        ["Workout link", key.proof_url ?? ""],
      ],
      notes: ["It matched a registration and a confirmation link went to the email on that registration, but nobody has tapped it."],
      next: "Nothing was changed. Approve it yourself under Waiting on runner, or leave it and it applies if they confirm.",
    });
  }
  return waiting.length;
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
