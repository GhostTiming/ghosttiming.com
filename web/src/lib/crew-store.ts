import { getCache } from "@vercel/functions";
import { crewShareCode } from "@/lib/crew-code";

/**
 * Latest-value store for the crew live feed.
 *
 * Each event has exactly one small snapshot that the timing laptop overwrites
 * every couple of seconds. That is a cache workload, not a file workload, so it
 * lives in Vercel Runtime Cache: a read right after a write returns the new
 * value, and there is no per-file CDN cache to wait out (overwriting a Vercel
 * Blob can keep serving the old copy for up to 60 seconds).
 *
 * The cache is not durable. If an entry is ever evicted, the next publish from
 * the laptop (at most a few seconds later) puts it back.
 */
const SNAPSHOT_TTL_SEC = 60 * 60 * 12;
const INDEX_KEY = "crew-live:v2:index";

function snapshotKey(code: string): string {
  return `crew-live:v2:snap:${code}`;
}

async function readKey(key: string): Promise<unknown | null> {
  try {
    const value = await getCache().get(key);
    return value ?? null;
  } catch {
    return null;
  }
}

async function writeKey(key: string, payload: unknown): Promise<void> {
  await getCache().set(key, payload, { ttl: SNAPSHOT_TTL_SEC });
}

export async function readCrewIndex(): Promise<unknown | null> {
  return readKey(INDEX_KEY);
}

export async function writeCrewIndex(payload: unknown): Promise<void> {
  await writeKey(INDEX_KEY, payload);
}

export async function readCrewSnapshotByCode(code: string): Promise<unknown | null> {
  return readKey(snapshotKey(code));
}

export async function readCrewSnapshot(eventId: string): Promise<unknown | null> {
  return readCrewSnapshotByCode(crewShareCode(eventId));
}

export async function writeCrewSnapshot(
  eventId: string,
  payload: unknown,
): Promise<void> {
  await writeKey(snapshotKey(crewShareCode(eventId)), payload);
}
