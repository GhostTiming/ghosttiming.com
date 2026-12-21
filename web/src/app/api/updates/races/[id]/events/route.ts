import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { requireCrewRequest } from "@/lib/crew-auth";
import { handleError, jsonError } from "@/lib/results-updates/http";
import { crewCanUpdate, getOpenRace } from "@/lib/results-updates/races";
import { getDistanceChoices } from "@/lib/results-updates/runsignup";

export const dynamic = "force-dynamic";

/** A race's results lists, for the crew page's "which results should they be in?" list. */
export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  if (!(await requireCrewRequest(req))) return jsonError("Not signed in.", 401);
  if (!/^[0-9a-f-]{36}$/.test(params.id)) return jsonError("Unknown race.", 404);
  try {
    const race = await getOpenRace(params.id);
    if (!race || !crewCanUpdate(race)) return jsonError("Unknown race.", 404);
    const choices = await getDistanceChoices(race.providerRaceId!);
    return NextResponse.json({ ok: true, events: choices.map((c) => ({ event_id: c.event_id, name: c.name })) });
  } catch (err) {
    return handleError(err);
  }
}
