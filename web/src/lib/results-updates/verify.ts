import { and, asc, eq, inArray, isNull, lte, or } from "drizzle-orm";
import { db } from "@/db";
import { updateRequests } from "@/db/schema";
import { changeRows, updateLabel } from "./engine";
import { notifyReviewer } from "./notify";
import { getPostedResultsFor } from "./runsignup";

const label = (r: { source: string; registrationId: string | null; confirmedAt?: Date | null }) => updateLabel(r);
import type { RequestedChanges, ResultRow } from "./types";

/**
 * After a change is written to RunSignup, RaceDay Scoring picks it up on its
 * own (it refreshes from RunSignup about every 30 seconds while scoring) and
 * the posted results update. This check looks for each change in the posted
 * results:
 *
 * - showing → Michelle gets a confirmation email (her record of the change).
 * - still not showing 5 minutes after it was written, while the person is in
 *   the posted results → she gets an alert (scoring computer is off, race is
 *   over), once. If it shows up later she still gets the confirmation.
 * - the person is not in the posted results (before the race, not finished,
 *   or no bib and no single name match) → she gets one "updated in RunSignup"
 *   email and checking stops. Every applied change ends in exactly one email.
 *
 * Checks back off so a change that never shows doesn't mean a RunSignup call
 * every minute for two weeks: every minute until the 5-minute alert, then
 * 10, 20, 40 minutes... up to every 6 hours.
 *
 * Runs from the /api/cron/results-updates-verify cron.
 */

const ALERT_AFTER_MS = 5 * 60 * 1000;
const GIVE_UP_AFTER_MS = 14 * 24 * 60 * 60 * 1000;
const MAX_RECHECK_MS = 6 * 60 * 60 * 1000;

/** When to look again for a change that is in the results but still shows the old values. */
export function nextCheckAfter(appliedAt: Date, now: Date, alerted: boolean): Date {
  const elapsed = Math.max(0, now.getTime() - appliedAt.getTime());
  if (!alerted) return new Date(now.getTime() + 60_000);
  return new Date(now.getTime() + Math.min(MAX_RECHECK_MS, Math.max(10 * 60_000, elapsed)));
}

type Before = { bib?: string; first_name?: string; last_name?: string; event_name?: string | null; event_id?: string };

/**
 * A bib or distance change moves the person's row: they are looked for under
 * the new bib, in the new distance. Until scoring catches up they are not
 * there yet, which is different from "not in the results at all". So for
 * these changes, a missing row is not final until the alert time has passed,
 * and then the old bib and old distance are checked: still there means the
 * posted results never picked the change up.
 */
export function movesRow(changes: RequestedChanges): boolean {
  return changes.bib !== undefined || changes.event_id !== undefined;
}

/** What to do when the person's row was not found where the change should have put it. */
export function missingRowVerdict(input: { moves: boolean; ageMs: number; stillInOldPlace: boolean | null }): "wait" | "stale" | "not_in_results" {
  if (!input.moves) return "not_in_results";
  if (input.ageMs < ALERT_AFTER_MS) return "wait";
  return input.stillInOldPlace ? "stale" : "not_in_results";
}

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** null = person not in these results; otherwise the fields that don't match yet. */
export function missingFields(
  changes: RequestedChanges,
  row: ResultRow | undefined,
  /** The person's name, for a bib change: the result under the new bib has to be theirs. */
  person?: { first: string; last: string },
): string[] | null {
  if (!row) return null;
  const missing: string[] = [];
  if (changes.bib !== undefined && person?.first && person.last && !(same(person.first, row.first_name) && same(person.last, row.last_name))) {
    missing.push("bib (the result under that bib still shows someone else's name)");
  }
  if (changes.first_name !== undefined && !same(changes.first_name, row.first_name)) missing.push("first name");
  if (changes.last_name !== undefined && !same(changes.last_name, row.last_name)) missing.push("last name");
  if (changes.age !== undefined && row.age !== changes.age) missing.push("age");
  if (changes.gender !== undefined && !same(changes.gender, row.gender)) missing.push("gender");
  return missing;
}

/** The person's row in the posted results: by bib, or by name when they have no bib (only if exactly one matches). */
export function findResultRow(rows: ResultRow[], bib: string, name: { first: string; last: string }): ResultRow | undefined {
  if (bib) return rows.find((row) => row.bib === bib);
  if (!name.first || !name.last) return undefined;
  const hits = rows.filter((row) => same(row.first_name, name.first) && same(row.last_name, name.last));
  return hits.length === 1 ? hits[0] : undefined;
}

export async function verifyAppliedChanges(
  now = new Date(),
): Promise<{ checked: number; reflected: number; alerted: number; remaining: number; nextDue: Date | null }> {
  const pending = await db
    .select()
    .from(updateRequests)
    .where(
      and(
        eq(updateRequests.status, "applied"),
        inArray(updateRequests.verifyStatus, ["waiting", "alerted"]),
        or(isNull(updateRequests.verifyNextAt), lte(updateRequests.verifyNextAt, now)),
      ),
    )
    .orderBy(asc(updateRequests.verifyNextAt))
    .limit(100);

  // One results read per distance, however many requests are waiting on it.
  const cache = new Map<string, Promise<ResultRow[]>>();
  const results = (raceId: string, eventId: string, bib: string, name: { first: string; last: string }) => {
    const key = `${raceId}:${eventId}`;
    if (!cache.has(key)) {
      cache.set(
        key,
        getPostedResultsFor(raceId, eventId).then((sets) => sets.flatMap((s) => s.rows)),
      );
    }
    return cache.get(key)!.then((rows) => findResultRow(rows, bib, name));
  };

  let reflected = 0;
  let alerted = 0;
  for (const r of pending) {
    const changes = (r.finalChanges ?? r.requested) as RequestedChanges;
    const before = (r.before ?? {}) as Before;
    const eventId = changes.event_id ?? r.providerEventId;
    const appliedAt = r.appliedAt ?? r.createdAt;
    const age = now.getTime() - appliedAt.getTime();
    const save = (set: Partial<typeof updateRequests.$inferInsert>) =>
      db.update(updateRequests).set({ verifyCheckedAt: now, ...set }).where(eq(updateRequests.id, r.id));

    // Someone registered without a bib is looked up by name instead.
    const name = { first: changes.first_name ?? before.first_name ?? "", last: changes.last_name ?? before.last_name ?? "" };
    const bib = changes.bib ?? before.bib ?? "";
    if (!eventId || (!bib && !(name.first && name.last)) || age > GIVE_UP_AFTER_MS) {
      await save({ verifyStatus: "gave_up", verifyNextAt: null });
      continue;
    }

    let missing: string[] | null;
    try {
      missing = missingFields(changes, await results(r.providerRaceId, eventId, bib, name), name);
    } catch (err) {
      console.error("[results-updates] verify read failed", err instanceof Error ? err.message : err);
      await save({ verifyNextAt: new Date(now.getTime() + 5 * 60_000) });
      continue;
    }

    // Not where the change should have put them: for a bib or distance change, keep looking for
    // five minutes, then see whether the old row is still posted.
    let stale = false;
    if (!missing && movesRow(changes)) {
      let stillInOldPlace: boolean | null = null;
      if (age >= ALERT_AFTER_MS) {
        const oldEvent = before.event_id ?? r.providerEventId;
        const oldBib = before.bib ?? "";
        const oldName = { first: before.first_name ?? "", last: before.last_name ?? "" };
        try {
          stillInOldPlace = oldEvent && (oldBib || (oldName.first && oldName.last)) ? Boolean(await results(r.providerRaceId, oldEvent, oldBib, oldName)) : false;
        } catch (err) {
          console.error("[results-updates] verify read failed", err instanceof Error ? err.message : err);
          await save({ verifyNextAt: new Date(now.getTime() + 5 * 60_000) });
          continue;
        }
      }
      const verdict = missingRowVerdict({ moves: true, ageMs: age, stillInOldPlace });
      if (verdict === "wait") {
        await save({ verifyNextAt: new Date(now.getTime() + 60_000) });
        continue;
      }
      stale = verdict === "stale";
    }

    const fullName = [before.first_name, before.last_name].filter(Boolean).join(" ");
    const who = bib ? `Bib ${bib}${fullName ? ` (${fullName})` : ""}` : fullName || "A participant with no bib";
    const requestedBy = `Requested by ${r.source === "crew" ? `crew${r.submittedBy ? ` (${r.submittedBy})` : ""}` : "the runner"}, ${r.decidedBy === "auto" ? "approved automatically" : `approved by ${r.decidedBy ?? "you"}`}.`;
    const toEvent = (r.before as { to_event_name?: string } | null)?.to_event_name;
    // One email per request: a change Michelle approved herself already told her
    // it was done on the review page, so only automatic ones are announced.
    // A change that fails to show in results is always reported.
    const tellWhenDone = r.decidedBy === "auto";

    if (missing && missing.length === 0) {
      reflected += 1;
      await save({ verifyStatus: "reflected", verifiedAt: now, verifyNextAt: null });
      if (tellWhenDone) await notifyReviewer({
        requestId: r.id,
        kind: "done",
        subject: `${label(r)} confirmed in results: ${r.raceName}`,
        tone: "done",
        status: "Done. It now shows in the posted results.",
        title: label(r),
        race: r.raceName,
        asked: changeRows(changes, toEvent),
        details: [["Who", who], ["How", requestedBy]],
        next: "Nothing needed.",
      });
    } else if (!missing && stale) {
      // The change is in RunSignup, but the posted results still show the person under their old bib or distance.
      const what = [changes.bib !== undefined ? "bib" : "", changes.event_id !== undefined ? "distance" : ""].filter(Boolean).join(" and ");
      if (r.verifyStatus === "waiting") {
        alerted += 1;
        await save({ verifyStatus: "alerted", verifyNextAt: nextCheckAfter(appliedAt, now, true) });
        await notifyReviewer({
          requestId: r.id,
          kind: "problem",
          subject: `Results not updated yet: ${r.raceName}`,
          tone: "problem",
          status: "Heads up: the posted results haven't caught up",
          title: "Results not updated yet",
          race: r.raceName,
          asked: changeRows(changes, toEvent),
          details: [["Who", who]],
          notes: [`This was saved to RunSignup ${Math.round(age / 60000)} minutes ago, but the posted results still show this person under their old ${what}.`],
          next: "RaceDay Scoring may not be running for this race. Re-sync and repost when you can.",
        });
      } else {
        await save({ verifyNextAt: nextCheckAfter(appliedAt, now, true) });
      }
    } else if (!missing) {
      // Not in the posted results (before the race, hasn't finished, or no
      // bib). There is nothing to watch for, so confirm the write once and stop.
      await save({ verifyStatus: "not_in_results", verifiedAt: now, verifyNextAt: null });
      if (tellWhenDone) await notifyReviewer({
        requestId: r.id,
        kind: "done",
        subject: `${label(r)} applied in RunSignup: ${r.raceName}`,
        tone: "done",
        status: "Done. Updated in RunSignup.",
        title: label(r),
        race: r.raceName,
        asked: changeRows(changes, toEvent),
        details: [["Who", who], ["How", requestedBy]],
        notes: ["This person isn't in the posted results right now, so there is nothing to check there. If they finish later, their result will come through with the corrected details."],
        next: "Nothing needed.",
      });
    } else if (r.verifyStatus === "waiting" && age >= ALERT_AFTER_MS) {
      alerted += 1;
      await save({ verifyStatus: "alerted", verifyNextAt: nextCheckAfter(appliedAt, now, true) });
      await notifyReviewer({
        requestId: r.id,
        kind: "problem",
        subject: `Results not updated yet: ${r.raceName}`,
        tone: "problem",
        status: "Heads up: the posted results haven't caught up",
        title: "Results not updated yet",
        race: r.raceName,
        asked: changeRows(changes, toEvent),
        details: [["Who", who]],
        notes: [`This was saved to RunSignup ${Math.round(age / 60000)} minutes ago, but the posted results have not caught up on: ${missing.join(", ")}.`],
        next: "RaceDay Scoring may not be running for this race. Re-sync and repost when you can.",
      });
    } else {
      await save({ verifyNextAt: nextCheckAfter(appliedAt, now, r.verifyStatus === "alerted") });
    }
  }

  const next = await db
    .select({ at: updateRequests.verifyNextAt })
    .from(updateRequests)
    .where(and(eq(updateRequests.status, "applied"), inArray(updateRequests.verifyStatus, ["waiting", "alerted"])))
    .orderBy(asc(updateRequests.verifyNextAt))
    .limit(1);
  const remaining = next.length;
  return { checked: pending.length, reflected, alerted, remaining, nextDue: next[0] ? (next[0].at ?? now) : null };
}
