import { NextResponse } from "next/server";
import { runAction } from "@/lib/results-updates/engine";
import { handleError, jsonError } from "@/lib/results-updates/http";
import { allowHit, clientIp } from "@/lib/results-updates/rate-limit";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 120;

/**
 * The CRM review page calls this right after it records a decision
 * (approve, reject, mark done, retry) so it runs straight away.
 *
 * It needs no password: it can only run a decision that already exists,
 * unprocessed, in the database, and only the CRM (signed in as an admin) can
 * put one there. Calling it with anything else does nothing.
 */
export async function POST(req: Request) {
  if (!allowHit(`action:${clientIp(req.headers)}`, 120, 10 * 60 * 1000)) return jsonError("Too many requests.", 429);
  const body = (await req.json().catch(() => ({}))) as { id?: unknown };
  const id = String(body.id ?? "");
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(id)) return jsonError("Unknown action.", 404);
  try {
    const result = await runAction(id);
    return NextResponse.json({ ok: result.ok, status: result.status ?? null, error: result.error ?? null });
  } catch (err) {
    return handleError(err);
  }
}
