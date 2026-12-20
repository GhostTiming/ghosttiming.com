import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { requireCrewRequest } from "@/lib/crew-auth";
import { requireAdminRequest } from "@/lib/results-updates/admin-auth";
import { getRaceById } from "@/lib/results-updates/engine";
import { handleError, jsonError } from "@/lib/results-updates/http";
import { getRace } from "@/lib/results-updates/runsignup";

export const dynamic = "force-dynamic";

/** Distances of a race, for the crew and review pages. */
export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  if (!(await requireCrewRequest(req)) && !(await requireAdminRequest(req))) return jsonError("Not signed in.", 401);
  if (!/^[0-9a-f-]{36}$/.test(params.id)) return jsonError("Unknown race.", 404);
  try {
    const race = await getRaceById(params.id);
    if (!race) return jsonError("Unknown race.", 404);
    const { events } = await getRace(race.providerRaceId);
    return NextResponse.json({ ok: true, events });
  } catch (err) {
    return handleError(err);
  }
}
