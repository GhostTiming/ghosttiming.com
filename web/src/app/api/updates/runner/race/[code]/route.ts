import { NextResponse } from "next/server";
import { handleError, jsonError } from "@/lib/results-updates/http";
import { openRacesForRunSignupId, runnerCanUpdate } from "@/lib/results-updates/races";
import { allowHit, clientIp } from "@/lib/results-updates/rate-limit";
import { getRace } from "@/lib/results-updates/runsignup";

export const dynamic = "force-dynamic";

/** Public: race name and distances, only for booked races that are taking runner updates. */
export async function GET(req: Request, { params }: { params: { code: string } }) {
  if (!/^\d{1,9}$/.test(params.code)) return jsonError("Unknown race.", 404);
  if (!allowHit(`runner-race:${clientIp(req.headers)}`, 30, 10 * 60 * 1000)) return jsonError("Too many requests. Try again shortly.", 429);
  try {
    const races = (await openRacesForRunSignupId(params.code)).filter((r) => runnerCanUpdate(r));
    if (!races.length) return jsonError("This race isn't taking updates online.", 404);
    const rsu = await getRace(params.code);
    return NextResponse.json({ ok: true, name: rsu.name, events: rsu.events });
  } catch (err) {
    return handleError(err);
  }
}
