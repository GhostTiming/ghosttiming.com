import { NextResponse } from "next/server";
import { listOpenRaces, runnerCanUpdate } from "@/lib/results-updates/races";

export const dynamic = "force-dynamic";

const CORS = { "Access-Control-Allow-Origin": "*" };

/**
 * Public: the RunSignup race ids of booked races that are taking runner
 * updates right now. Results pages elsewhere (getrunvibes.com) read this to
 * decide whether to show the "Questions about your results?" link, so a race
 * gets the link by being booked in the CRM and nothing else.
 *
 * Ids only (they are public on RunSignup). Cached at the edge for five
 * minutes, so however many results pages ask, the database is read at most
 * about twelve times an hour.
 */
export async function GET() {
  try {
    const ids = new Set<string>();
    for (const race of await listOpenRaces()) {
      if (race.providerRaceId && runnerCanUpdate(race)) ids.add(race.providerRaceId);
    }
    return NextResponse.json(
      { races: [...ids] },
      { headers: { ...CORS, "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600" } },
    );
  } catch (err) {
    console.error("[results-updates] open races failed", err instanceof Error ? err.message : err);
    // An error is never cached as "no races".
    return NextResponse.json({ error: "unavailable" }, { status: 503, headers: { ...CORS, "Cache-Control": "no-store" } });
  }
}
