import { NextResponse } from "next/server";
import { handleError, jsonError } from "@/lib/results-updates/http";
import { openRacesForRunSignupId, runnerCanUpdate } from "@/lib/results-updates/races";
import { allowHitShared, clientIp } from "@/lib/results-updates/rate-limit";
import { getDistanceChoices, getRace } from "@/lib/results-updates/runsignup";

export const dynamic = "force-dynamic";

/** Public: race name and its results lists, only for booked races that are taking runner updates. */
export async function GET(req: Request, { params }: { params: { code: string } }) {
  if (!/^\d{1,9}$/.test(params.code)) return jsonError("Unknown race.", 404);
  if (!(await allowHitShared(`runner-race:${clientIp(req.headers)}`, 300, 10 * 60 * 1000))) return jsonError("Too many requests. Try again shortly.", 429);
  try {
    const races = (await openRacesForRunSignupId(params.code)).filter((r) => runnerCanUpdate(r));
    if (!races.length) return jsonError("This race isn't taking updates online.", 404);
    const rsu = await getRace(params.code);
    const choices = await getDistanceChoices(params.code);
    return NextResponse.json({ ok: true, name: rsu.name, events: choices.map((c) => ({ event_id: c.event_id, name: c.name })) });
  } catch (err) {
    return handleError(err);
  }
}
