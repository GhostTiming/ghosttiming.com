import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { requireCrewRequest } from "@/lib/crew-auth";
import { listRaces } from "@/lib/results-updates/engine";
import { handleError, jsonError } from "@/lib/results-updates/http";

export const dynamic = "force-dynamic";

/** Races open for crew updates. */
export async function GET(req: NextRequest) {
  if (!(await requireCrewRequest(req))) return jsonError("Sign in with the crew password first.", 401);
  try {
    const races = await listRaces({ acceptCrew: true });
    return NextResponse.json({ ok: true, races: races.map((r) => ({ id: r.id, name: r.name })) });
  } catch (err) {
    return handleError(err);
  }
}
