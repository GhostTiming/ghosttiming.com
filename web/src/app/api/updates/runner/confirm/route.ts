import { NextResponse } from "next/server";
import { confirmRunnerRequest } from "@/lib/results-updates/engine";
import { handleError, jsonError } from "@/lib/results-updates/http";
import { verifyConfirmToken } from "@/lib/results-updates/tokens";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** The runner pressed "Confirm" on the page their email link opened. */
export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as { token?: string };
  const requestId = await verifyConfirmToken(String(body.token ?? ""));
  if (!requestId) return jsonError("This link has expired or isn't valid. Send the request again.", 400);
  try {
    const outcome = await confirmRunnerRequest(requestId);
    return NextResponse.json({ ok: true, outcome });
  } catch (err) {
    return handleError(err);
  }
}
