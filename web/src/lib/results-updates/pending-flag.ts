import { getCache } from "@vercel/functions";

/**
 * Keeps the every-minute verify cron from waking the Neon database when there is
 * nothing to check. Set when a change is written to RunSignup; cleared when a
 * check finds nothing left to verify. The cache is not durable, so the cron
 * also checks the database once an hour regardless.
 */
const KEY = "results-updates:v1:verify-pending";
const TTL_SEC = 60 * 60 * 24 * 15;

export async function markVerifyPending(): Promise<void> {
  try {
    await getCache().set(KEY, Date.now(), { ttl: TTL_SEC });
  } catch {
    // Hourly database check covers a missed flag.
  }
}

export async function verifyMaybePending(): Promise<boolean> {
  try {
    return Boolean(await getCache().get(KEY));
  } catch {
    return true;
  }
}

export async function clearVerifyPending(): Promise<void> {
  try {
    await getCache().delete(KEY);
  } catch {
    // ignore
  }
}
