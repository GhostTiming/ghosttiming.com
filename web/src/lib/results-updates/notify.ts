import nodemailer from "nodemailer";

/**
 * Email for results updates, through the same SMTP settings as the contact form.
 *
 * - Reviewer alerts go to RESULTS_UPDATES_NOTIFY_EMAIL. Nothing is sent if it is unset.
 * - Runner confirmation links go to the email on the runner's registration,
 *   only after the bib or name matched exactly one registration.
 */

function transport() {
  const host = process.env.SMTP_HOST;
  const port = Number(process.env.SMTP_PORT || 587);
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;
  const from = process.env.CONTACT_FROM_EMAIL;
  if (!host || !user || !pass || !from) return null;
  return {
    from,
    mailer: nodemailer.createTransport({ host, port, secure: port === 465, auth: { user, pass } }),
  };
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

export async function notifyReviewer(subject: string, lines: string[], opts?: { replyTo?: string }): Promise<boolean> {
  const to = process.env.RESULTS_UPDATES_NOTIFY_EMAIL;
  const t = transport();
  if (!to || !t) return false;
  try {
    await t.mailer.sendMail({
      from: t.from,
      to,
      replyTo: opts?.replyTo,
      subject,
      text: [...lines, "", `Review: ${reviewUrl()}`].join("\n"),
    });
    return true;
  } catch (err) {
    console.error("[results-updates] reviewer email failed", err instanceof Error ? err.message : err);
    return false;
  }
}

export async function sendRunnerConfirmation(to: string, raceName: string, link: string): Promise<boolean> {
  const t = transport();
  if (!t) return false;
  try {
    await t.mailer.sendMail({
      from: t.from,
      to,
      subject: `Confirm your results update: ${raceName}`,
      text: [
        `Someone asked to update your registration details for ${raceName}.`,
        "",
        "If that was you, confirm here within 24 hours:",
        link,
        "",
        "If it wasn't you, ignore this email and nothing will change.",
        "",
        "Run 4 a Cause race timing",
      ].join("\n"),
    });
    return true;
  } catch (err) {
    console.error("[results-updates] runner email failed", err instanceof Error ? err.message : err);
    return false;
  }
}

// ---------------------------------------------------------------------------
// Emails to the runner about what happened to their request.
//
// Privacy rule: these only ever repeat back what the runner (or Michelle)
// typed for this request. Nothing from the registration as it was before is
// included, so sending in bad details can never be used to fish out someone
// else's information.
// ---------------------------------------------------------------------------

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
};

/** The branded email, as HTML plus a plain-text copy. Pure, so it can be tested. */
export function renderRunnerEmail(e: RunnerEmail): { html: string; text: string } {
  const font = "font-family:Inter,'Segoe UI',Helvetica,Arial,sans-serif";
  const p = (t: string) => `<p style="margin:0 0 14px;${font};font-size:16px;line-height:24px;color:${BRAND.ink}">${escapeHtml(t)}</p>`;
  const rows = (e.rows ?? [])
    .map(
      ([k, v]) =>
        `<tr><td style="padding:10px 14px;${font};font-size:14px;color:${BRAND.muted};border-bottom:1px solid ${BRAND.border};white-space:nowrap">${escapeHtml(k)}</td>` +
        `<td style="padding:10px 14px;${font};font-size:16px;font-weight:600;color:${BRAND.ink};border-bottom:1px solid ${BRAND.border}">${escapeHtml(v)}</td></tr>`,
    )
    .join("");
  const bullets = (e.bullets ?? []).map((b) => `<li style="margin:0 0 8px;${font};font-size:16px;line-height:24px;color:${BRAND.ink}">${escapeHtml(b)}</li>`).join("");
  const html = `<!doctype html><html><body style="margin:0;padding:0;background:${BRAND.page}">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${BRAND.page}"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border:1px solid ${BRAND.border};border-radius:12px;overflow:hidden">
<tr><td style="background:${BRAND.blue};padding:20px 24px">
<table role="presentation" cellpadding="0" cellspacing="0"><tr>
<td style="background:#ffffff;border-radius:8px;padding:6px"><img src="${BRAND.logo}" alt="${BRAND.name}" height="40" style="display:block;height:40px;width:auto;border:0;${font};font-size:13px;font-weight:700;color:${BRAND.blue}"></td>
<td style="padding-left:14px;${font};font-size:13px;letter-spacing:0.08em;text-transform:uppercase;color:#ffffff">${BRAND.name} race timing</td>
</tr></table>
<h1 style="margin:16px 0 0;font-family:Poppins,'Segoe UI',Helvetica,Arial,sans-serif;font-size:24px;line-height:30px;color:#ffffff">${escapeHtml(e.heading)}</h1>
</td></tr>
<tr><td style="background:${BRAND.yellow};height:5px;line-height:5px;font-size:5px">&nbsp;</td></tr>
<tr><td style="padding:24px">
${e.intro.map(p).join("")}
${rows ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:4px 0 18px;border:1px solid ${BRAND.border};border-bottom:0;border-radius:8px;border-collapse:separate;overflow:hidden">${rows}</table>` : ""}
${bullets ? `<ul style="margin:0 0 14px;padding-left:22px">${bullets}</ul>` : ""}
${e.note ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:4px 0 18px"><tr><td style="border-left:4px solid ${BRAND.yellow};background:${BRAND.page};padding:12px 14px;${font};font-size:15px;line-height:22px;color:${BRAND.ink}"><strong>Note from the timing team:</strong><br>${escapeHtml(e.note)}</td></tr></table>` : ""}
${(e.outro ?? []).map(p).join("")}
${e.button ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:6px 0 4px"><tr><td style="background:${BRAND.yellow};border-radius:8px"><a href="${escapeHtml(e.button.url)}" style="display:inline-block;padding:12px 20px;${font};font-size:16px;font-weight:700;color:${BRAND.ink};text-decoration:none">${escapeHtml(e.button.label)}</a></td></tr></table>` : ""}
</td></tr>
<tr><td style="padding:16px 24px;border-top:1px solid ${BRAND.border};${font};font-size:13px;line-height:19px;color:${BRAND.muted}">Race timing by ${BRAND.name}. You are getting this because a results update was sent with this email address.</td></tr>
</table></td></tr></table></body></html>`;
  const text = [
    e.heading,
    "",
    ...e.intro,
    ...(e.rows?.length ? ["", ...e.rows.map(([k, v]) => `${k}: ${v}`)] : []),
    ...(e.bullets?.length ? ["", ...e.bullets.map((b) => `- ${b}`)] : []),
    ...(e.note ? ["", `Note from the timing team: ${e.note}`] : []),
    ...(e.outro?.length ? ["", ...e.outro] : []),
    ...(e.button ? ["", `${e.button.label}: ${e.button.url}`] : []),
    "",
    `${BRAND.name} race timing`,
  ].join("\n");
  return { html, text };
}

/** Send a branded email to the runner. Replies go to the timer's inbox. */
export async function sendRunnerEmail(to: string, email: RunnerEmail): Promise<boolean> {
  const t = transport();
  if (!t) return false;
  const { html, text } = renderRunnerEmail(email);
  try {
    await t.mailer.sendMail({
      from: t.from,
      to,
      replyTo: process.env.RESULTS_UPDATES_NOTIFY_EMAIL || undefined,
      subject: email.subject,
      text,
      html,
    });
    return true;
  } catch (err) {
    console.error("[results-updates] runner email failed", err instanceof Error ? err.message : err);
    return false;
  }
}
