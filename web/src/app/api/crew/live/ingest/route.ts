import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import {
  type CrewIndexEvent,
  sanitizeCrewIndex,
  sanitizeCrewSnapshot,
  secretsConfigured,
  snapshotByteLimitExceeded,
  verifyCrewWriteToken,
} from "@/lib/crew-auth";
import { crewShareCode } from "@/lib/crew-code";
import { checkCrewWriteRate } from "@/lib/crew-rate-limit";
import { readCrewIndex, writeCrewIndex, writeCrewSnapshot } from "@/lib/crew-store";

export const dynamic = "force-dynamic";

/** Rewrite an unchanged index entry this often so the event list shows it is still alive. */
const INDEX_REFRESH_SEC = 20;
/** Drop events from the list once nothing has been heard from them for this long. */
const INDEX_ENTRY_MAX_AGE_SEC = 60 * 60 * 6;

/**
 * Keep the list of events (used by the signed-in /crew/live page) in step with
 * the snapshots, so the laptop only has to make one request per update.
 * Two events publishing at the same moment can overwrite each other's entry;
 * the missing one is put back on its next publish, a couple of seconds later.
 */
async function upsertIndexEntry(entry: CrewIndexEvent, nowSec: number): Promise<void> {
  const current = sanitizeCrewIndex(await readCrewIndex());
  const events = current?.events ?? [];
  const previous = events.find((item) => item.event_id === entry.event_id);
  const others = events.filter(
    (item) =>
      item.event_id !== entry.event_id &&
      nowSec - item.updated_at < INDEX_ENTRY_MAX_AGE_SEC,
  );
  const unchanged =
    previous !== undefined &&
    previous.status === entry.status &&
    previous.event_name === entry.event_name &&
    nowSec - previous.updated_at < INDEX_REFRESH_SEC &&
    others.length === events.length - 1;
  if (unchanged) return;
  await writeCrewIndex({ schema: 1, updated_at: nowSec, events: [...others, entry] });
}

export async function POST(req: NextRequest) {
  if (!secretsConfigured().writeToken) {
    return NextResponse.json(
      { error: "Crew live write token is not configured." },
      { status: 503 },
    );
  }
  if (!verifyCrewWriteToken(req.headers.get("authorization"))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const raw = await req.json().catch(() => null);
  if (snapshotByteLimitExceeded(raw)) {
    return NextResponse.json({ error: "Payload too large" }, { status: 413 });
  }
  const payload = sanitizeCrewSnapshot(raw);
  if (!payload) {
    return NextResponse.json({ error: "Invalid snapshot" }, { status: 400 });
  }
  if (!checkCrewWriteRate(`snap:${payload.event_id}`)) {
    return NextResponse.json({ error: "Rate limited" }, { status: 429 });
  }
  const nowSec = Date.now() / 1000;
  const code = crewShareCode(payload.event_id);
  await writeCrewSnapshot(payload.event_id, { ...payload, received_at: nowSec });
  try {
    await upsertIndexEntry(
      {
        event_id: payload.event_id,
        code,
        event_name: payload.event_name,
        status: payload.status,
        updated_at: nowSec,
      },
      nowSec,
    );
  } catch {
    // The snapshot is what crews watch; a failed list update must not fail the publish.
  }
  return NextResponse.json({ ok: true, event_id: payload.event_id, code });
}
