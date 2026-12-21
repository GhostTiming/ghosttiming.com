import { NextResponse } from "next/server";
import { getPool } from "@/db";
import { sendGmailMessage } from "@/lib/google/gmail-api";
import { buildGmailMime, encodeGmailRaw } from "@/lib/google/gmail-mime";
import { getGoogleSessionToken } from "@/lib/google/google-tokens";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 30;

const SENDER_NAME = "Michelle at Run 4 a Cause";

type OutboxRow = {
  send_as: string;
  to_address: string;
  reply_to: string | null;
  subject: string;
  body_text: string;
  body_html: string;
};

/**
 * The website asks the CRM to send one results-update email through the Gmail
 * account that is already connected here, so it comes from the timer's own
 * address and shows in her Sent mail.
 *
 * It needs no password, like the website's own action runner: it can only send
 * an email the website has just parked in public.update_outbox (fresh), and only the website can put one there. The row is deleted as soon
 * as it is claimed, so the address and any private link do not stay stored.
 * Anything that goes wrong answers `sent: false` and the website uses its
 * backup sender.
 */
export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as { id?: unknown };
  const id = String(body.id ?? "");
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(id)) {
    return NextResponse.json({ sent: false }, { status: 404 });
  }
  const pool = getPool();
  let row: OutboxRow | undefined;
  try {
    // Check the Gmail connection before claiming, so an email we can't send stays for the backup sender.
    const peek = await pool.query<{ send_as: string }>(
      `SELECT send_as FROM public.update_outbox WHERE id = $1::uuid AND created_at > now() - interval '2 minutes'`,
      [id],
    );
    const sendAs = peek.rows[0]?.send_as;
    if (!sendAs) return NextResponse.json({ sent: false }, { status: 404 });
    const connection = await pool.query<{ user_id: string; google_sub: string }>(
      `
        SELECT user_id::text, google_sub
        FROM crm.google_connections
        WHERE lower(google_email) = lower($1)
          AND google_refresh_token_ciphertext IS NOT NULL
          AND gmail_status <> 'disconnected'
        ORDER BY CASE WHEN gmail_status = 'expired' THEN 1 ELSE 0 END, connected_at ASC
        LIMIT 1
      `,
      [sendAs],
    );
    const account = connection.rows[0];
    if (!account) return NextResponse.json({ sent: false, reason: "gmail_not_connected" });
    const token = await getGoogleSessionToken(account.user_id, account.google_sub);
    if (token.scope && !token.scope.includes("gmail.send")) {
      return NextResponse.json({ sent: false, reason: "gmail_send_not_granted" });
    }

    // Claim and remove in one step: from here it is ours to send, exactly once.
    const claimed = await pool.query<OutboxRow>(
      `
        DELETE FROM public.update_outbox
        WHERE id = $1::uuid
        RETURNING send_as, to_address, reply_to, subject, body_text, body_html
      `,
      [id],
    );
    row = claimed.rows[0];
    if (!row) return NextResponse.json({ sent: false }, { status: 404 });

    const mime = buildGmailMime({
      from: `"${SENDER_NAME}" <${token.googleEmail}>`,
      to: [row.to_address],
      subject: row.subject,
      body: row.body_text,
      html: row.body_html,
    });
    const replyTo = (row.reply_to ?? "").replace(/[\r\n]+/g, " ").trim();
    const withReplyTo = row.reply_to && row.reply_to.toLowerCase() !== token.googleEmail.toLowerCase()
      ? // A function, so a "$" in the address is never read as a replacement pattern.
        mime.replace(/^To: /m, () => `Reply-To: ${replyTo}\r\nTo: `)
      : mime;
    await sendGmailMessage(token.accessToken, { raw: encodeGmailRaw(withReplyTo) });
    return NextResponse.json({ sent: true });
  } catch (error) {
    console.error("[results-updates] Gmail send failed", error instanceof Error ? error.message : error);
    // The row is already gone if we claimed it, so the website's backup sender takes over.
    return NextResponse.json({ sent: false, reason: "send_failed" });
  }
}
