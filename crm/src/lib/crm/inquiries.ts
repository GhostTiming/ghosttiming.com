import type { Pool } from "pg";

export const inquiryStatuses = ["new", "replied", "closed", "spam"] as const;
export type InquiryStatus = (typeof inquiryStatuses)[number];

export const inquiryNeedLabels: Record<string, string> = {
  race_timing: "Race timing",
  timing_support: "Timing support",
  consulting: "Consulting",
  race_study: "Race study",
  other: "Something else",
};

export const inquiryRoutingLabels: Record<string, string> = {
  run_4_a_cause: "Run 4 a Cause",
  ghost_timing: "Ghost Timing",
  review: "Needs a look",
};

export const inquiryStatusLabels: Record<InquiryStatus, string> = {
  new: "New",
  replied: "Replied",
  closed: "Closed",
  spam: "Spam",
};

/** Human labels for the need-specific answers the public form stores in `details`. */
export const inquiryDetailLabels: Record<string, string> = {
  distances: "Distances",
  expected_participants: "Expected participants",
  registration_platform: "Registration",
  own_equipment: "Own timing equipment",
  timing_mode: "On-site or remote",
  systems: "Timing systems",
  website: "Website",
};

export type InquiryRow = {
  id: string;
  need: string;
  routing: string;
  status: InquiryStatus;
  name: string;
  email: string;
  phone: string | null;
  organization: string | null;
  eventName: string | null;
  eventDate: string | null;
  location: string | null;
  message: string | null;
  details: Record<string, unknown>;
  sourcePage: string | null;
  sessionId: string | null;
  emailNotifiedAt: string | null;
  handledAt: string | null;
  handledByName: string | null;
  notes: string | null;
  createdAt: string;
};

export type InquiryFilter = "open" | "all" | InquiryStatus;

export function parseInquiryFilter(value: string | undefined): InquiryFilter {
  if (value === "all" || value === "open") return value;
  if (value && (inquiryStatuses as readonly string[]).includes(value)) return value as InquiryStatus;
  return "open";
}

/** "open" means anything still waiting on a reply. */
export async function listInquiries(pool: Pool, filter: InquiryFilter): Promise<InquiryRow[]> {
  const where =
    filter === "all" ? "" : filter === "open" ? "WHERE i.status = 'new'" : "WHERE i.status = $1";
  const params = filter === "all" || filter === "open" ? [] : [filter];
  const result = await pool.query<InquiryRow>(
    `
      SELECT
        i.id,
        i.need,
        i.routing,
        i.status,
        i.name,
        i.email,
        i.phone,
        i.organization,
        i.event_name AS "eventName",
        to_char(i.event_date, 'YYYY-MM-DD') AS "eventDate",
        i.location,
        i.message,
        i.details,
        i.source_page AS "sourcePage",
        i.session_id AS "sessionId",
        i.email_notified_at AS "emailNotifiedAt",
        i.handled_at AS "handledAt",
        u.name AS "handledByName",
        i.notes,
        i.created_at AS "createdAt"
      FROM crm.website_inquiries i
      LEFT JOIN crm.users u ON u.id = i.handled_by_user_id
      ${where}
      ORDER BY i.created_at DESC
      LIMIT 200
    `,
    params,
  );
  return result.rows;
}

export async function countInquiriesByStatus(pool: Pool): Promise<Record<InquiryStatus, number>> {
  const counts: Record<InquiryStatus, number> = { new: 0, replied: 0, closed: 0, spam: 0 };
  const result = await pool.query<{ status: InquiryStatus; count: string }>(
    `SELECT status, count(*)::text AS count FROM crm.website_inquiries GROUP BY status`,
  );
  for (const row of result.rows) counts[row.status] = Number(row.count);
  return counts;
}

/** For the nav badge. Never throws: the badge is not worth breaking the page over. */
export async function countNewInquiries(pool: Pool): Promise<number> {
  try {
    const result = await pool.query<{ count: string }>(
      `SELECT count(*)::text AS count FROM crm.website_inquiries WHERE status = 'new'`,
    );
    return Number(result.rows[0]?.count ?? 0);
  } catch {
    return 0;
  }
}

export function formatInquiryDetail(value: unknown): string {
  if (Array.isArray(value)) return value.map(String).join(", ");
  if (value === null || value === undefined) return "";
  return String(value);
}
