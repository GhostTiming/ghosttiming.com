import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { requireAdminRequest } from "@/lib/results-updates/admin-auth";
import { decide, sanitizeChanges, type ReviewAction } from "@/lib/results-updates/engine";
import { handleError, jsonError } from "@/lib/results-updates/http";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const ACTIONS: ReviewAction[] = ["approve", "reject", "mark_applied", "retry_apply"];

/** Approve (optionally with edited values), reject, mark done by hand, or retry a failed write. */
export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  if (!(await requireAdminRequest(req))) return jsonError("Not signed in.", 401);
  if (!/^[0-9a-f-]{36}$/.test(params.id)) return jsonError("Unknown request.", 404);
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const action = body.action as ReviewAction;
  if (!ACTIONS.includes(action)) return jsonError("Unknown action.");
  let finalChanges = null;
  if (body.final_changes !== undefined && body.final_changes !== null) {
    finalChanges = sanitizeChanges(body.final_changes);
    if (!finalChanges) return jsonError("The edited values aren't valid.");
  }
  try {
    const result = await decide(params.id, action, {
      finalChanges,
      note: typeof body.note === "string" ? body.note : undefined,
    });
    if (!result.ok) return jsonError(result.error ?? "Could not update.", 409);
    return NextResponse.json(result);
  } catch (err) {
    return handleError(err);
  }
}
