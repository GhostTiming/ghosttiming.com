import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { alertUnconfirmed, failStuckApplies, finishInterruptedActions, hasOpenWork, routeOrphans, runQueuedActions } from "@/lib/results-updates/engine";
import { resendUnsent } from "@/lib/results-updates/notify";
import { setNextWorkDue, workMaybeDue } from "@/lib/results-updates/pending-flag";
import { verifyAppliedChanges } from "@/lib/results-updates/verify";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 120;

/**
 * Every minute, but it only touches the database when something is due (or
 * every ten minutes as a safety net):
 * 1. run decisions the CRM queued but could not hand over,
 * 2. flag writes that never finished,
 * 3. tell Michelle about runner requests nobody confirmed after 30 minutes,
 * 4. check that changes written to RunSignup show in posted results,
 * 5. finish decisions and requests that were interrupted half-way,
 * 6. resend emails that failed on both mail routes.
 */
export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (process.env.NODE_ENV === "production" && !secret) {
    return NextResponse.json({ error: "CRON_SECRET not configured" }, { status: 503 });
  }
  if (secret && req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!process.env.RUNSIGNUP_API_KEY) return NextResponse.json({ ok: true, skipped: "RunSignup not connected" });
  const now = new Date();
  const safetyNet = now.getUTCMinutes() % 10 === 0;
  if (!safetyNet && !(await workMaybeDue(now))) return NextResponse.json({ ok: true, skipped: "nothing due" });

  // Each step stands alone: one failing must not stop the others from running.
  const step = async <T,>(name: string, run: () => Promise<T>, fallback: T): Promise<T> => {
    try {
      return await run();
    } catch (err) {
      console.error(`[results-updates] cron step ${name} failed`, err instanceof Error ? err.message : err);
      return fallback;
    }
  };
  const actions = await step("actions", () => runQueuedActions(now), 0);
  const interrupted = await step("interrupted", () => finishInterruptedActions(now), 0);
  const orphans = await step("orphans", () => routeOrphans(now), 0);
  const stuck = await step("stuck", () => failStuckApplies(now), 0);
  const unconfirmed = await step("unconfirmed", () => alertUnconfirmed(now), 0);
  const resent = await step("resend", () => resendUnsent(now), 0);
  const verify = await step("verify", () => verifyAppliedChanges(now), { checked: 0, reflected: 0, alerted: 0, remaining: 0, nextDue: new Date(now.getTime() + 60_000) as Date | null });
  // Look again in a minute while a decision or a write is still in flight.
  const next = (await hasOpenWork()) ? new Date(now.getTime() + 60_000) : verify.nextDue;
  await setNextWorkDue(next);
  return NextResponse.json({ ok: true, actions, interrupted, orphans, stuck, unconfirmed, resent, ...verify });
}
