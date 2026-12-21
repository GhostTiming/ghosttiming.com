import { and, isNotNull, isNull, lt, sql } from "drizzle-orm";
import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { db } from "@/db";
import { events } from "@/db/schema";
import { RETENTION_DAYS, deleteOwnOldFiles } from "@/lib/results-updates/safeguards";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  const auth = req.headers.get("authorization");
  const isProd = process.env.NODE_ENV === "production";

  if (isProd && !secret) {
    return NextResponse.json(
      { error: "CRON_SECRET not configured" },
      { status: 503 },
    );
  }
  if (secret && auth !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const idleClosed = await db
    .update(events)
    .set({ closedAt: sql`now()` })
    .where(
      and(
        isNull(events.closedAt),
        isNotNull(events.lastIngestAt),
        lt(events.lastIngestAt, sql`now() - interval '24 hours'`),
      ),
    )
    .returning({ id: events.id });

  const deletedOld = await db
    .delete(events)
    .where(
      and(
        isNotNull(events.closedAt),
        lt(events.closedAt, sql`now() - interval '7 days'`),
      ),
    )
    .returning({ id: events.id });

  // Results updates: nothing about a runner is kept forever. Each step stands alone so a
  // failure here never affects the crew-live cleanup above.
  const resultsUpdates = await cleanResultsUpdates();

  return NextResponse.json({
    idleClosed: idleClosed.length,
    deletedOld: deletedOld.length,
    resultsUpdates,
  });
}

/**
 * Results update clean-up (Michelle, Dec 20, 2026: old data should be deleted).
 *
 * - Finished requests (done or rejected) are deleted RETENTION_DAYS after race
 *   day, with their proof pictures, emails and decisions. Requests still
 *   waiting on someone are kept until they are handled.
 * - Emails parked for Gmail that were never picked up are deleted after a day.
 * - Backups, change-log entries and participant records this site wrote are
 *   deleted after the same number of days. The race-day connector's own
 *   backups are never touched.
 */
async function cleanResultsUpdates(): Promise<{ requests: number; outbox: number; files: number; errors: string[] }> {
  const out = { requests: 0, outbox: 0, files: 0, errors: [] as string[] };
  const note = (step: string, err: unknown) => {
    console.error(`[results-updates] cleanup ${step} failed`, err instanceof Error ? err.message : err);
    out.errors.push(step);
  };
  try {
    const gone = await db.execute(sql`
      DELETE FROM update_requests r
      WHERE r.status IN ('applied', 'rejected')
        AND GREATEST(
          r.created_at,
          COALESCE((SELECT o.race_date::timestamptz FROM crm.event_occurrences o WHERE o.id = r.occurrence_id), r.created_at)
        ) < now() - make_interval(days => ${RETENTION_DAYS})
      RETURNING r.id`);
    out.requests = gone.rows.length;
  } catch (err) {
    note("requests", err);
  }
  try {
    const gone = await db.execute(sql`DELETE FROM update_outbox WHERE created_at < now() - interval '1 day' RETURNING id`);
    out.outbox = gone.rows.length;
  } catch (err) {
    note("outbox", err);
  }
  try {
    out.files = await deleteOwnOldFiles(new Date(Date.now() - RETENTION_DAYS * 24 * 60 * 60 * 1000));
  } catch (err) {
    note("files", err);
  }
  return out;
}
