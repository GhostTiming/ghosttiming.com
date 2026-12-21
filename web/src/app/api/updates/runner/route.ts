import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { sanitizeChanges, sanitizeEmail, sanitizeLookup, submitUpdate } from "@/lib/results-updates/engine";
import { handleError, jsonError } from "@/lib/results-updates/http";
import { openRacesForRunSignupId, runnerCanUpdate } from "@/lib/results-updates/races";
import { allowHit, clientIp } from "@/lib/results-updates/rate-limit";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 120;

/**
 * Public runner request. The reply is the same whether or not the bib/name
 * matched. A match gets a confirmation link at the email on the registration;
 * anything else goes to Michelle unverified, with the email the runner typed.
 * `code` is the RunSignup race id; the race must be booked in the CRM.
 */
export async function POST(req: NextRequest) {
  if (!allowHit(`runner:${clientIp(req.headers)}`, 6, 60 * 60 * 1000)) {
    return jsonError("Too many requests from here. Try again in an hour.", 429);
  }
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  if (typeof body.website === "string" && body.website) return NextResponse.json({ ok: true, outcome: { kind: "awaiting_email", message: "Thanks." } });
  const code = String(body.code ?? "");
  if (!/^\d{1,9}$/.test(code)) return jsonError("Unknown race.", 404);
  const key = sanitizeLookup(body.lookup);
  if (!key) return jsonError("Enter a first and last name, a bib number, or both.");
  const contactEmail = sanitizeEmail(body.email);
  if (!contactEmail) return jsonError("Enter your email address so we can reach you.");
  // A name plus the bib they wore is a request by itself: put that bib on file.
  const changes = sanitizeChanges(body.changes) ?? (key.bib && key.first_name ? {} : null);
  if (!changes) return jsonError("Tell us what needs fixing (age must be a number).");
  try {
    const races = (await openRacesForRunSignupId(code)).filter((r) => runnerCanUpdate(r));
    if (!races.length) return jsonError("This race isn't taking updates online.", 404);
    const outcome = await submitUpdate({
      races,
      source: "runner",
      key,
      changes,
      contactEmail,
      note: typeof body.note === "string" ? body.note : undefined,
    });
    return NextResponse.json({ ok: true, outcome });
  } catch (err) {
    return handleError(err);
  }
}
