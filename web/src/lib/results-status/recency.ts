import type { LastPosted } from "./types";

/** Windows checked, newest first, when a provider gives no "last posted" time. */
export const RECENCY_BUCKETS = [
  { ms: 10 * 60_000, label: "in the last 10 minutes" },
  { ms: 60 * 60_000, label: "in the last hour" },
  { ms: 6 * 60 * 60_000, label: "in the last 6 hours" },
  { ms: 24 * 60 * 60_000, label: "in the last day" },
  { ms: 7 * 24 * 60 * 60_000, label: "in the last week" },
] as const;

/**
 * Turns the answers to "changed since bucket N?" (asked newest first, stopping
 * at the first yes) into a LastPosted value.
 */
export function lastPostedFromProbes(probes: boolean[], now: number): LastPosted {
  const hit = probes.findIndex(Boolean);
  if (hit >= 0) {
    const bucket = RECENCY_BUCKETS[hit];
    return {
      kind: "within",
      after: new Date(now - bucket.ms).toISOString(),
      label: bucket.label,
    };
  }
  if (probes.length === RECENCY_BUCKETS.length) {
    const oldest = RECENCY_BUCKETS[RECENCY_BUCKETS.length - 1];
    return {
      kind: "older",
      before: new Date(now - oldest.ms).toISOString(),
      label: "more than a week ago",
    };
  }
  return { kind: "unknown" };
}
