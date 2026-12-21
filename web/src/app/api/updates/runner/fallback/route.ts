import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { sanitizeEmail } from "@/lib/results-updates/engine";
import { jsonError } from "@/lib/results-updates/http";
import { notifyReviewer } from "@/lib/results-updates/notify";
import { allowHit, clientIp } from "@/lib/results-updates/rate-limit";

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
 * handle by hand. It touches nothing but email on purpose, so it keeps working
 * when everything else is down.
 */
export async function POST(req: NextRequest) {
  if (!allowHit(`runner-fallback:${clientIp(req.headers)}`, 120, 60 * 60 * 1000)) {
    return jsonError("Too many requests from here. Try again in an hour.", 429);
  }
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  if (typeof body.website === "string" && body.website) return NextResponse.json({ ok: true });
  const email = sanitizeEmail(body.email);
  if (!email) return jsonError("Enter your email address so we can reach you.");
  const message = line(body.message, 2000);
  const name = line(body.name, 120);
  if (!message) return jsonError("Tell us what needs fixing.");
  const race = line(body.race_name, 160);
  const code = /^\d{1,9}$/.test(String(body.code ?? "")) ? String(body.code) : "";
  const bib = line(body.bib, 12);
  const sent = await notifyReviewer(
    `Results question to handle by hand${race ? `: ${race}` : ""}`,
    [
      "This came through the catch-all form, so it is NOT on the review page. Reply to this email to reach the runner.",
      `Why it came this way: ${line(body.reason, 200) || "the update form could not be used"}`,
      `Race: ${race || "not given"}${code ? ` (RunSignup race ${code})` : ""}`,
      `Name: ${name || "not given"}`,
      ...(bib ? [`Bib: ${bib}`] : []),
      `Email: ${email}`,
      `What they wrote: ${message}`,
    ],
    { replyTo: email },
  );
  if (!sent) return jsonError("We couldn't send that just now. Please try again in a few minutes.", 502);
  return NextResponse.json({ ok: true });
}
