import { neon } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-http";
import * as schema from "./schema";

type DbClient = ReturnType<typeof drizzle<typeof schema>>;
let cachedDb: DbClient | null = null;

export function getDb(): DbClient {
  if (cachedDb) return cachedDb;
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error("DATABASE_URL is not set");
  }
  // Always ask the database fresh. This driver talks to Neon with fetch, and
  // Next.js saves fetch answers and replays them for the same query, so a list
  // built from now() (the open races) froze on one day's answer (Dec 24, 2026).
  const sql = neon(url, { fetchOptions: { cache: "no-store" } });
  cachedDb = drizzle(sql, { schema });
  return cachedDb;
}

export const db = new Proxy({} as DbClient, {
  get(_target, prop, receiver) {
    return Reflect.get(getDb(), prop, receiver);
  },
});

export type Db = DbClient;
