import { NextResponse } from "next/server";
import { getRaceByCode } from "@/lib/results-updates/engine";
import { handleError, jsonError } from "@/lib/results-updates/http";
import { getRace } from "@/lib/results-updates/runsignup";

export const dynamic = "force-dynamic";

/** Public: race name and distances, only for races taking runner updates. */
export async function GET(_req: Request, { params }: { params: { code: string } }) {
  if (!/^[A-Za-z0-9]{6,16}$/.test(params.code)) return jsonError("Unknown race.", 404);
  try {
    const race = await getRaceByCode(params.code);
    if (!race || !race.acceptRunners) return jsonError("This race isn't taking updates online.", 404);
    const { events } = await getRace(race.providerRaceId);
    return NextResponse.json({ ok: true, name: race.name, events });
  } catch (err) {
    return handleError(err);
  }
}
