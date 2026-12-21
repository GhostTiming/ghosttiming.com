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

export async function notifyReviewer(subject: string, lines: string[]): Promise<boolean> {
  const to = process.env.RESULTS_UPDATES_NOTIFY_EMAIL;
  const t = transport();
  if (!to || !t) return false;
  try {
    await t.mailer.sendMail({
      from: t.from,
      to,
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
