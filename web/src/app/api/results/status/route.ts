import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { requireCrewRequest } from "@/lib/crew-auth";
import {
  parseEventParam,
  ProviderRequestError,
  ProviderSetupError,
  resultsStatus,
} from "@/lib/results-status";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Results posted status for one event, for signed-in crew.
 *   GET /api/results/status?rsu=<RunSignup race id>
 *   GET /api/results/status?rr=<Race Roster event id>
 * Read-only: nothing is ever sent to RunSignup or Race Roster except GETs.
 */
export async function GET(req: NextRequest) {
  if (!(await requireCrewRequest(req))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const target = parseEventParam({
    rsu: req.nextUrl.searchParams.get("rsu"),
    rr: req.nextUrl.searchParams.get("rr"),
  });
  if (!target) {
    return NextResponse.json({ error: "Pass ?rsu=<race id> or ?rr=<event id>." }, { status: 400 });
  }
  try {
    const status = await resultsStatus(target.provider, target.ref);
    return NextResponse.json(status, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    if (err instanceof ProviderSetupError) {
      return NextResponse.json({ error: err.message }, { status: 503 });
    }
    if (err instanceof ProviderRequestError) {
      return NextResponse.json({ error: err.message }, { status: err.status === 404 ? 404 : 502 });
    }
    console.error("results status failed", err);
    return NextResponse.json({ error: "Could not check results." }, { status: 500 });
  }
}
