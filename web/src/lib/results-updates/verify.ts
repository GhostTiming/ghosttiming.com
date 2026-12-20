import { and, eq, gt, inArray } from "drizzle-orm";
import { db } from "@/db";
import { updateRaces, updateRequests } from "@/db/schema";
import { notifyReviewer } from "./notify";
import { getResultRows, type ResultRow } from "./runsignup";
import type { RequestedChanges } from "./types";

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
 * - the person is not in posted results yet (before the race, or not finished)
 *   → keep waiting quietly, up to 14 days.
 *
 * Runs from the /api/cron/results-updates-verify cron.
 */

const ALERT_AFTER_MS = 5 * 60 * 1000;
const GIVE_UP_AFTER_MS = 14 * 24 * 60 * 60 * 1000;

type Before = { bib?: string; first_name?: string; last_name?: string; event_name?: string | null };

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** null = person not in these results; otherwise the fields that don't match yet. */
export function missingFields(changes: RequestedChanges, row: ResultRow | undefined): string[] | null {
  if (!row) return null;
  const missing: string[] = [];
  if (changes.first_name !== undefined && !same(changes.first_name, row.first_name)) missing.push("first name");
  if (changes.last_name !== undefined && !same(changes.last_name, row.last_name)) missing.push("last name");
  if (changes.age !== undefined && row.age !== changes.age) missing.push("age");
  if (changes.gender !== undefined && !same(changes.gender, row.gender)) missing.push("gender");
  return missing;
}

function describe(c: RequestedChanges): string {
  const parts: string[] = [];
  if (c.first_name !== undefined || c.last_name !== undefined) parts.push(`name → ${[c.first_name, c.last_name].filter(Boolean).join(" ")}`);
  if (c.age !== undefined) parts.push(`age → ${c.age}`);
  if (c.gender !== undefined) parts.push(`gender → ${c.gender}`);
  if (c.event_id !== undefined) parts.push("distance change");
  return parts.join(", ");
}

export async function verifyAppliedChanges(now = new Date()): Promise<{ checked: number; reflected: number; alerted: number; remaining: number }> {
  const pending = await db
    .select({ request: updateRequests, race: updateRaces })
    .from(updateRequests)
    .innerJoin(updateRaces, eq(updateRequests.raceId, updateRaces.id))
    .where(
      and(
        eq(updateRequests.status, "applied"),
        inArray(updateRequests.verifyStatus, ["waiting", "alerted"]),
        gt(updateRequests.appliedAt, new Date(now.getTime() - GIVE_UP_AFTER_MS - 60_000)),
      ),
    )
    .limit(100);

  // One results read per distance, however many requests are waiting on it.
  const cache = new Map<string, Promise<{ posted: boolean; rows: ResultRow[] }>>();
  const results = (raceId: string, eventId: string) => {
    const key = `${raceId}:${eventId}`;
    if (!cache.has(key)) cache.set(key, getResultRows(raceId, eventId));
    return cache.get(key)!;
  };

  let reflected = 0;
  let alerted = 0;
  let remaining = 0;
  for (const { request: r, race } of pending) {
    const changes = (r.finalChanges ?? r.requested) as RequestedChanges;
    const before = (r.before ?? {}) as Before;
    const eventId = changes.event_id ?? r.providerEventId;
    const appliedAt = r.appliedAt ?? r.createdAt;
    if (!eventId || !before.bib) {
      await db.update(updateRequests).set({ verifyStatus: "gave_up", verifyCheckedAt: now }).where(eq(updateRequests.id, r.id));
      continue;
    }

    let missing: string[] | null;
    try {
      const { rows } = await results(race.providerRaceId, eventId);
      missing = missingFields(changes, rows.find((row) => row.bib === before.bib));
    } catch (err) {
      console.error("[results-updates] verify read failed", err instanceof Error ? err.message : err);
      remaining += 1;
      continue;
    }

    const who = `Bib ${before.bib}${before.first_name ? ` (${before.first_name} ${before.last_name ?? ""})` : ""}`.trim();
    const set: Partial<typeof updateRequests.$inferInsert> = { verifyCheckedAt: now };

    if (missing && missing.length === 0) {
      set.verifyStatus = "reflected";
      set.verifiedAt = now;
      reflected += 1;
      await notifyReviewer(`Results updated: ${race.name}`, [
        `${who}: ${describe(changes)}`,
        `Requested by ${r.source === "crew" ? `crew${r.submittedBy ? ` (${r.submittedBy})` : ""}` : "the runner"}, ${r.decidedBy === "auto" ? "approved automatically" : "approved by you"}.`,
        "This change now shows in the posted results.",
      ]);
    } else if (missing && r.verifyStatus === "waiting" && now.getTime() - appliedAt.getTime() >= ALERT_AFTER_MS) {
      set.verifyStatus = "alerted";
      alerted += 1;
      await notifyReviewer(`Results not updated yet: ${race.name}`, [
        `${who}: ${describe(changes)}`,
        `This was written to RunSignup ${Math.round((now.getTime() - appliedAt.getTime()) / 60000)} minutes ago, but the posted results still show the old ${missing.join(", ")}.`,
        "RaceDay Scoring may not be running for this race. Re-sync and repost when you can.",
      ]);
    } else if (!missing && now.getTime() - appliedAt.getTime() > GIVE_UP_AFTER_MS) {
      set.verifyStatus = "gave_up";
    }
    if (set.verifyStatus !== "reflected" && set.verifyStatus !== "gave_up") remaining += 1;
    await db.update(updateRequests).set(set).where(eq(updateRequests.id, r.id));
  }
  return { checked: pending.length, reflected, alerted, remaining };
}
