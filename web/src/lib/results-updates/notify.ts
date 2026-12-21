import nodemailer from "nodemailer";
import { getCache } from "@vercel/functions";
import { db } from "@/db";
import { and, asc, eq, gt, ne } from "drizzle-orm";
import { updateMessages, updateOutbox, updateRequests } from "@/db/schema";

/**
 * Email for results updates, through the same SMTP settings as the contact form.
 *
 * - Reviewer alerts go to RESULTS_UPDATES_NOTIFY_EMAIL. Nothing is sent if it is unset.
 * - Runner confirmation links go to the email on the runner's registration,
 *   only after the bib or name matched exactly one registration.
 */

/**
 * Who results-update emails come from. The name is always the timer's
 * ("Michelle at Run 4 a Cause"). The address is RESULTS_UPDATES_FROM_EMAIL when
 * set, else the site's contact address. A mailbox on another domain usually
 * needs its own sign-in to send, so RESULTS_UPDATES_SMTP_HOST / _PORT / _USER /
 * _PASS override the site's SMTP settings when all are present.
 */
export function fromHeader(contactFrom: string): { name: string; address: string } {
  const bare = (v: string) => (v.match(/<([^>]+)>/)?.[1] ?? v).trim();
  return {
    name: process.env.RESULTS_UPDATES_FROM_NAME || "Michelle at Run 4 a Cause",
    address: bare(process.env.RESULTS_UPDATES_FROM_EMAIL || contactFrom),
  };
}

function transport() {
  const own = Boolean(process.env.RESULTS_UPDATES_SMTP_HOST && process.env.RESULTS_UPDATES_SMTP_USER && process.env.RESULTS_UPDATES_SMTP_PASS);
  const host = own ? process.env.RESULTS_UPDATES_SMTP_HOST : process.env.SMTP_HOST;
  const port = Number((own ? process.env.RESULTS_UPDATES_SMTP_PORT : process.env.SMTP_PORT) || 587);
  const user = own ? process.env.RESULTS_UPDATES_SMTP_USER : process.env.SMTP_USER;
  const pass = own ? process.env.RESULTS_UPDATES_SMTP_PASS : process.env.SMTP_PASS;
  const contact = process.env.RESULTS_UPDATES_FROM_EMAIL || process.env.CONTACT_FROM_EMAIL;
  if (!host || !user || !pass || !contact) return null;
  return {
    from: fromHeader(contact),
    mailer: nodemailer.createTransport({ host, port, secure: port === 465, auth: { user, pass } }),
  };
}

type Outgoing = { to: string; replyTo?: string; subject: string; text: string; html: string };

function crmOrigin(): string {
  return (process.env.CRM_URL || "https://crm.ghosttiming.com").replace(/\/+$/, "");
}

/**
 * First choice: the timer's own Gmail, which is already connected in the CRM.
 * The email is parked in update_outbox and the CRM is asked to send it; the
 * CRM deletes the row once it has gone. Returns true only when the CRM says it
 * sent. Anything else (CRM unreachable, Gmail not connected) returns false and
 * the caller falls back to the site's SMTP sender.
 */
async function sendThroughCrmGmail(m: Outgoing): Promise<boolean> {
  const sendAs = process.env.RESULTS_UPDATES_NOTIFY_EMAIL;
  if (!sendAs || process.env.RESULTS_UPDATES_GMAIL === "off") return false;
  let id: string | undefined;
  try {
    const [row] = await db
      .insert(updateOutbox)
      .values({ sendAs, toAddress: m.to, replyTo: m.replyTo ?? null, subject: m.subject, bodyText: m.text, bodyHtml: m.html })
      .returning({ id: updateOutbox.id });
    id = row?.id;
    if (!id) return false;
    const res = await fetch(`${crmOrigin()}/api/results-updates/send`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id }),
      cache: "no-store",
      signal: AbortSignal.timeout(20_000),
    });
    const body = (await res.json().catch(() => null)) as { sent?: boolean } | null;
    if (res.ok && body?.sent) return true;
    if (body && body.sent === false) {
      // The CRM said plainly that it did not send. Clear the parked copy and use the backup sender.
      await db.delete(updateOutbox).where(eq(updateOutbox.id, id)).catch(() => undefined);
      return false;
    }
  } catch (err) {
    console.error("[results-updates] Gmail send through the CRM failed", err instanceof Error ? err.message : err);
  }
  if (!id) return false;
  // No clear answer (timeout or network). The CRM removes the parked copy at the moment it
  // takes an email to send, so: still here means it never took it (use the backup sender);
  // gone means it is sending it, and sending again would duplicate it.
  try {
    const back = await db.delete(updateOutbox).where(eq(updateOutbox.id, id)).returning({ id: updateOutbox.id });
    return back.length === 0;
  } catch {
    return false;
  }
}

/** Send one email: the connected Gmail first, the site's SMTP sender as the backup. */
async function deliver(m: Outgoing): Promise<{ sent: boolean; via: "gmail" | "smtp" | null }> {
  if (await sendThroughCrmGmail(m)) return { sent: true, via: "gmail" };
  const t = transport();
  if (!t) return { sent: false, via: null };
  try {
    await t.mailer.sendMail({ from: t.from, to: m.to, replyTo: m.replyTo, subject: m.subject, text: m.text, html: m.html });
    await warnBackupSenderInUse(t);
    return { sent: true, via: "smtp" };
  } catch (err) {
    console.error("[results-updates] email failed", err instanceof Error ? err.message : err);
    return { sent: false, via: null };
  }
}

const BACKUP_WARNING_KEY = "results-updates:v1:backup-sender-warned";
const BACKUP_WARNING_EVERY_SEC = 12 * 60 * 60;

/**
 * Gmail is the intended sender. When an email had to go through the backup
 * mail server instead, the timer is told, at most once every twelve hours, so
 * a lapsed Google connection never goes unnoticed. Never throws.
 */
async function warnBackupSenderInUse(t: NonNullable<ReturnType<typeof transport>>): Promise<void> {
  const to = process.env.RESULTS_UPDATES_NOTIFY_EMAIL;
  if (!to || process.env.RESULTS_UPDATES_GMAIL === "off") return;
  try {
    const cache = getCache();
    if (await cache.get(BACKUP_WARNING_KEY)) return;
    await cache.set(BACKUP_WARNING_KEY, Date.now(), { ttl: BACKUP_WARNING_EVERY_SEC });
    const { html, text } = renderReviewerEmail({
      subject: "Results update emails are going out through the backup sender",
      tone: "problem",
      status: "Heads up: your Gmail is not sending these",
      title: "Backup sender in use",
      notes: [
        "A results update email could not be sent through the Gmail account connected in the CRM, so it went out through the website's backup mail server. It was delivered, but it comes from the website's address and does not show in your Sent mail.",
        "The usual cause is that the Google connection in the CRM has expired.",
      ],
      next: "Sign in to the CRM and reconnect Google for the mailbox that sends results updates. You will get this reminder at most twice a day until Gmail is sending again.",
      noButton: true,
    });
    await t.mailer.sendMail({ from: t.from, to, subject: "Results update emails are going out through the backup sender", text, html });
  } catch (err) {
    console.error("[results-updates] backup sender warning failed", err instanceof Error ? err.message : err);
  }
}

/** Where an email is filed in the request's history. */
export type MessageLog = {
  requestId: string;
  /** Short machine name: confirm_link, applied, more_info, declined, needs_you, done, problem, unconfirmed. */
  kind: string;
  /** Where it went, in words. Never a registration's address. */
  sentTo: string;
  /** Text to cut out of the saved copy (a private link). */
  redact?: string;
};

async function logMessage(
  audience: "runner" | "timer",
  log: MessageLog | undefined,
  subject: string,
  text: string,
  sent: boolean,
  via: string | null = null,
): Promise<void> {
  if (!log) return;
  try {
    await db.insert(updateMessages).values({
      requestId: log.requestId,
      audience,
      kind: log.kind,
      subject: subject.slice(0, 300),
      body: (log.redact ? text.split(log.redact).join("[private link, not saved]") : text).slice(0, 8000),
      sentTo: log.sentTo,
      sent,
      via,
    });
  } catch (err) {
    console.error("[results-updates] could not save the email to history", err instanceof Error ? err.message : err);
  }
}

export function siteUrl(): string {
  return (process.env.NEXT_PUBLIC_APP_URL || "https://ghosttiming.com").replace(/\/+$/, "");
}

/** The review page lives in the CRM (Michelle's normal sign-in). */
export function reviewUrl(): string {
  return `${(process.env.CRM_URL || "https://crm.ghosttiming.com").replace(/\/+$/, "")}/results-updates`;
}

export function reviewerEmailConfigured(): boolean {
  return Boolean(process.env.RESULTS_UPDATES_NOTIFY_EMAIL && transport());
}

export function runnerEmailConfigured(): boolean {
  return Boolean(transport());
}

const BRAND = {
  name: "Run 4 a Cause",
  blue: "#2B3A9A",
  yellow: "#F4D312",
  ink: "#1B1F2E",
  muted: "#565C70",
  page: "#F5F6FA",
  border: "#D5D9E6",
  logo: "https://d368g9lw5ileu7.cloudfront.net/uploads/generic/genericImage-websiteLogo-252044-1761776254.5181-0.bPaPj-.jpg",
};

export function escapeHtml(v: string): string {
  return v.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}


const FONT = "font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif";
const HEAD_FONT = "font-family:Poppins,-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif";

const para = (t: string) => `<p style="margin:0 0 14px;${FONT};font-size:16px;line-height:24px;color:${BRAND.ink}">${escapeHtml(t)}</p>`;

/** A small heading above a block, in capitals. */
const label = (t: string) =>
  `<p style="margin:0 0 8px;${FONT};font-size:12px;line-height:16px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:${BRAND.muted}">${escapeHtml(t)}</p>`;

/** Label and value pairs. Each pair stacks (label over value) so long values never squeeze on a phone. */
function pairs(rows: Array<[string, string]>): string {
  if (!rows.length) return "";
  const body = rows
    .map(([k, v], i) => {
      const line = i === rows.length - 1 ? "" : `border-bottom:1px solid ${BRAND.border};`;
      return (
        `<tr><td style="padding:12px 16px;${line}">` +
        `<div style="${FONT};font-size:13px;line-height:18px;color:${BRAND.muted}">${escapeHtml(k)}</div>` +
        `<div style="${FONT};font-size:17px;line-height:24px;font-weight:600;color:${BRAND.ink};word-break:break-word">${escapeHtml(v)}</div>` +
        `</td></tr>`
      );
    })
    .join("");
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 20px;background:#ffffff;border:1px solid ${BRAND.border};border-radius:10px;border-collapse:separate">${body}</table>`;
}

function buttonHtml(b: { label: string; url: string }): string {
  return (
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:4px 0 8px"><tr><td align="center" style="background:${BRAND.yellow};border-radius:10px">` +
    `<a href="${escapeHtml(b.url)}" style="display:block;padding:15px 20px;${FONT};font-size:17px;font-weight:700;color:${BRAND.ink};text-decoration:none">${escapeHtml(b.label)}</a>` +
    `</td></tr></table>`
  );
}

/** The frame every results-update email shares: logo bar, heading, body, footer. */
function frame(o: { preheader: string; kicker: string; heading: string; sub?: string; body: string; footer: string }): string {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light only"><meta name="supported-color-schemes" content="light only"></head>
<body style="margin:0;padding:0;background:${BRAND.page}">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:${BRAND.page};font-size:1px;line-height:1px">${escapeHtml(o.preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${BRAND.page}"><tr><td align="center" style="padding:20px 10px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border:1px solid ${BRAND.border};border-radius:14px;overflow:hidden">
<tr><td style="background:${BRAND.blue};padding:22px 24px 24px">
<table role="presentation" cellpadding="0" cellspacing="0"><tr>
<td style="background:#ffffff;border-radius:8px;padding:5px"><img src="${BRAND.logo}" alt="${BRAND.name}" height="36" style="display:block;height:36px;width:auto;border:0;${FONT};font-size:13px;font-weight:700;color:${BRAND.blue}"></td>
<td style="padding-left:12px;${FONT};font-size:12px;line-height:16px;font-weight:700;letter-spacing:0.1em;text-transform:uppercase;color:#ffffff">${escapeHtml(o.kicker)}</td>
</tr></table>
<h1 style="margin:18px 0 0;${HEAD_FONT};font-size:25px;line-height:31px;font-weight:700;color:#ffffff">${escapeHtml(o.heading)}</h1>
${o.sub ? `<p style="margin:6px 0 0;${FONT};font-size:16px;line-height:22px;color:#DDE2F7">${escapeHtml(o.sub)}</p>` : ""}
</td></tr>
<tr><td style="background:${BRAND.yellow};height:5px;line-height:5px;font-size:5px">&nbsp;</td></tr>
<tr><td style="padding:24px 24px 20px">
${o.body}
</td></tr>
<tr><td style="padding:16px 24px;background:${BRAND.page};border-top:1px solid ${BRAND.border};${FONT};font-size:13px;line-height:19px;color:${BRAND.muted}">${escapeHtml(o.footer)}</td></tr>
</table></td></tr></table></body></html>`;
}

// ---------------------------------------------------------------------------
// Emails to the timer (Michelle). One layout: a coloured status line that says
// at a glance whether she has to do anything, what was asked, who asked, and
// the one next step.
// ---------------------------------------------------------------------------

export type ReviewerTone = "action" | "done" | "problem" | "info";

const TONES: Record<ReviewerTone, { bg: string; ink: string; edge: string }> = {
  action: { bg: "#FFF6CC", ink: "#5C4A00", edge: "#F4D312" },
  done: { bg: "#E3F5EA", ink: "#14532D", edge: "#2E9E5B" },
  problem: { bg: "#FDE8E8", ink: "#7A1C1C", edge: "#D64545" },
  info: { bg: "#E8EBFA", ink: "#2B3A9A", edge: "#2B3A9A" },
};

export type ReviewerEmail = {
  subject: string;
  tone: ReviewerTone;
  /** The status line, e.g. "Needs your approval" or "Done. Nothing to do." */
  status: string;
  /** What kind of update this is, e.g. "Unverified update". */
  title: string;
  race?: string;
  /** What was asked for, as label and value pairs. */
  asked?: Array<[string, string]>;
  /** Who asked and how to reach them. */
  details?: Array<[string, string]>;
  /** Plain sentences of explanation. */
  notes?: string[];
  /** The one thing to do next (or that nothing is needed). */
  next?: string;
  /** Leave out the review page button (the request is not on that page). */
  noButton?: boolean;
  replyTo?: string;
  /** The request this is about, so the email is kept in its history. */
  requestId?: string;
  /** Short machine name for the history: needs_you, done, problem, unconfirmed. */
  kind?: string;
};

/** The timer's email, as HTML plus a plain-text copy. Pure, so it can be tested. */
export function renderReviewerEmail(e: ReviewerEmail): { html: string; text: string } {
  const tone = TONES[e.tone];
  const asked = (e.asked ?? []).filter(([, v]) => v);
  const details = (e.details ?? []).filter(([, v]) => v);
  const notes = (e.notes ?? []).filter(Boolean);
  const body = [
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 20px"><tr><td style="background:${tone.bg};border-left:5px solid ${tone.edge};border-radius:8px;padding:12px 16px;${FONT};font-size:17px;line-height:24px;font-weight:700;color:${tone.ink}">${escapeHtml(e.status)}</td></tr></table>`,
    asked.length ? label("What was asked") + pairs(asked) : "",
    details.length ? label("Who and how") + pairs(details) : "",
    notes.length ? label("Good to know") + notes.map(para).join("") : "",
    e.next
      ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:6px 0 18px"><tr><td style="background:${BRAND.page};border:1px solid ${BRAND.border};border-radius:10px;padding:14px 16px">${label("What to do")}<div style="${FONT};font-size:16px;line-height:24px;color:${BRAND.ink}">${escapeHtml(e.next)}</div></td></tr></table>`
      : "",
    e.noButton ? "" : buttonHtml({ label: "Open the review page", url: reviewUrl() }),
  ].join("\n");
  const html = frame({
    preheader: [e.status, ...asked.map(([k, v]) => `${k}: ${v}`)].join(" · "),
    kicker: "Results updates",
    heading: e.title,
    sub: e.race,
    body,
    footer: "Sent by the results update form on ghosttiming.com, only to you.",
  });
  const text = [
    `${e.title}${e.race ? `: ${e.race}` : ""}`,
    e.status.toUpperCase(),
    ...(asked.length ? ["", "WHAT WAS ASKED", ...asked.map(([k, v]) => `  ${k}: ${v}`)] : []),
    ...(details.length ? ["", "WHO AND HOW", ...details.map(([k, v]) => `  ${k}: ${v}`)] : []),
    ...(notes.length ? ["", ...notes] : []),
    ...(e.next ? ["", `WHAT TO DO: ${e.next}`] : []),
    ...(e.noButton ? [] : ["", `Review page: ${reviewUrl()}`]),
  ].join("\n");
  return { html, text };
}

export async function notifyReviewer(email: ReviewerEmail): Promise<boolean> {
  const to = process.env.RESULTS_UPDATES_NOTIFY_EMAIL;
  const { html, text } = renderReviewerEmail(email);
  const log: MessageLog | undefined = email.requestId ? { requestId: email.requestId, kind: email.kind ?? email.tone, sentTo: "You" } : undefined;
  const out = to ? await deliver({ to, replyTo: email.replyTo, subject: email.subject, text, html }) : { sent: false, via: null };
  await logMessage("timer", log, email.subject, text, out.sent, out.via);
  return out.sent;
}

// ---------------------------------------------------------------------------
// Emails to the runner about their request.
//
// Privacy rule: these only ever repeat back what the runner (or Michelle)
// typed for this request. Nothing from the registration as it was before is
// included, so sending in bad details can never be used to fish out someone
// else's information.
// ---------------------------------------------------------------------------

export type RunnerEmail = {
  subject: string;
  heading: string;
  /** Plain sentences above the details. */
  intro: string[];
  /** Label and value pairs, shown as a small table. */
  rows?: Array<[string, string]>;
  /** A bulleted list (what we are asking for). */
  bullets?: string[];
  /** A note from the timer, in her words. */
  note?: string | null;
  /** Plain sentences under the details. */
  outro?: string[];
  button?: { label: string; url: string };
  /** The race, shown under the heading. */
  race?: string;
  /** A short label above the label-and-value block. */
  rowsLabel?: string;
  /** Why the person is getting this email, when it is not because they typed this address. */
  footer?: string;
};

/** The branded email, as HTML plus a plain-text copy. Pure, so it can be tested. */
export function renderRunnerEmail(e: RunnerEmail): { html: string; text: string } {
  const rows = e.rows ?? [];
  const bullets = (e.bullets ?? [])
    .map((b) => `<tr><td valign="top" style="padding:0 10px 10px 0;${FONT};font-size:16px;line-height:24px;color:${BRAND.blue};font-weight:700">&#10003;</td><td style="padding:0 0 10px;${FONT};font-size:16px;line-height:24px;color:${BRAND.ink}">${escapeHtml(b)}</td></tr>`)
    .join("");
  const body = [
    e.intro.map(para).join(""),
    rows.length ? (e.rowsLabel ? label(e.rowsLabel) : "") + pairs(rows) : "",
    bullets ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 10px">${bullets}</table>` : "",
    e.note
      ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:4px 0 20px"><tr><td style="border-left:5px solid ${BRAND.yellow};background:${BRAND.page};border-radius:8px;padding:14px 16px">${label("A note from the timing team")}<div style="${FONT};font-size:16px;line-height:24px;color:${BRAND.ink}">${escapeHtml(e.note)}</div></td></tr></table>`
      : "",
    e.button ? buttonHtml(e.button) : "",
    (e.outro ?? []).map(para).join(""),
  ].join("\n");
  const html = frame({
    preheader: e.intro[0] ?? e.heading,
    kicker: "Race timing",
    heading: e.heading,
    sub: e.race,
    body,
    footer: e.footer ?? `Race timing by ${BRAND.name}. You are getting this because a results update was sent with this email address.`,
  });
  const text = [
    e.heading,
    ...(e.race ? [e.race] : []),
    "",
    ...e.intro,
    ...(rows.length ? ["", ...rows.map(([k, v]) => `${k}: ${v}`)] : []),
    ...(e.bullets?.length ? ["", ...e.bullets.map((b) => `- ${b}`)] : []),
    ...(e.note ? ["", `Note from the timing team: ${e.note}`] : []),
    ...(e.button ? ["", `${e.button.label}: ${e.button.url}`] : []),
    ...(e.outro?.length ? ["", ...e.outro] : []),
    "",
    `${BRAND.name} race timing`,
  ].join("\n");
  return { html, text };
}

/** Send a branded email to the runner. Replies go to the timer's inbox. */
export async function sendRunnerEmail(to: string, email: RunnerEmail, log?: MessageLog): Promise<boolean> {
  const { html, text } = renderRunnerEmail(email);
  const out = await deliver({ to, replyTo: process.env.RESULTS_UPDATES_NOTIFY_EMAIL || undefined, subject: email.subject, text, html });
  await logMessage("runner", log, email.subject, text, out.sent, out.via);
  return out.sent;
}

/**
 * The confirmation link. It shows exactly what was asked for, in the words
 * that were typed on the form, so the person can see what they are agreeing
 * to. Nothing from the registration itself is included.
 */
export function confirmationEmail(raceName: string, link: string, asked: Array<[string, string]> = []): RunnerEmail {
  return {
    subject: `Confirm your results update: ${raceName}`,
    heading: "Is this your update?",
    race: raceName,
    intro: [
      asked.length
        ? "Someone asked to update your race details. Here is exactly what they asked for:"
        : "Someone asked to update your race details.",
    ],
    rowsLabel: "What was asked",
    rows: asked,
    button: { label: "Review and confirm", url: link },
    outro: [
      "Nothing changes unless you confirm. The button opens a page that shows this again, with a Confirm button and a This wasn't me button.",
      "The button works for 24 hours. If this wasn't you, you can also just ignore this email.",
    ],
    footer: `Race timing by ${BRAND.name}. You are getting this because your bib number or name was entered on the results update form for this race.`,
  };
}

export async function sendRunnerConfirmation(
  to: string,
  raceName: string,
  link: string,
  requestId?: string,
  asked: Array<[string, string]> = [],
): Promise<boolean> {
  return sendRunnerEmail(
    to,
    confirmationEmail(raceName, link, asked),
    requestId ? { requestId, kind: "confirm_link", sentTo: "The email on their registration", redact: link } : undefined,
  );
}

/** How long an unsent email keeps being retried. */
const RESEND_FOR_MS = 2 * 60 * 60 * 1000;

/**
 * Cron: try again to send emails that failed on both mail routes. The saved
 * copy holds the words but not the styled layout or a registration's address,
 * so what can be resent is: anything to the timer, and outcome emails to the
 * address the runner typed. A confirmation link is never resent (its private
 * link is not kept); those requests reach the timer through the unconfirmed
 * alert instead. Returns how many went out.
 */
export async function resendUnsent(now = new Date()): Promise<number> {
  const waiting = await db
    .select({
      id: updateMessages.id,
      audience: updateMessages.audience,
      subject: updateMessages.subject,
      body: updateMessages.body,
      lookupKey: updateRequests.lookupKey,
    })
    .from(updateMessages)
    .innerJoin(updateRequests, eq(updateRequests.id, updateMessages.requestId))
    .where(
      and(
        eq(updateMessages.sent, false),
        ne(updateMessages.kind, "confirm_link"),
        gt(updateMessages.createdAt, new Date(now.getTime() - RESEND_FOR_MS)),
      ),
    )
    .orderBy(asc(updateMessages.createdAt))
    .limit(20);
  let sent = 0;
  for (const m of waiting) {
    const timer = m.audience === "timer";
    const typed = (m.lookupKey as { contact_email?: unknown } | null)?.contact_email;
    const to = timer ? process.env.RESULTS_UPDATES_NOTIFY_EMAIL : typeof typed === "string" && typed.includes("@") ? typed : undefined;
    if (!to) continue;
    const html = `<div style="${FONT};font-size:16px;line-height:24px;color:${BRAND.ink};white-space:pre-wrap">${escapeHtml(m.body)}</div>`;
    const out = await deliver({
      to,
      replyTo: timer ? undefined : process.env.RESULTS_UPDATES_NOTIFY_EMAIL || undefined,
      subject: m.subject,
      text: m.body,
      html,
    });
    if (!out.sent) continue;
    sent += 1;
    await db
      .update(updateMessages)
      .set({ sent: true, via: out.via })
      .where(and(eq(updateMessages.id, m.id), eq(updateMessages.sent, false)));
  }
  return sent;
}
