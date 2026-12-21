import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { requireCrewRequest } from "@/lib/crew-auth";
import { handleError, jsonError } from "@/lib/results-updates/http";
import { crewCanUpdate, listOpenRaces } from "@/lib/results-updates/races";

export const dynamic = "force-dynamic";

function dayLabel(date: Date | null, timezone: string | null): string {
  if (!date) return "";
  try {
    return new Intl.DateTimeFormat("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: timezone || "America/New_York" }).format(date);
  } catch {
    return "";
  }
}

/** Booked races open for crew updates, closest race day first. Comes straight from the CRM. */
export async function GET(req: NextRequest) {
  if (!(await requireCrewRequest(req))) return jsonError("Sign in with the crew password first.", 401);
  try {
    const races = (await listOpenRaces()).filter(crewCanUpdate);
    return NextResponse.json({
      ok: true,
      races: races.map((r) => ({ id: r.occurrenceId, name: r.name, day: dayLabel(r.raceDate, r.timezone) })),
    });
  } catch (err) {
    return handleError(err);
  }
}
