import { getCache } from "@vercel/functions";

/**
 * Keeps the every-minute cron from touching the database when nothing is due.
 * Holds the time the next piece of work is due (a check that a change shows in
 * posted results). Set to "now" when a change is written; moved forward by the
 * cron to the next check it has scheduled; removed when nothing is left.
 * The cache is not durable, so the cron also checks the database every ten
 * minutes regardless.
 */
const KEY = "results-updates:v2:next-due";
const TTL_SEC = 60 * 60 * 24 * 15;

/** Something needs checking at `when` (default: now). Only ever moves the time earlier. */
export async function markWorkDue(when: Date = new Date()): Promise<void> {
  try {
    const cache = getCache();
    const current = Number(await cache.get(KEY));
    if (Number.isFinite(current) && current > 0 && current <= when.getTime()) return;
    await cache.set(KEY, when.getTime(), { ttl: TTL_SEC });
  } catch {
    // The ten-minute database check covers a missed flag.
  }
}

/** Is any work due now? True when unsure. */
export async function workMaybeDue(now: Date = new Date()): Promise<boolean> {
  try {
    const value = await getCache().get(KEY);
    if (value === undefined || value === null) return false;
    const due = Number(value);
    return !Number.isFinite(due) || due <= now.getTime();
  } catch {
    return true;
  }
}

/** After a run: when the next check is due, or null when nothing is waiting. */
export async function setNextWorkDue(when: Date | null): Promise<void> {
  try {
    if (when) await getCache().set(KEY, when.getTime(), { ttl: TTL_SEC });
    else await getCache().delete(KEY);
  } catch {
    // ignore
  }
}
