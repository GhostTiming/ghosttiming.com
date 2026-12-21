import { waitUntil } from "@vercel/functions";
import { NextResponse } from "next/server";
import { cancelRunnerRequest, claimRunnerConfirm, previewRunnerRequest, routeRequest } from "@/lib/results-updates/engine";
import { handleError, jsonError } from "@/lib/results-updates/http";
import { markWorkDue } from "@/lib/results-updates/pending-flag";
import { allowHitShared, clientIp } from "@/lib/results-updates/rate-limit";
import { verifyConfirmToken } from "@/lib/results-updates/tokens";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 120;

/**
 * The page a runner's email link opens talks to this route.
 *
 * - `action: "preview"` (the page loading): what was asked for, in the words
 *   typed on the form, so the person can see what they are agreeing to.
 *   Changes nothing, so a mail scanner opening the link does no harm.
 * - `action: "cancel"`: "This wasn't me". Nothing changes; the timer is told.
 * - no action (the Confirm button): confirms. The award check and the write
 *   run after the runner has their answer, so they are not left waiting.
 *
 * Every action needs the signed link from the email.
 */
export async function POST(req: Request) {
  if (!(await allowHitShared(`confirm:${clientIp(req.headers)}`, 120, 10 * 60 * 1000))) return jsonError("Too many requests. Try again shortly.", 429);
  const body = (await req.json().catch(() => ({}))) as { token?: string; action?: string };
  const requestId = await verifyConfirmToken(String(body.token ?? ""));
  if (!requestId) return jsonError("This link has expired or isn't valid. Send the request again.", 400);
  try {
    if (body.action === "preview") {
      const preview = await previewRunnerRequest(requestId);
      if (!preview) return jsonError("This link has expired or isn't valid. Send the request again.", 400);
      return NextResponse.json({ ok: true, preview });
    }
    if (body.action === "cancel") {
      return NextResponse.json({ ok: true, outcome: await cancelRunnerRequest(requestId) });
    }
    const { outcome, route } = await claimRunnerConfirm(requestId);
    if (route) {
      // If this never runs (the server stops), the cron routes the request within a few minutes.
      waitUntil(
        (async () => {
          try {
            await routeRequest(requestId);
          } catch (err) {
            console.error("[results-updates] routing after confirm failed", err instanceof Error ? err.message : err);
            await markWorkDue(new Date(Date.now() + 3 * 60 * 1000));
          }
        })(),
      );
    }
    return NextResponse.json({ ok: true, outcome });
  } catch (err) {
    return handleError(err);
  }
}
