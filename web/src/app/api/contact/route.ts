import { neon } from "@neondatabase/serverless";
import { NextResponse } from "next/server";
import nodemailer from "nodemailer";
import {
  ASKS_ABOUT_RACE,
  DISTANCES,
  MESSAGE_REQUIRED,
  NEED_VALUES,
  OWN_EQUIPMENT,
  REGISTRATION,
  ROUTING_LABEL,
  SYSTEMS,
  TIMING_MODE,
  needLabel,
  routeInquiry,
  type Need,
} from "@/lib/inquiry";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const MIN_SUBMISSION_AGE_MS = 2500;
const MAX_SUBMISSION_AGE_MS = 1000 * 60 * 60 * 2;
const CRM_INQUIRIES_URL = "https://crm.ghosttiming.com/website/inquiries";

/** One line of text: no control characters, no angle brackets, single spaces. */
function line(value: unknown, max = 200): string {
  if (typeof value !== "string") return "";
  return value
    .replace(/[\u0000-\u001F\u007F]/g, " ")
    .replace(/[<>]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}

/** A message: keeps line breaks, drops everything else unsafe. */
function paragraph(value: unknown, max = 5000): string {
  if (typeof value !== "string") return "";
  return value
    .replace(/\r\n?/g, "\n")
    .replace(/[\u0000-\u0009\u000B-\u001F\u007F]/g, " ")
    .replace(/[<>]/g, "")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, max);
}

function oneOf<T extends readonly string[]>(value: unknown, allowed: T): T[number] | "" {
  return typeof value === "string" && (allowed as readonly string[]).includes(value) ? (value as T[number]) : "";
}

function someOf<T extends readonly string[]>(value: unknown, allowed: T): T[number][] {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.filter((v): v is T[number] => typeof v === "string" && (allowed as readonly string[]).includes(v)))];
}

function isEmail(value: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

function isPhone(value: string) {
  return /^[+\d().\-\s]{7,25}$/.test(value);
}

function isIsoDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().startsWith(value);
}

function bad(error: string) {
  return NextResponse.json({ ok: false, error }, { status: 400 });
}

type Details = {
  distances?: string[];
  expected_participants?: number;
  registration_platform?: string;
  own_equipment?: string;
  timing_mode?: string;
  systems?: string[];
  website?: string;
};

function readDetails(need: Need, raw: unknown): Details {
  const input = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const details: Details = {};
  if (need === "race_timing") {
    const distances = someOf(input.distances, DISTANCES);
    if (distances.length) details.distances = distances;
    const participants = Number.parseInt(String(input.expected_participants ?? ""), 10);
    if (Number.isFinite(participants) && participants > 0 && participants <= 100000) {
      details.expected_participants = participants;
    }
    const registration = oneOf(input.registration_platform, REGISTRATION);
    if (registration) details.registration_platform = registration;
    details.own_equipment = oneOf(input.own_equipment, OWN_EQUIPMENT) || "No";
  }
  if (need === "timing_support") {
    const mode = oneOf(input.timing_mode, TIMING_MODE);
    if (mode) details.timing_mode = mode;
    const systems = someOf(input.systems, SYSTEMS);
    if (systems.length) details.systems = systems;
  }
  if (need === "race_timing" || need === "race_study") {
    const website = line(input.website, 300);
    if (website) details.website = website;
  }
  return details;
}

function getDatabaseUrl() {
  return process.env.INQUIRIES_DATABASE_URL || process.env.DATABASE_URL || "";
}

function smtpConfig() {
  const keys = ["CONTACT_TO_EMAIL", "CONTACT_FROM_EMAIL", "SMTP_HOST", "SMTP_PORT", "SMTP_USER", "SMTP_PASS"] as const;
  const values = Object.fromEntries(keys.map((k) => [k, process.env[k] ?? ""])) as Record<(typeof keys)[number], string>;
  if (keys.some((k) => !values[k])) return null;
  const port = Number.parseInt(values.SMTP_PORT, 10);
  if (!Number.isInteger(port) || port <= 0) return null;
  return { ...values, port };
}

export async function POST(request: Request) {
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return bad("That didn't come through. Please try again.");
  }

  // Spam checks: a hidden field people never fill, and a minimum time on the page.
  if (line(body.website, 256)) return bad("Submission blocked.");
  const startedAt = Number.parseInt(line(body.formStartedAt, 32), 10);
  if (!Number.isFinite(startedAt)) return bad("Please reload the page and try again.");
  const elapsed = Date.now() - startedAt;
  if (elapsed < MIN_SUBMISSION_AGE_MS || elapsed > MAX_SUBMISSION_AGE_MS) {
    return bad("Please reload the page and try again.");
  }

  const need = oneOf(body.need, NEED_VALUES) as Need | "";
  if (!need) return bad("Choose what you need help with.");

  const name = line(body.name, 120);
  const email = line(body.email, 254).toLowerCase();
  const phone = line(body.phone, 40);
  const organization = line(body.organization, 160);
  const asksAboutRace = ASKS_ABOUT_RACE.includes(need);
  const eventName = asksAboutRace ? line(body.eventName, 160) : "";
  const eventDate = asksAboutRace ? line(body.eventDate, 20) : "";
  const location = asksAboutRace ? line(body.location, 160) : "";
  const message = paragraph(body.message);
  const sourcePage = line(body.sourcePage, 200);
  const visitId = /^[0-9a-f-]{36}$/i.test(line(body.visitId, 64)) ? line(body.visitId, 64) : "";
  const details = readDetails(need, body.details);

  if (!name) return bad("Add your name so I know who I'm talking to.");
  if (!email || !isEmail(email)) return bad("Add an email address I can reply to.");
  if (phone && !isPhone(phone)) return bad("That phone number doesn't look right.");
  if (eventDate && !isIsoDate(eventDate)) return bad("That race date doesn't look right.");
  if (MESSAGE_REQUIRED.includes(need) && !message) return bad("Add a short note about what you're looking for.");
  if (!message && !eventName && !eventDate && !location) {
    return bad("Add a few details about your race or a short note.");
  }

  const routing = routeInquiry(need, details.own_equipment);

  // 1. Save to the CRM. This is the record of truth; email is only the alert.
  let inquiryId: string | null = null;
  const databaseUrl = getDatabaseUrl();
  if (databaseUrl) {
    try {
      const sql = neon(databaseUrl);
      const rows = await sql`
        INSERT INTO crm.website_inquiries
          (need, routing, name, email, phone, organization, event_name, event_date, location, message, details, source_page, session_id)
        VALUES
          (${need}, ${routing}, ${name}, ${email}, ${phone || null}, ${organization || null},
           ${eventName || null}, ${eventDate || null}::date, ${location || null}, ${message || null},
           ${JSON.stringify(details)}::jsonb, ${sourcePage || null}, ${visitId || null})
        RETURNING id
      `;
      inquiryId = String(rows[0]?.id ?? "") || null;
    } catch (error) {
      console.error("Contact form: could not save inquiry to the CRM", error);
    }
  } else {
    console.error("Contact form: no database URL configured");
  }

  // 2. Send the email alert.
  let emailed = false;
  const smtp = smtpConfig();
  if (smtp) {
    try {
      const detailLines = Object.entries(details).map(
        ([key, value]) => `${key.replace(/_/g, " ")}: ${Array.isArray(value) ? value.join(", ") : value}`,
      );
      const text = [
        `${needLabel(need)} inquiry (${ROUTING_LABEL[routing]})`,
        "",
        `Name: ${name}`,
        `Email: ${email}`,
        phone ? `Phone: ${phone}` : null,
        organization ? `Organization: ${organization}` : null,
        eventName ? `Race: ${eventName}` : null,
        eventDate ? `Race date: ${eventDate}` : null,
        location ? `Where: ${location}` : null,
        ...detailLines,
        "",
        message || "(No message)",
        "",
        inquiryId ? `Saved in the CRM: ${CRM_INQUIRIES_URL}` : "This one did NOT save to the CRM. Reply from this email.",
      ]
        .filter((l): l is string => l !== null)
        .join("\n");

      const transporter = nodemailer.createTransport({
        host: smtp.SMTP_HOST,
        port: smtp.port,
        secure: smtp.port === 465,
        auth: { user: smtp.SMTP_USER, pass: smtp.SMTP_PASS },
      });
      await transporter.sendMail({
        to: smtp.CONTACT_TO_EMAIL,
        from: smtp.CONTACT_FROM_EMAIL,
        replyTo: email,
        subject: `[${ROUTING_LABEL[routing]}] ${needLabel(need)}: ${name}${eventName ? `, ${eventName}` : ""}`,
        text,
      });
      emailed = true;
    } catch (error) {
      console.error("Contact form: email alert failed", error);
    }
  }

  if (inquiryId && emailed && databaseUrl) {
    try {
      const sql = neon(databaseUrl);
      await sql`UPDATE crm.website_inquiries SET email_notified_at = now() WHERE id = ${inquiryId}::uuid`;
    } catch {
      // Not worth failing the visitor over.
    }
  }

  if (!inquiryId && !emailed) {
    return NextResponse.json({ ok: false, error: "That didn't go through on my end." }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}
