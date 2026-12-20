import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { clearVerifyPending, verifyMaybePending } from "@/lib/results-updates/pending-flag";
import { verifyAppliedChanges } from "@/lib/results-updates/verify";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Every minute: check that changes written to RunSignup show in posted results. */
export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (process.env.NODE_ENV === "production" && !secret) {
    return NextResponse.json({ error: "CRON_SECRET not configured" }, { status: 503 });
  }
  if (secret && req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!process.env.RUNSIGNUP_API_KEY) return NextResponse.json({ ok: true, skipped: "RunSignup not connected" });
  // Skip the database unless something is waiting, except once an hour.
  const hourly = new Date().getUTCMinutes() === 0;
  if (!hourly && !(await verifyMaybePending())) return NextResponse.json({ ok: true, skipped: "nothing pending" });
  const result = await verifyAppliedChanges();
  if (result.remaining === 0) await clearVerifyPending();
  return NextResponse.json({ ok: true, ...result });
}
