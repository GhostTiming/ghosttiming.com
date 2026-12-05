import { createHash } from "crypto";

/** Share codes are 12 lowercase hex characters. */
export const CREW_CODE_PATTERN = /^[0-9a-f]{12}$/;

/**
 * The code in a crew link (`/live/<code>`), derived from the event's private id.
 * Ghost Streamer computes the same value, so the app can show the link before
 * it has published anything. The event id itself never appears in a link.
 */
export function crewShareCode(eventId: string): string {
  return createHash("sha256")
    .update(`crew-live:${eventId.trim().toLowerCase()}`)
    .digest("hex")
    .slice(0, 12);
}
