import { NextResponse } from "next/server";
import { sanitizeCrewSnapshot, toPublicSnapshot } from "@/lib/crew-auth";
import { CREW_CODE_PATTERN } from "@/lib/crew-code";
import { readCrewSnapshotByCode } from "@/lib/crew-store";

export const dynamic = "force-dynamic";

/**
 * No-login feed behind a crew link. The 12-character code in the link is the
 * key; the payload is read counts and timers only (no runner data).
 *
 * The response is cached at Vercel's CDN for one second, so however many phones
 * are watching an event, this function runs about once a second at most.
 */
function cacheHeaders(seconds: number): HeadersInit {
  return {
    "Cache-Control": `public, max-age=0, s-maxage=${seconds}`,
    "X-Robots-Tag": "noindex, nofollow, noarchive",
  };
}

export async function GET(
  _req: Request,
  { params }: { params: { code: string } },
) {
  const code = String(params.code ?? "").trim().toLowerCase();
  if (!CREW_CODE_PATTERN.test(code)) {
    return NextResponse.json(
      { error: "Not found" },
      { status: 404, headers: cacheHeaders(60) },
    );
  }
  const snapshot = sanitizeCrewSnapshot(await readCrewSnapshotByCode(code));
  if (!snapshot) {
    return NextResponse.json(
      { error: "Nothing published for this link yet." },
      { status: 404, headers: cacheHeaders(3) },
    );
  }
  return NextResponse.json(
    { snapshot: toPublicSnapshot(snapshot) },
    { headers: cacheHeaders(1) },
  );
}
