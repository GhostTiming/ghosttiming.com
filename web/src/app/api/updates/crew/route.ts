import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { requireCrewRequest } from "@/lib/crew-auth";
import { sanitizeChanges, sanitizeLookup, submitUpdate } from "@/lib/results-updates/engine";
import { handleError, jsonError } from "@/lib/results-updates/http";
import { crewCanUpdate, getOpenRace } from "@/lib/results-updates/races";
import { allowHitShared, clientIp } from "@/lib/results-updates/rate-limit";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 120;

/** Crew submits a participant fix. Replies with an outcome only, never the participant's details. */
export async function POST(req: NextRequest) {
  if (!(await requireCrewRequest(req))) return jsonError("Sign in with the crew password first.", 401);
  if (!(await allowHitShared(`crew:${clientIp(req.headers)}`, 40, 10 * 60 * 1000))) return jsonError("Too many requests. Wait a few minutes.", 429);
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const raceId = String(body.race_id ?? "");
  if (!/^[0-9a-f-]{36}$/.test(raceId)) return jsonError("Pick a race.");
  const key = sanitizeLookup(body.lookup);
  if (!key) return jsonError("Enter a first and last name, a bib number, or both.");
  // A name plus the bib they wore is a request by itself: put that bib on file.
  const changes = sanitizeChanges(body.changes) ?? (key.bib && key.first_name ? {} : null);
  if (!changes) return jsonError("Enter what needs fixing (check the age is a number).");
  try {
    const race = await getOpenRace(raceId);
    if (!race || !crewCanUpdate(race)) return jsonError("This race isn't taking crew updates.", 404);
    const outcome = await submitUpdate({
      races: [race],
      source: "crew",
      submittedBy: typeof body.submitted_by === "string" ? body.submitted_by : undefined,
      key,
      changes,
      sendAnyway: body.send_anyway === true,
      note: typeof body.note === "string" ? body.note : undefined,
    });
    const { requestId: _requestId, ...shown } = outcome;
    void _requestId;
    return NextResponse.json({ ok: true, outcome: shown });
  } catch (err) {
    return handleError(err);
  }
}
