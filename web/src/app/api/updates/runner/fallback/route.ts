import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { db } from "@/db";
import { updateRequests } from "@/db/schema";
import { sanitizeEmail } from "@/lib/results-updates/engine";
import { jsonError } from "@/lib/results-updates/http";
import { allowSubmission } from "@/lib/results-updates/human-check";
import { notifyReviewer } from "@/lib/results-updates/notify";
import { openRacesForRunSignupId } from "@/lib/results-updates/races";
import { allowHitShared, clientIp } from "@/lib/results-updates/rate-limit";
import type { Impact } from "@/lib/results-updates/types";

/** Stands in for the booking when the race could not be worked out. */
const NO_BOOKING = "00000000-0000-0000-0000-000000000000";

/**
 * Keep a record of the message on the review page. Best effort and quick: the
 * catch-all exists for when things are broken, so a database that is down or
 * slow must never stop the email. Returns the saved request's id, or null.
 */
async function saveRecord(input: { code: string; race: string; name: string; bib: string; email: string; message: string; why: string }): Promise<string | null> {
  const work = (async () => {
    let occurrenceId = NO_BOOKING;
    let raceName = input.race || "Race not given";
    if (input.code) {
      const booked = (await openRacesForRunSignupId(input.code).catch(() => []))[0];
      if (booked) {
        occurrenceId = booked.occurrenceId;
        raceName = booked.name;
      }
    }
    const [first, ...rest] = input.name.split(" ").filter(Boolean);
    const impact: Impact = {
      affects_awards: true,
      reasons: [`Sent through the backup form (${input.why}). Nothing was looked up or checked.`, "Reply to the runner by email. Approve it to put it on your do-by-hand list, or reject it."],
      results_posted: false,
      award_source: "none",
      categories: [],
    };
    const [saved] = await db
      .insert(updateRequests)
      .values({
        occurrenceId,
        raceName,
        provider: "runsignup",
        providerRaceId: input.code || "0",
        source: "runner",
        lookupKey: {
          ...(input.bib ? { bib: input.bib } : {}),
          ...(first ? { first_name: first, last_name: rest.join(" ") } : {}),
          contact_email: input.email,
        },
        registrationId: null,
        providerEventId: null,
        requested: { other: input.message.slice(0, 1000) },
        impact,
        note: input.race && input.race !== raceName ? `Race as typed: ${input.race}` : null,
        status: "needs_review",
      })
      .returning({ id: updateRequests.id });
    return saved?.id ?? null;
  })().catch((err) => {
    console.error("[results-updates] backup form record not saved", err instanceof Error ? err.message : err);
    return null;
  });
  return Promise.race([work, new Promise<null>((resolve) => setTimeout(() => resolve(null), 4000))]);
}

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function line(v: unknown, max: number): string {
  if (typeof v !== "string") return "";
  return v.replace(/[\u0000-\u001F\u007F<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
}

/**
 * The catch-all. When the update form can't work (the race couldn't be
 * loaded, the database or RunSignup is unreachable, or the race isn't set up
 * for online updates), the runner's words are emailed straight to Michelle to
 * handle by hand. A record is also saved for the review page when the
 * database can be reached, but the email never waits on it for long or
 * depends on it, so this keeps working when everything else is down.
 */
export async function POST(req: NextRequest) {
  if (!(await allowHitShared(`runner-fallback:${clientIp(req.headers)}`, 120, 60 * 60 * 1000))) {
    return jsonError("Too many requests from here. Try again in an hour.", 429);
  }
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  if (typeof body.website === "string" && body.website) return NextResponse.json({ ok: true });
  if (!(await allowSubmission("backup form"))) {
    return jsonError("We couldn't confirm this came from a person. Reload the page and try again in a few minutes.", 429);
  }
  const email = sanitizeEmail(body.email);
  if (!email) return jsonError("Enter your email address so we can reach you.");
  const message = line(body.message, 2000);
  const name = line(body.name, 120);
  if (!message) return jsonError("Tell us what needs fixing.");
  const race = line(body.race_name, 160);
  const code = /^\d{1,9}$/.test(String(body.code ?? "")) ? String(body.code) : "";
  const bib = line(body.bib, 12);
  const why = line(body.reason, 200) || "the update form could not be used";
  const requestId = await saveRecord({ code, race, name, bib, email, message, why });
  const sent = await notifyReviewer({
    requestId: requestId ?? undefined,
    kind: "needs_you",
    subject: `Results question to handle by hand${race ? `: ${race}` : ""}`,
    tone: "action",
    status: "Needs you: handle this one by hand",
    title: "Results question",
    race: race || undefined,
    asked: [["In their own words", message]],
    details: [
      ["Name", name || "Not given"],
      ["Bib", bib],
      ["Email", email],
      ["Race", `${race || "Not given"}${code ? ` (RunSignup race ${code})` : ""}`],
    ],
    notes: [
      requestId
        ? `This came through the backup form. It is also on the review page under Needs you. Why the backup form: ${why}.`
        : `This came through the backup form, and it could not be saved to the review page, so this email is the only record. Why the backup form: ${why}.`,
    ],
    next: "Reply to this email to reach the runner.",
    noButton: !requestId,
    replyTo: email,
  });
  // Saved on the review page counts as received even if the email failed: the cron resends it.
  if (!sent && !requestId) return jsonError("We couldn't send that just now. Please try again in a few minutes.", 502);
  return NextResponse.json({ ok: true });
}
