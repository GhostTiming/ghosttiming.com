import { db } from "@/db";
import { updateAttachments } from "@/db/schema";

/**
 * Proof pictures on a results update (a watch or app screenshot, a finish
 * photo). The form shrinks the picture in the browser first, so what arrives
 * is a small JPEG. Stored privately with the request; only the CRM review
 * page shows it.
 */

export type Attachment = { contentType: "image/jpeg" | "image/png"; data: string; bytes: number };

/** 3 MB once decoded. The form sends far less. */
const MAX_BYTES = 3 * 1024 * 1024;

/**
 * Read `{ type, data }` (base64) from the request body.
 * Returns null when nothing was attached, "invalid" when it isn't a real JPEG or PNG.
 */
export function readAttachment(raw: unknown): Attachment | null | "invalid" {
  if (raw === undefined || raw === null || raw === "") return null;
  if (typeof raw !== "object") return "invalid";
  const { data } = raw as { data?: unknown };
  if (typeof data !== "string" || !data) return "invalid";
  const clean = data.replace(/^data:[^,]*,/, "").replace(/\s+/g, "");
  if (!/^[A-Za-z0-9+/]+=*$/.test(clean) || clean.length > Math.ceil(MAX_BYTES / 3) * 4 + 4) return "invalid";
  const buf = Buffer.from(clean, "base64");
  if (!buf.length || buf.length > MAX_BYTES) return "invalid";
  // Trust the file's own first bytes, not the type the browser claimed.
  const jpeg = buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  const png = buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  if (!jpeg && !png) return "invalid";
  return { contentType: jpeg ? "image/jpeg" : "image/png", data: buf.toString("base64"), bytes: buf.length };
}

/** Save the picture with its request. A failure here never loses the request itself. */
export async function saveAttachment(requestId: string, a: Attachment): Promise<boolean> {
  try {
    await db.insert(updateAttachments).values({ requestId, contentType: a.contentType, data: a.data, bytes: a.bytes });
    return true;
  } catch (err) {
    console.error("[results-updates] attachment not saved", err instanceof Error ? err.message : err);
    return false;
  }
}
