import { getCache } from "@vercel/functions";

/** Per-instance sliding window: at most `max` hits per key per `windowMs`. */
const hits = new Map<string, number[]>();

export function allowHit(key: string, max: number, windowMs: number): boolean {
  const now = Date.now();
  const list = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
  if (list.length >= max) {
    hits.set(key, list);
    return false;
  }
  list.push(now);
  hits.set(key, list);
  if (hits.size > 2000) {
    for (const [k, v] of hits) if (!v.some((t) => now - t < windowMs)) hits.delete(k);
  }
  return true;
}

type Counter = { n: number; resetAt: number };

type SharedStore = {
  get(key: string): Promise<unknown>;
  set(key: string, value: unknown, options?: { ttl?: number }): Promise<unknown>;
};

let sharedStore: (() => SharedStore) | null = () => getCache() as unknown as SharedStore;
/** Tests only: replace or switch off the shared counter store. */
export function setSharedLimitStoreForTests(fn: (() => SharedStore) | null) {
  sharedStore = fn;
}

/**
 * The same limit, counted across every copy of the site (Vercel runs many and
 * restarts them, so a count kept in one copy's memory is easy to get around).
 *
 * A fixed window kept in Vercel's shared runtime cache. Two hits landing in
 * the same instant can be counted as one, so this is a guard against floods,
 * not an exact meter. If the shared cache can't be reached the per-copy
 * counter still applies, so a cache problem never refuses a real person.
 */
export async function allowHitShared(key: string, max: number, windowMs: number): Promise<boolean> {
  if (!allowHit(key, max, windowMs)) return false;
  if (!sharedStore) return true;
  try {
    const store = sharedStore();
    const cacheKey = `results-updates:limit:${key}`;
    const now = Date.now();
    const raw = (await store.get(cacheKey)) as Counter | null | undefined;
    const current = raw && typeof raw.n === "number" && typeof raw.resetAt === "number" && raw.resetAt > now ? raw : { n: 0, resetAt: now + windowMs };
    if (current.n >= max) return false;
    await store.set(cacheKey, { n: current.n + 1, resetAt: current.resetAt }, { ttl: Math.max(1, Math.ceil((current.resetAt - now) / 1000)) });
    return true;
  } catch {
    return true;
  }
}

/** Has this key reached its shared limit? Reads only; never counts a hit. */
export async function sharedCount(key: string): Promise<number> {
  if (!sharedStore) return 0;
  try {
    const raw = (await sharedStore().get(`results-updates:limit:${key}`)) as Counter | null | undefined;
    return raw && raw.resetAt > Date.now() ? raw.n : 0;
  } catch {
    return 0;
  }
}

export function clientIp(headers: Headers): string {
  return (headers.get("x-forwarded-for") || "").split(",")[0].trim() || headers.get("x-real-ip") || "unknown";
}
