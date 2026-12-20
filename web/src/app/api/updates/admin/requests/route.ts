import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { requireAdminRequest } from "@/lib/results-updates/admin-auth";
import { listRequests } from "@/lib/results-updates/engine";
import { handleError, jsonError } from "@/lib/results-updates/http";
import { runsignupWriteEnabled } from "@/lib/results-updates/runsignup";

export const dynamic = "force-dynamic";

/** Review queue. view=open (default): needs you, apply list, failed writes, waiting on runner email. view=done: recent history. */
export async function GET(req: NextRequest) {
  if (!(await requireAdminRequest(req))) return jsonError("Not signed in.", 401);
  const view = req.nextUrl.searchParams.get("view") === "done" ? "done" : "open";
  try {
    const rows = await listRequests(
      view === "open" ? ["needs_review", "approved", "apply_failed", "awaiting_email"] : ["applied", "rejected"],
      view === "open" ? 300 : 100,
    );
    return NextResponse.json({
      ok: true,
      write_enabled: runsignupWriteEnabled(),
      requests: rows.map(({ request: r, raceName }) => ({
        id: r.id,
        race_name: raceName,
        source: r.source,
        submitted_by: r.submittedBy,
        before: r.before,
        requested: r.requested,
        final_changes: r.finalChanges,
        impact: r.impact,
        note: r.note,
        status: r.status,
        decided_by: r.decidedBy,
        reviewer_note: r.reviewerNote,
        apply_result: r.applyResult,
        verify_status: r.verifyStatus,
        created_at: r.createdAt,
        decided_at: r.decidedAt,
        applied_at: r.appliedAt,
        verified_at: r.verifiedAt,
      })),
    });
  } catch (err) {
    return handleError(err);
  }
}
