import {
  ArrowLeft,
  Banknote,
  Building2,
  CalendarClock,
  CalendarDays,
  Circle,
  CircleCheck,
  MapPin,
  Plus,
} from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  restoreBookingCatalogMatchAction,
  updateBookingEventAction,
  updateBookingFinancialsAction,
  updateBookingRelationshipsAction,
} from "@/app/booking-actions";
import {
  addCoursePointAction,
  deleteCoursePointAction,
  deleteOccurrenceRaceAction,
  resyncBookingCatalogRacesAction,
  saveCoursePointAction,
  saveOccurrenceRaceAction,
  updateOccurrenceOperationsAction,
} from "@/app/operations-actions";
import {
  permanentlyDeleteBookingAction,
  setBookingArchivedAction,
} from "@/app/lifecycle-actions";
import { ActivityAndTasksFeed } from "@/components/activity-and-tasks-feed";
import { CatalogMatchControls } from "@/components/catalog-match-controls";
import { CollapsibleCard } from "@/components/collapsible-card";
import { InlineEdit } from "@/components/booking/inline-edit";
import { SetupStep } from "@/components/booking/setup-step";
import { BookingExpenses } from "@/components/booking/booking-expenses";
import { easternToday } from "@/lib/crm/booking-list";
import { ExternalHref, MailtoLink } from "@/components/crm-links";
import { UncoupleCatalogButton } from "@/components/uncouple-catalog-button";
import { RenewBookingDialog } from "@/components/renew-booking-dialog";
import { CopyEventStartTimeButton } from "@/components/copy-event-start-time-button";
import { BookingStagePath } from "@/components/booking-stage-path";
import { EventLogo } from "@/components/event-logo";
import { PendingSubmitButton } from "@/components/pending-submit-button";
import { CatalogEventOverview } from "@/components/prospecting/event-overview";
import { ScheduleOverrideEditor } from "@/components/schedule-override-editor";
import { ActivityTimelineItem } from "@/components/activity-timeline-item";
import { CrewAssignmentPanel } from "@/components/crew-assignment-panel";
import { AgeGroupFileTools } from "@/components/age-group-file-tools";
import { RaceScoringEditor } from "@/components/race-scoring-editor";
import { BookingCalendarCard } from "@/components/google/booking-calendar-card";
import { TaskCalendarSyncControl } from "@/components/google/task-calendar-sync-control";
import { ResyncGmailButton } from "@/components/google/resync-gmail-button";
import { ActivityComposer } from "@/components/outreach/activity-composer";
import { MeetingWrapUpButton } from "@/components/outreach/meeting-wrap-up-button";
import { getPool } from "@/db";
import { bookingOrgScopeParam } from "@/lib/auth/access";
import { redactBookingFinancials } from "@/lib/auth/financials";
import { requireOperationsAccess } from "@/lib/auth/server";
import { loadContactOrgScope } from "@/lib/crm/contact-queries";
import { personInContactScopeSql } from "@/lib/crm/contacts";
import { personTaggedToClientOrgSql } from "@/lib/crm/crew";
import { buildActivityTaskFeed } from "@/lib/crm/activity-feed";
import { bookingReadiness } from "@/lib/crm/booking-readiness";
import {
  loadCatalogListingCandidates,
  asCatalogQuery,
  resolveCatalogListingQuery,
  suggestCatalogMatches,
} from "@/lib/crm/catalog-link";
import { eventMatchKey } from "@/lib/crm/event-matching";
import { buildGoogleCalendarUrl } from "@/lib/crm/google-calendar";
import {
  closedLostReasonLabels,
  formatCalendarDate,
  formatTaskHeadline,
  isClosedLostReason,
} from "@/lib/crm/domain";
import { isMeetingActivity, parseMeetingMetadata } from "@/lib/crm/outreach-activity";
import { getCatalogOverview } from "@/lib/crm/queries";
import { parseRouteUuid } from "@/lib/crm/route-id";
import { firstParam } from "@/lib/crm/search-params";
import { uniqueNormalizedEmails } from "@/lib/google/email-match";
import {
  parseRaceScoring,
  scoringFromLegacyText,
  summarizeRaceScoring,
} from "@/lib/crm/race-scoring";
import {
  asSignatureSummaries,
  listUserEmailSignatures,
} from "@/lib/crm/email-signatures";
import { asTemplateSummaries, listUserEmailTemplates } from "@/lib/crm/email-templates";

type BookingDetail = {
  id: string;
  archived_at: string | null;
  occurrence_id: string;
  occurrence_year: number | null;
  event_id: string;
  event_name: string;
  logo_url: string | null;
  catalog_race_listing_id: string | null;
  catalog_match_dismissed_at: string | null;
  source_type: string;
  external_source_id: string | null;
  race_date_local: string | null;
  race_date: string | null;
  timezone: string | null;
  registration_url: string | null;
  registration_url_override: string | null;
  location: string;
  street: string | null;
  street2: string | null;
  city: string | null;
  state: string | null;
  zipcode: string | null;
  street_override: string | null;
  street2_override: string | null;
  city_override: string | null;
  state_override: string | null;
  zipcode_override: string | null;
  timer_location: string | null;
  direct_client: string;
  direct_client_id: string;
  event_owner: string | null;
  event_owner_id: string | null;
  primary_contact_person_id: string | null;
  primary_contact: string | null;
  primary_contact_email: string | null;
  assigned_user_id: string | null;
  assignee: string | null;
  stage_key: string;
  closed_lost_reason: string | null;
  closed_lost_note: string | null;
  circle_back_on: string | null;
  expected_revenue: string | null;
  actual_revenue: string | null;
  amount_paid: string | null;
  completed_at: string | null;
  completed_local: string | null;
  payment_due_at: string | null;
  payment_due_local: string | null;
  payment_at: string | null;
  payment_local: string | null;
  race_number: string | null;
  live_invoice_number: string | null;
  invoice_number: string | null;
  invoice_needs_review: boolean | null;
  notes: string | null;
  source_prospect_id: string | null;
  hardware_event_name: string | null;
  crew_skipped_at: string | null;
  scoring_expectations: string | null;
  post_event_expectations: string | null;
  operations_notes: string | null;
  calculated_arrival_at: string | null;
  arrival_override_at: string | null;
  arrival_override_local: string | null;
  calculated_departure_at: string | null;
  departure_override_at: string | null;
  departure_override_local: string | null;
};

function formatDate(value: string | null, includeTime = false) {
  if (!value) return "—";
  return new Intl.DateTimeFormat("en-US", {
    dateStyle: "medium",
    ...(includeTime ? { timeStyle: "short" as const } : {}),
    timeZone: "America/New_York",
  }).format(new Date(value));
}

export default async function BookingDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ bookingId: string }>;
  searchParams: Promise<{ listingQ?: string }>;
}) {
  const access = await requireOperationsAccess();
  const contactScope = await loadContactOrgScope(access);
  const bookingId = parseRouteUuid((await params).bookingId);
  const { listingQ } = await searchParams;
  const detail = await getPool().query<BookingDetail>(
    `
      SELECT
        b.id::text,
        b.archived_at::text,
        occurrence.id::text AS occurrence_id,
        occurrence.occurrence_year,
        event.id::text AS event_id,
        event.name AS event_name,
        COALESCE(listing.logo_url, source_listing.logo_url) AS logo_url,
        event.catalog_race_listing_id,
        event.catalog_match_dismissed_at::text,
        event.source_type::text AS source_type,
        event.external_source_id,
        occurrence.race_date::text,
        to_char(occurrence.race_date AT TIME ZONE
          COALESCE(occurrence.timezone, 'America/New_York'),
          'YYYY-MM-DD"T"HH24:MI') AS race_date_local,
        COALESCE(occurrence.timezone, listing.timezone, source_listing.timezone) AS timezone,
        COALESCE(occurrence.registration_url_override, event.website, listing.registration_url,
                 listing.external_race_url, source_listing.registration_url,
                 source_listing.external_race_url) AS registration_url,
        occurrence.registration_url_override,
        concat_ws(', ',
          NULLIF(COALESCE(NULLIF(occurrence.street_override, ''), listing.street, source_listing.street), ''),
          NULLIF(COALESCE(NULLIF(occurrence.street2_override, ''), listing.street2, source_listing.street2), ''),
          NULLIF(COALESCE(NULLIF(occurrence.city_override, ''), listing.city, source_listing.city), ''),
          NULLIF(COALESCE(NULLIF(occurrence.state_override, ''), listing.state, source_listing.state), ''),
          NULLIF(COALESCE(NULLIF(occurrence.zipcode_override, ''), listing.zipcode, source_listing.zipcode), '')
        ) AS location,
        COALESCE(NULLIF(occurrence.street_override, ''), listing.street, source_listing.street) AS street,
        COALESCE(NULLIF(occurrence.street2_override, ''), listing.street2, source_listing.street2) AS street2,
        COALESCE(NULLIF(occurrence.city_override, ''), listing.city, source_listing.city) AS city,
        COALESCE(NULLIF(occurrence.state_override, ''), listing.state, source_listing.state) AS state,
        COALESCE(NULLIF(occurrence.zipcode_override, ''), listing.zipcode, source_listing.zipcode) AS zipcode,
        occurrence.street_override,
        occurrence.street2_override,
        occurrence.city_override,
        occurrence.state_override,
        occurrence.zipcode_override,
        occurrence.timer_location::text,
        client.name AS direct_client,
        client.id::text AS direct_client_id,
        owner.name AS event_owner,
        owner.id::text AS event_owner_id,
        b.primary_contact_person_id::text,
        primary_contact.display_name AS primary_contact,
        primary_contact.email AS primary_contact_email,
        b.assigned_user_id::text,
        assignee.name AS assignee,
        stage.key AS stage_key,
        b.closed_lost_reason,
        b.closed_lost_note,
        b.circle_back_on::text,
        b.expected_revenue::text,
        b.actual_revenue::text,
        b.amount_paid::text,
        b.completed_at::text,
        to_char(b.completed_at AT TIME ZONE 'America/New_York',
          'YYYY-MM-DD"T"HH24:MI') AS completed_local,
        b.payment_due_at::text,
        to_char(b.payment_due_at AT TIME ZONE 'America/New_York',
          'YYYY-MM-DD"T"HH24:MI') AS payment_due_local,
        b.payment_at::text,
        to_char(b.payment_at AT TIME ZONE 'America/New_York',
          'YYYY-MM-DD"T"HH24:MI') AS payment_local,
        race_numbers.race_number::text,
        race_numbers.live_invoice_number,
        b.invoice_number,
        race_numbers.needs_review AS invoice_needs_review,
        b.notes,
        prospect.id::text AS source_prospect_id,
        occurrence.hardware_event_name,
        occurrence.crew_skipped_at::text,
        occurrence.scoring_expectations,
        occurrence.post_event_expectations,
        occurrence.notes AS operations_notes,
        occurrence.calculated_arrival_at::text,
        occurrence.arrival_override_at::text,
        to_char(
          occurrence.arrival_override_at AT TIME ZONE
            COALESCE(occurrence.timezone, 'America/New_York'),
          'YYYY-MM-DD"T"HH24:MI'
        ) AS arrival_override_local,
        occurrence.calculated_departure_at::text,
        occurrence.departure_override_at::text,
        to_char(
          occurrence.departure_override_at AT TIME ZONE
            COALESCE(occurrence.timezone, 'America/New_York'),
          'YYYY-MM-DD"T"HH24:MI'
        ) AS departure_override_local
      FROM crm.bookings b
      JOIN crm.event_occurrences occurrence ON occurrence.id = b.occurrence_id
      JOIN crm.events event ON event.id = occurrence.event_id
      LEFT JOIN catalog.race_listings listing
        ON listing.id = event.catalog_race_listing_id
      JOIN crm.organizations client ON client.id = b.direct_client_organization_id
      LEFT JOIN crm.organizations owner
        ON owner.id = occurrence.event_owner_organization_id
      LEFT JOIN crm.people primary_contact
        ON primary_contact.id = b.primary_contact_person_id
      LEFT JOIN crm.users assignee ON assignee.id = b.assigned_user_id
      JOIN crm.pipeline_stages stage ON stage.id = b.stage_id
      LEFT JOIN crm.booking_race_numbers race_numbers
        ON race_numbers.booking_id = b.id
      LEFT JOIN crm.prospects prospect ON prospect.converted_booking_id = b.id
      LEFT JOIN catalog.race_listings source_listing
        ON source_listing.id = prospect.race_listing_id
      WHERE b.id = $1::uuid
    `,
    [bookingId],
  );
  const bookingRow = detail.rows[0];
  if (!bookingRow) notFound();
  if (!access.canAccessOrganization(bookingRow.direct_client_id)) notFound();
  const canViewFinancials = access.canViewFinancials(bookingRow.direct_client_id);
  const booking = redactBookingFinancials(bookingRow, canViewFinancials);
  const catalogOverviewPromise = booking.catalog_race_listing_id
    ? getCatalogOverview(
        booking.catalog_race_listing_id,
        booking.race_date_local ?? booking.race_date,
      )
    : Promise.resolve(null);
  const catalogContextPromise =
    !booking.catalog_race_listing_id
    && !booking.catalog_match_dismissed_at
    && booking.source_type !== "runsignup"
      ? loadCatalogListingCandidates(
          asCatalogQuery((sql, params) => getPool().query(sql, params)),
          {
            names: [booking.event_name],
            search: firstParam(listingQ)?.trim(),
          },
        )
      : Promise.resolve(null);
  const [stages, activities, tasks, races, coursePoints, crew, prepItems, people,
    crewPeople, organizations, users, catalogOverview, catalogContext, calendarLink, emailTemplates, emailSignatures] =
    await Promise.all([
    getPool().query<{ key: string; name: string }>(
      `
        SELECT key, name FROM crm.pipeline_stages
        WHERE pipeline = 'booking' AND is_active = true
        ORDER BY sort_order
      `,
    ),
    getPool().query<{
      id: string;
      body: string;
      actor_name: string;
      actor_type: string;
      occurred_at: string;
      type: string;
      metadata: { source?: string; eventType?: string; gmailMessageId?: string; taskId?: string } | null;
    }>(
      `
        SELECT id::text, body, actor_name, actor_type::text, occurred_at::text,
               type::text, metadata
        FROM crm.activities
        WHERE booking_id = $1::uuid
        ORDER BY occurred_at DESC, created_at DESC
      `,
      [bookingId],
    ),
    getPool().query<{
      id: string;
      title: string;
      notes: string | null;
      due_at: string;
      status: "open" | "complete" | "canceled";
      calendar_sync_status: string | null;
    }>(
      `
        SELECT t.id::text, t.title, t.notes, t.due_at::text, t.status::text,
               calendar_link.sync_status::text AS calendar_sync_status
        FROM crm.tasks t
        LEFT JOIN crm.google_task_calendar_links calendar_link
          ON calendar_link.task_id = t.id
        WHERE t.booking_id = $1::uuid
        ORDER BY CASE WHEN t.status = 'open' THEN 0 ELSE 1 END, t.due_at ASC
      `,
      [bookingId],
    ),
    getPool().query<{
      id: string;
      name: string;
      distance_label: string | null;
      distance_miles: string | null;
      distance_meters: number | null;
      start_time: string | null;
      age_groups: string | null;
      awards: string | null;
      scoring: unknown;
      estimated_duration_minutes: number | null;
      duration_override_minutes: number | null;
    }>(
      `
        SELECT id::text, name, distance_label, distance_miles::text,
          distance_meters, start_time::text, age_groups, awards, scoring,
          estimated_duration_minutes, duration_override_minutes
        FROM crm.occurrence_races
        WHERE occurrence_id = $1::uuid
        ORDER BY sort_order, start_time
      `,
      [booking.occurrence_id],
    ),
    getPool().query<{
      id: string;
      name: string;
      hardware_point_name: string | null;
      notes: string | null;
    }>(
      `
        SELECT id::text, name, hardware_point_name, notes
        FROM crm.course_points
        WHERE occurrence_id = $1::uuid
        ORDER BY sort_order
      `,
      [booking.occurrence_id],
    ),
    getPool().query<{
      id: string;
      crew_name: string;
      person_id: string | null;
      freeform_name: string | null;
      role: string | null;
      notes: string | null;
      email: string | null;
      phone: string | null;
    }>(
      `
        SELECT assignment.id::text,
          COALESCE(person.display_name, assignment.freeform_name) AS crew_name,
          assignment.person_id::text, assignment.freeform_name,
          assignment.role, assignment.notes, person.email, person.phone
        FROM crm.crew_assignments assignment
        LEFT JOIN crm.people person ON person.id = assignment.person_id
        WHERE assignment.occurrence_id = $1::uuid
        ORDER BY crew_name
      `,
      [booking.occurrence_id],
    ),
    getPool().query<{
      id: string;
      key: string;
      label: string;
      status: "pending" | "complete" | "not_applicable";
      notes: string | null;
    }>(
      `
        SELECT id::text, key, label, status::text, notes
        FROM crm.booking_prep_items
        WHERE booking_id = $1::uuid
        ORDER BY CASE key WHEN 'crew_email_sent' THEN 1 ELSE 2 END
      `,
      [bookingId],
    ),
    getPool().query<{
      id: string;
      display_name: string;
      email: string | null;
      phone: string | null;
    }>(
      `
        SELECT person.id::text,
          COALESCE(
            NULLIF(person.display_name, ''),
            NULLIF(trim(concat_ws(' ', person.first_name, person.last_name)), ''),
            person.email,
            'Unnamed contact'
          ) AS display_name,
          person.email,
          person.phone
        FROM crm.people person
        WHERE person.is_active = true AND person.archived_at IS NULL
          AND ${personInContactScopeSql(1, 2)}
        ORDER BY display_name
      `,
      [contactScope.scopeOrgIds, contactScope.assignedOrgIds],
    ),
    getPool().query<{
      id: string;
      display_name: string;
      first_name: string | null;
      last_name: string | null;
      email: string | null;
      phone: string | null;
    }>(
      `
        SELECT person.id::text,
          COALESCE(
            NULLIF(person.display_name, ''),
            NULLIF(trim(concat_ws(' ', person.first_name, person.last_name)), ''),
            person.email,
            'Unnamed contact'
          ) AS display_name,
          person.first_name,
          person.last_name,
          person.email,
          person.phone
        FROM crm.people person
        WHERE person.is_active = true AND person.archived_at IS NULL
          AND ${personTaggedToClientOrgSql("$1::uuid")}
        ORDER BY display_name
      `,
      [booking.direct_client_id],
    ),
    getPool().query<{ id: string; name: string }>(
      `SELECT id::text, name FROM crm.organizations
       WHERE is_active AND archived_at IS NULL
         AND ($1::uuid[] IS NULL OR id = ANY($1::uuid[]))
       ORDER BY name`,
      [bookingOrgScopeParam(access)],
    ),
    getPool().query<{ id: string; name: string }>(
      `SELECT id::text, name FROM crm.users WHERE is_active ORDER BY name`,
    ),
    catalogOverviewPromise,
    catalogContextPromise,
    getPool().query<{
      google_calendar_id: string;
      google_event_id: string;
      html_link: string | null;
      sync_status: string;
      last_error: string | null;
      last_synced_at: string | null;
      google_email: string;
    }>(
      `
        SELECT google_calendar_id, google_event_id, html_link, sync_status::text,
               last_error, last_synced_at::text, google_email
        FROM crm.google_calendar_links
        WHERE booking_id = $1::uuid
      `,
      [bookingId],
    ),
    listUserEmailTemplates(access.user.id),
    listUserEmailSignatures(access.user.id),
  ]);
  const sourceEmails = booking.source_prospect_id
    ? await getPool().query<{ email: string }>(
        `
          SELECT method.normalized_value AS email
          FROM crm.contact_methods method
          WHERE method.prospect_id = $1::uuid AND method.type = 'email'
            AND method.normalized_value LIKE '%@%'
        `,
        [booking.source_prospect_id],
      )
    : { rows: [] };
  const expenses = canViewFinancials
    ? await getPool().query<{
        id: string;
        category: string;
        description: string | null;
        amount: string;
        spent_on: string | null;
        has_receipt: boolean;
        receipt_mime: string | null;
      }>(
        `SELECT id::text, category, description, amount::text, spent_on::text,
                receipt IS NOT NULL AS has_receipt, receipt_mime
         FROM crm.booking_expenses WHERE booking_id = $1::uuid
         ORDER BY spent_on DESC NULLS LAST, created_at DESC`,
        [bookingId],
      )
    : { rows: [] };
  const bookingEmails = uniqueNormalizedEmails(
    booking.primary_contact_email,
    ...crew.rows.map((member) => member.email),
    ...sourceEmails.rows.map((row) => row.email),
  );
  const listingQuery = firstParam(listingQ)?.trim() || "";
  let catalogSuggestions: ReturnType<typeof suggestCatalogMatches> = [];
  let catalogSearchResults: ReturnType<typeof suggestCatalogMatches> = [];
  if (catalogContext) {
    catalogSuggestions = suggestCatalogMatches(
      {
        name: booking.event_name,
        city: booking.city,
        state: booking.state,
      },
      catalogContext.listings,
      { takenIds: catalogContext.takenIds },
    );
    if (listingQuery) {
      const resolved = resolveCatalogListingQuery(
        listingQuery,
        catalogContext.listings,
        catalogContext.takenIds,
      );
      const rows =
        "match" in resolved && resolved.match
          ? [resolved.match]
          : "matches" in resolved
            ? resolved.matches
            : [];
      const eventKey = eventMatchKey(booking.event_name);
      catalogSearchResults = rows.map((listing) => ({
        ...listing,
        score: eventMatchKey(listing.name) === eventKey ? 100 : 50,
        reason:
          eventMatchKey(listing.name) === eventKey
            ? ("exact" as const)
            : ("similar" as const),
      }));
    }
  }
  const effectiveArrival =
    booking.arrival_override_at ?? booking.calculated_arrival_at;
  const effectiveDeparture =
    booking.departure_override_at ?? booking.calculated_departure_at;
  const calendarUrl =
    effectiveArrival && effectiveDeparture
      ? buildGoogleCalendarUrl({
          year: booking.occurrence_year,
          eventName: booking.event_name,
          startAt: effectiveArrival,
          endAt: effectiveDeparture,
          location:
            booking.timer_location === "remote"
              ? "Remote"
              : booking.location || "Location TBD",
          registrationUrl: booking.registration_url,
          hardwareEventName: booking.hardware_event_name,
          coursePoints: coursePoints.rows.map((point) => ({
            name: point.name,
            hardwarePointName: point.hardware_point_name,
          })),
          crew: crew.rows.map((member) => ({
            name: member.crew_name,
            email: member.email,
            phone: member.phone,
            role: member.role,
          })),
          races: races.rows.map((race) => ({
            name: race.name,
            distanceLabel: race.distance_label,
            startTime: race.start_time,
            ageGroups: race.age_groups,
            awards: race.awards,
            scoring: race.scoring,
            notes: parseRaceScoring(race.scoring).notes,
          })),
        })
      : null;
  const feed = buildActivityTaskFeed(activities.rows, tasks.rows);
  const activityById = new Map(activities.rows.map((activity) => [activity.id, activity]));
  const taskById = new Map(tasks.rows.map((task) => [task.id, task]));
  const feedActivityCount = feed.filter((item) => item.kind === "activity").length;

  const raceRows = races.rows.map((race) => ({
    ...race,
    clock: formatRaceClock(race.start_time),
    scoringSummary: summarizeRaceScoring(
      scoringFromLegacyText({
        scoring: race.scoring,
        ageGroups: race.age_groups,
        awards: race.awards,
      }),
    ),
  }));
  const firstStart = raceRows
    .map((race) => race.start_time)
    .filter((value): value is string => Boolean(value))
    .sort()[0] ?? null;
  const paidAmount = Number(booking.amount_paid ?? 0);
  const calendarRow = calendarLink.rows[0] ?? null;
  const readiness = bookingReadiness({
    raceDateLocal: booking.race_date_local,
    location: booking.location,
    timerLocation: booking.timer_location,
    races: raceRows.map((race) => ({
      startTime: race.start_time,
      scoringSummary: race.scoringSummary,
    })),
    crewCount: crew.rows.length,
    crewSkipped: Boolean(booking.crew_skipped_at),
    hardwareEventName: booking.hardware_event_name,
    coursePointCount: coursePoints.rows.length,
    prepItems: prepItems.rows,
    calendarStatus: calendarRow?.sync_status ?? null,
  });
  const readyCount = readiness.filter((item) => item.done).length;
  const isDone = (...keys: string[]) =>
    keys.every((key) => readiness.find((item) => item.key === key)?.done ?? true);
  const timerLocationLabel =
    booking.timer_location === "remote"
      ? "Remote"
      : booking.timer_location === "on_site"
        ? "On-site"
        : null;
  const notesFilled = Boolean(
    booking.scoring_expectations || booking.post_event_expectations || booking.operations_notes,
  );
  const place = [booking.city, booking.state].filter(Boolean).join(", ");
  const inputClass = "mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm";
  const labelClass = "block text-sm font-medium text-slate-700";

  return (
    <div className="mx-auto max-w-7xl space-y-5">
      <Link href="/bookings" className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 hover:text-slate-950">
        <ArrowLeft className="size-4" /> Bookings
      </Link>

      <header className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
        <div className="flex flex-wrap items-start justify-between gap-4 p-5 sm:p-6">
          <div className="flex min-w-0 items-center gap-4">
            <EventLogo url={booking.logo_url} name={booking.event_name} size="header" />
            <div className="min-w-0">
              <h1 className="text-[2rem] font-semibold leading-tight text-slate-900 sm:text-[2.5rem]">
                <Link href={`/events/${booking.event_id}`} className="hover:text-brand-700">
                  {booking.event_name}
                </Link>
              </h1>
              <p className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-slate-600">
                <span className="inline-flex items-center gap-1.5">
                  <CalendarDays className="size-4 text-slate-400" />
                  {booking.race_date ? formatLongDate(booking.race_date, booking.timezone) : "Date TBD"}
                  {firstStart ? ` · ${formatRaceClock(firstStart)}` : ""}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <MapPin className="size-4 text-slate-400" />
                  {booking.timer_location === "remote" ? "Remote timing" : place || "Location TBD"}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Building2 className="size-4 text-slate-400" />
                  {booking.direct_client}
                </span>
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <ResyncGmailButton emails={bookingEmails} bookingId={booking.id} />
            <RenewBookingDialog
              bookingId={booking.id}
              eventName={booking.event_name}
              raceDateLocal={booking.race_date_local}
              occurrenceYear={booking.occurrence_year}
              timezone={booking.timezone ?? "America/New_York"}
              registrationUrl={booking.registration_url}
              street={booking.street}
              street2={booking.street2}
              city={booking.city}
              state={booking.state}
              zipcode={booking.zipcode}
              catalogLinked={Boolean(booking.catalog_race_listing_id)}
            />
          </div>
        </div>
        <div id="stage" className="scroll-mt-24 border-t border-slate-100 bg-slate-50/70 px-5 py-4 sm:px-6">
          <BookingStagePath
            bookingId={booking.id}
            currentStageKey={booking.stage_key}
            stages={stages.rows}
            prepItems={prepItems.rows}
          />
        </div>
      </header>

      {booking.stage_key === "closed_lost" ? (
        <section className="rounded-2xl border border-amber-200 bg-amber-50 p-5">
          <h2 className="font-bold text-amber-950">Closed lost</h2>
          <dl className="mt-3 grid gap-3 text-sm sm:grid-cols-3">
            <div>
              <dt className="text-amber-800">Reason</dt>
              <dd className="font-medium text-amber-950">
                {booking.closed_lost_reason && isClosedLostReason(booking.closed_lost_reason)
                  ? closedLostReasonLabels[booking.closed_lost_reason]
                  : booking.closed_lost_reason ?? "Not recorded"}
              </dd>
            </div>
            <div>
              <dt className="text-amber-800">Circle back</dt>
              <dd className="font-medium text-amber-950">{formatCalendarDate(booking.circle_back_on) ?? "None"}</dd>
            </div>
            <div>
              <dt className="text-amber-800">Notes</dt>
              <dd className="whitespace-pre-wrap text-amber-950">{booking.closed_lost_note || "None"}</dd>
            </div>
          </dl>
        </section>
      ) : null}

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_340px] lg:grid-rows-[auto_1fr] lg:items-start">
        {/* Checklist: first on phones, top of the right column on desktop. */}
        <section
          aria-labelledby="readiness-title"
          className="rounded-2xl border border-slate-200 bg-white p-5 lg:col-start-2 lg:row-start-1"
        >
          <div className="flex items-baseline justify-between gap-3">
            <h2 id="readiness-title" className="text-base font-bold text-slate-950">Ready for race day</h2>
            <span className={`text-sm font-semibold ${readyCount === readiness.length ? "text-emerald-700" : "text-slate-500"}`}>
              {readyCount} of {readiness.length}
            </span>
          </div>
          <div className="mt-3 h-2 overflow-hidden rounded-full bg-slate-100">
            <div
              className={`h-full rounded-full ${readyCount === readiness.length ? "bg-emerald-500" : "bg-brand-600"}`}
              style={{ width: `${Math.round((readyCount / readiness.length) * 100)}%` }}
            />
          </div>
          <ul className="mt-4 grid gap-1 sm:grid-cols-2 lg:grid-cols-1">
            {readiness.map((item) => (
              <li key={item.key} className={item.done ? "hidden lg:block" : undefined}>
                <a
                  href={item.href}
                  className="flex items-start gap-2.5 rounded-lg px-2 py-1.5 text-sm hover:bg-slate-50"
                >
                  {item.done ? (
                    <CircleCheck aria-hidden className="mt-0.5 size-4 shrink-0 text-emerald-600" />
                  ) : (
                    <Circle aria-hidden className="mt-0.5 size-4 shrink-0 text-slate-300" />
                  )}
                  <span className="min-w-0">
                    <span className={item.done ? "text-slate-500" : "font-medium text-slate-900"}>
                      {item.label}
                    </span>
                    {!item.done && item.hint ? (
                      <span className="block text-xs text-amber-700">{item.hint}</span>
                    ) : null}
                  </span>
                </a>
              </li>
            ))}
          </ul>
        </section>

        <div className="min-w-0 space-y-4 lg:col-start-1 lg:row-span-2 lg:row-start-1">
          <SetupStep
            id="event"
            step={1}
            title="Event"
            done={isDone("event")}
            summary={[
              booking.race_date ? formatLongDate(booking.race_date, booking.timezone) : "No date",
              booking.race_date_local && !booking.race_date_local.endsWith("T00:00")
                ? formatRaceClock(booking.race_date_local)
                : "no start time",
              booking.location || "no address",
            ].join(" · ")}
          >
            <InlineEdit
              label="Edit event"
              version={JSON.stringify([
                booking.event_name, booking.race_date_local, booking.timezone,
                booking.registration_url_override, booking.street_override, booking.street2_override,
                booking.city_override, booking.state_override, booking.zipcode_override,
              ])}
              view={(
                <dl className="grid gap-4 text-sm sm:grid-cols-2">
                  <div><dt className="text-xs font-semibold text-slate-500">Date and start</dt><dd className="mt-0.5 font-medium text-slate-950">{formatDate(booking.race_date, true)}</dd></div>
                  <div><dt className="text-xs font-semibold text-slate-500">Registration</dt><dd className="mt-0.5">{booking.registration_url ? <ExternalHref className="font-medium text-brand-700 hover:underline" href={booking.registration_url}>Open registration page</ExternalHref> : <span className="text-slate-400">Not set</span>}</dd></div>
                  <div className="sm:col-span-2"><dt className="text-xs font-semibold text-slate-500">Address</dt><dd className="mt-0.5 font-medium text-slate-950">{booking.location || <span className="text-slate-400">Not set</span>}</dd></div>
                  {booking.timezone && booking.timezone !== "America/New_York" ? (
                    <div><dt className="text-xs font-semibold text-slate-500">Timezone</dt><dd className="mt-0.5 font-medium text-slate-950">{booking.timezone}</dd></div>
                  ) : null}
                </dl>
              )}
            >
              <form action={updateBookingEventAction} className="grid gap-3 sm:grid-cols-2">
                <input type="hidden" name="bookingId" value={booking.id} />
                <input type="hidden" name="occurrenceId" value={booking.occurrence_id} />
                <label className={`${labelClass} sm:col-span-2`}>Event name<input required name="eventName" defaultValue={booking.event_name} className={inputClass} /></label>
                <label className={labelClass}>Date and start time<input type="datetime-local" name="raceDate" defaultValue={booking.race_date_local ?? ""} className={inputClass} /></label>
                <label className={labelClass}>Timezone<input required name="timezone" defaultValue={booking.timezone ?? "America/New_York"} className={inputClass} /></label>
                <label className={`${labelClass} sm:col-span-2`}>Registration link<input type="url" name="registrationUrl" defaultValue={booking.registration_url_override ?? ""} placeholder={booking.registration_url ?? "https://"} className={inputClass} /></label>
                <label className={`${labelClass} sm:col-span-2`}>Street<input name="street" defaultValue={booking.street_override ?? ""} placeholder={booking.street ?? ""} className={inputClass} /></label>
                <label className={labelClass}>Street 2<input name="street2" defaultValue={booking.street2_override ?? ""} placeholder={booking.street2 ?? ""} className={inputClass} /></label>
                <label className={labelClass}>City<input name="city" defaultValue={booking.city_override ?? ""} placeholder={booking.city ?? ""} className={inputClass} /></label>
                <label className={labelClass}>State<input name="state" defaultValue={booking.state_override ?? ""} placeholder={booking.state ?? ""} className={inputClass} /></label>
                <label className={labelClass}>ZIP code<input name="zipcode" defaultValue={booking.zipcode_override ?? ""} placeholder={booking.zipcode ?? ""} className={inputClass} /></label>
                <p className="text-xs text-slate-500 sm:col-span-2">Grey text is what the online listing says. Type over it only to override.</p>
                <PendingSubmitButton className="rounded-lg bg-brand-700 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-800 sm:col-span-2 sm:justify-self-start">Save event</PendingSubmitButton>
              </form>
            </InlineEdit>

            <div id="catalog-match" className="mt-5 border-t border-slate-100 pt-4">
              {catalogOverview?.listing ? (
                <CollapsibleCard
                  nested
                  storageKey="booking:listing"
                  defaultOpen={false}
                  title="Online listing"
                  meta={catalogOverview.dateMismatch ? "· date differs from this booking" : "· linked"}
                >
                  <CatalogEventOverview
                    listing={{
                      catalog_slug: catalogOverview.listing.catalog_slug,
                      description_html: catalogOverview.listing.description_html,
                      quick_take: catalogOverview.listing.quick_take,
                      city: catalogOverview.listing.city,
                      state: catalogOverview.listing.state,
                      timezone: catalogOverview.listing.timezone ?? booking.timezone,
                      event_date: booking.race_date,
                      event_date_local: booking.race_date_local,
                    }}
                    tags={catalogOverview.tags}
                    offerings={catalogOverview.offerings}
                    dateMismatch={catalogOverview.dateMismatch}
                    variant="nested"
                    resync={{ bookingId: booking.id, occurrenceId: booking.occurrence_id }}
                    uncouple={{ bookingId: booking.id }}
                  />
                </CollapsibleCard>
              ) : booking.source_type === "runsignup" && booking.external_source_id ? (
                <div className="flex flex-wrap items-center gap-3 text-sm">
                  <span className="font-medium text-slate-700">Linked to RunSignup</span>
                  <form action={resyncBookingCatalogRacesAction}>
                    <input type="hidden" name="bookingId" value={booking.id} />
                    <input type="hidden" name="occurrenceId" value={booking.occurrence_id} />
                    <PendingSubmitButton pendingLabel="Refreshing…" className="font-semibold text-brand-700 hover:text-brand-900 disabled:opacity-60">
                      Refresh date, location and distances
                    </PendingSubmitButton>
                  </form>
                  <UncoupleCatalogButton bookingId={booking.id} />
                </div>
              ) : booking.catalog_match_dismissed_at ? (
                <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
                  <span className="text-slate-600">Not in the online catalog.</span>
                  <form action={restoreBookingCatalogMatchAction}>
                    <input type="hidden" name="bookingId" value={booking.id} />
                    <PendingSubmitButton pendingLabel="Opening…" className="font-semibold text-brand-700 hover:text-brand-900 disabled:opacity-60">
                      Match an online listing
                    </PendingSubmitButton>
                  </form>
                </div>
              ) : (
                <div>
                  <h3 className="text-sm font-bold text-slate-950">Match the online listing</h3>
                  <p className="mt-0.5 mb-3 text-sm text-slate-600">
                    Fills in the date, address and distances for you. Search by name or paste the registration link.
                  </p>
                  <CatalogMatchControls
                    bookingId={booking.id}
                    suggestions={catalogSuggestions}
                    searchResults={catalogSearchResults}
                    searchQuery={listingQuery}
                  />
                </div>
              )}
              {booking.source_prospect_id && access.canAccessProspecting ? (
                <Link href={`/prospecting/${booking.source_prospect_id}`} className="mt-3 inline-block text-sm font-semibold text-brand-700 hover:text-brand-900">
                  Original lead history
                </Link>
              ) : null}
            </div>
          </SetupStep>

          <SetupStep
            id="races"
            step={2}
            title="Races and awards"
            done={isDone("races", "awards")}
            summary={raceRows.length
              ? `${raceRows.length} ${raceRows.length === 1 ? "race" : "races"} · ${raceRows
                  .map((race) => race.distance_label || race.name)
                  .join(", ")}${isDone("awards") ? " · awards set" : " · awards missing"}`
              : "No races yet"}
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm text-slate-600">
                One row per distance. Open a race to set its start time and awards.
              </p>
              <AgeGroupFileTools
                bookingId={booking.id}
                occurrenceId={booking.occurrence_id}
                eventName={booking.event_name}
                races={races.rows.map((race) => ({
                  id: race.id,
                  name: race.name,
                  scoring: race.scoring,
                  ageGroups: race.age_groups,
                  awards: race.awards,
                }))}
              />
            </div>
            <datalist id="race-distance-options">
              {["1 Mile", "5K", "8K", "10K", "15K", "10 Mile", "Half Marathon", "Marathon", "Kids Run"].map((value) => (
                <option key={value} value={value} />
              ))}
            </datalist>
            <ul className="mt-4 divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200">
              {raceRows.map((race) => (
                <li key={race.id}>
                  <details id={`occurrence-race-${race.id}`} className="group/race">
                    <summary className="flex cursor-pointer list-none items-center gap-3 px-4 py-3 hover:bg-slate-50 [&::-webkit-details-marker]:hidden">
                      <span className="w-16 shrink-0 text-sm font-bold tabular-nums text-slate-950">
                        {race.clock ?? <span className="text-amber-700">TBD</span>}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex flex-wrap items-baseline gap-x-2 font-semibold text-slate-950">
                          {race.name}
                          {race.distance_label && race.distance_label !== race.name ? (
                            <span className="rounded bg-slate-100 px-1.5 py-0.5 text-xs font-semibold text-slate-700">
                              {race.distance_label}
                            </span>
                          ) : null}
                        </span>
                        <span className="mt-0.5 block truncate text-sm text-slate-500">
                          {race.scoringSummary || <span className="text-amber-700">No awards set</span>}
                          {" · "}
                          {race.duration_override_minutes ?? race.estimated_duration_minutes ?? "?"} min
                        </span>
                      </span>
                      <span className="shrink-0 text-sm font-semibold text-brand-700 group-open/race:hidden">Edit</span>
                      <span className="hidden shrink-0 text-sm font-semibold text-slate-500 group-open/race:inline">Close</span>
                    </summary>
                    <div className="border-t border-slate-100 bg-slate-50/50 px-4 py-4">
                      <form action={saveOccurrenceRaceAction} className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                        <input type="hidden" name="bookingId" value={booking.id} />
                        <input type="hidden" name="occurrenceId" value={booking.occurrence_id} />
                        <input type="hidden" name="raceId" value={race.id} />
                        <label className={`${labelClass} sm:col-span-2`}>Race name<input required name="name" defaultValue={race.name} className={inputClass} /></label>
                        <label className={labelClass}>Distance<input name="distanceLabel" list="race-distance-options" defaultValue={race.distance_label ?? ""} className={inputClass} /></label>
                        <div>
                          <span className={`${labelClass} flex items-center justify-between gap-2`}>
                            Start
                            <CopyEventStartTimeButton eventStartLocal={booking.race_date_local} />
                          </span>
                          <input required type="datetime-local" name="startTime" defaultValue={race.start_time?.slice(0, 16) ?? ""} className={inputClass} />
                        </div>
                        <details className="sm:col-span-2 xl:col-span-4">
                          <summary className="cursor-pointer text-sm font-semibold text-slate-600">
                            Distance and duration details
                          </summary>
                          <div className="mt-3 grid gap-3 sm:grid-cols-3">
                            <label className={labelClass}>Miles<input type="number" min="0" step="0.001" name="distanceMiles" defaultValue={race.distance_miles ?? ""} className={inputClass} /></label>
                            <label className={labelClass}>Meters<input type="number" min="1" name="distanceMeters" defaultValue={race.distance_meters ?? ""} className={inputClass} /></label>
                            <label className={labelClass}>Duration (min)<input type="number" min="1" name="durationOverrideMinutes" defaultValue={race.duration_override_minutes ?? ""} placeholder={race.estimated_duration_minutes ? `${race.estimated_duration_minutes} estimated` : ""} className={inputClass} /></label>
                          </div>
                        </details>
                        <div className="sm:col-span-2 xl:col-span-4">
                          <RaceScoringEditor
                            key={`${race.id}:${JSON.stringify(race.scoring ?? null)}`}
                            scoring={race.scoring}
                            legacyAgeGroups={race.age_groups}
                            legacyAwards={race.awards}
                            flat
                          />
                        </div>
                        <PendingSubmitButton className="rounded-lg bg-brand-700 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-800 sm:justify-self-start">Save race</PendingSubmitButton>
                      </form>
                      <form action={deleteOccurrenceRaceAction} className="mt-3 text-right">
                        <input type="hidden" name="bookingId" value={booking.id} />
                        <input type="hidden" name="occurrenceId" value={booking.occurrence_id} />
                        <input type="hidden" name="raceId" value={race.id} />
                        <button className="text-sm font-semibold text-red-700 hover:text-red-900">Remove race</button>
                      </form>
                    </div>
                  </details>
                </li>
              ))}
              {!raceRows.length ? (
                <li className="px-4 py-4 text-sm text-slate-500">
                  No races yet. Match the online listing in step 1 to pull them in, or add one below.
                </li>
              ) : null}
              <li>
                <details className="bg-white">
                  <summary className="flex cursor-pointer list-none items-center gap-2 px-4 py-3 text-sm font-semibold text-brand-800 hover:bg-brand-50 [&::-webkit-details-marker]:hidden">
                    <Plus aria-hidden className="size-4" /> Add a race
                  </summary>
                  <form action={saveOccurrenceRaceAction} className="grid gap-3 border-t border-slate-100 bg-slate-50/50 px-4 py-4 sm:grid-cols-2 xl:grid-cols-4">
                    <input type="hidden" name="bookingId" value={booking.id} />
                    <input type="hidden" name="occurrenceId" value={booking.occurrence_id} />
                    <label className={`${labelClass} sm:col-span-2`}>Race name<input required name="name" placeholder="Turkey Trot 5K" className={inputClass} /></label>
                    <label className={labelClass}>Distance<input name="distanceLabel" list="race-distance-options" placeholder="5K" className={inputClass} /></label>
                    <label className={labelClass}>Start<input required type="datetime-local" name="startTime" defaultValue={booking.race_date_local && !booking.race_date_local.endsWith("T00:00") ? booking.race_date_local : ""} className={inputClass} /></label>
                    <div className="sm:col-span-2 xl:col-span-4">
                      <RaceScoringEditor flat />
                    </div>
                    <PendingSubmitButton className="rounded-lg bg-brand-700 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-800 sm:justify-self-start">Add race</PendingSubmitButton>
                  </form>
                </details>
              </li>
            </ul>
          </SetupStep>

          <SetupStep
            id="schedule"
            step={3}
            title="Schedule"
            done={isDone("timer_location")}
            summary={[
              effectiveArrival ? `Arrive ${formatClockOnly(effectiveArrival, booking.timezone)}` : "Arrival TBD",
              effectiveDeparture ? `done ${formatClockOnly(effectiveDeparture, booking.timezone)}` : null,
              timerLocationLabel ?? "on-site or remote not set",
            ].filter(Boolean).join(" · ")}
          >
            <form action={updateOccurrenceOperationsAction} className="space-y-4">
              <input type="hidden" name="bookingId" value={booking.id} />
              <input type="hidden" name="occurrenceId" value={booking.occurrence_id} />
              <ScheduleOverrideEditor
                arrivalDisplay={formatDate(effectiveArrival, true)}
                departureDisplay={formatDate(effectiveDeparture, true)}
                arrivalOverridden={Boolean(booking.arrival_override_at)}
                departureOverridden={Boolean(booking.departure_override_at)}
                arrivalOverrideLocal={booking.arrival_override_local}
                departureOverrideLocal={booking.departure_override_local}
                extra={(
                  <label className="text-sm">
                    <span className="text-xs uppercase text-slate-500">Timing from</span>
                    <select
                      name="timerLocation"
                      defaultValue={booking.timer_location ?? ""}
                      className={inputClass}
                    >
                      <option value="">Choose…</option>
                      <option value="on_site">On-site</option>
                      <option value="remote">Remote</option>
                    </select>
                  </label>
                )}
              />
              <PendingSubmitButton className="rounded-lg bg-brand-700 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-800">
                Save schedule
              </PendingSubmitButton>
            </form>
          </SetupStep>

          <SetupStep
            id="crew"
            step={4}
            title="Crew"
            done={isDone("crew")}
            summary={crew.rows.length
              ? crew.rows.map((member) => member.crew_name).join(", ")
              : booking.crew_skipped_at ? "Not needed for this race" : "Nobody assigned"}
          >
            <CrewAssignmentPanel
              bookingId={booking.id}
              occurrenceId={booking.occurrence_id}
              clientOrganizationId={booking.direct_client_id}
              clientOrganizationName={booking.direct_client}
              assigned={crew.rows.map((member) => ({
                id: member.id,
                personId: member.person_id,
                name: member.crew_name,
                email: member.email,
                phone: member.phone,
                role: member.role,
                freeformName: member.freeform_name,
                notes: member.notes,
              }))}
              emailTemplates={asTemplateSummaries(emailTemplates)}
              emailSignatures={asSignatureSummaries(emailSignatures)}
              crewSkipped={Boolean(booking.crew_skipped_at)}
              people={crewPeople.rows.map((person) => ({
                id: person.id,
                displayName: person.display_name,
                firstName: person.first_name,
                lastName: person.last_name,
                email: person.email,
                phone: person.phone,
              }))}
            />
          </SetupStep>

          <SetupStep
            id="timing"
            step={5}
            title="Timing setup"
            done={isDone("hardware", "course_points")}
            summary={[
              booking.hardware_event_name ?? "no hardware name",
              coursePoints.rows.length
                ? coursePoints.rows.map((point) => point.hardware_point_name || point.name).join(", ")
                : "no course points",
            ].join(" · ")}
          >
            <div className="space-y-5">
              <form action={updateOccurrenceOperationsAction} className="flex flex-wrap items-end gap-3">
                <input type="hidden" name="bookingId" value={booking.id} />
                <input type="hidden" name="occurrenceId" value={booking.occurrence_id} />
                <label className={`${labelClass} min-w-[12rem] flex-1`}>
                  Hardware event name
                  <input name="hardwareEventName" defaultValue={booking.hardware_event_name ?? ""} placeholder="e.g. WTT3K" className={inputClass} />
                </label>
                <PendingSubmitButton className="rounded-lg bg-brand-700 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-800">
                  Save
                </PendingSubmitButton>
              </form>

              <div>
                <h3 className="text-sm font-bold text-slate-950">Course points</h3>
                <ul className="mt-2 divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200">
                  {coursePoints.rows.map((point) => (
                    <li key={point.id}>
                      <details className="group/point">
                        <summary className="flex cursor-pointer list-none items-center gap-3 px-4 py-2.5 text-sm hover:bg-slate-50 [&::-webkit-details-marker]:hidden">
                          <span className="min-w-0 flex-1">
                            <span className="font-semibold text-slate-950">{point.name}</span>
                            {point.hardware_point_name ? <span className="text-slate-500"> · {point.hardware_point_name}</span> : null}
                            {point.notes ? <span className="block truncate text-slate-500">{point.notes}</span> : null}
                          </span>
                          <span className="text-sm font-semibold text-brand-700 group-open/point:hidden">Edit</span>
                        </summary>
                        <div className="border-t border-slate-100 bg-slate-50/50 px-4 py-3">
                          <form action={saveCoursePointAction} className="grid gap-3 sm:grid-cols-3">
                            <input type="hidden" name="bookingId" value={booking.id} />
                            <input type="hidden" name="occurrenceId" value={booking.occurrence_id} />
                            <input type="hidden" name="pointId" value={point.id} />
                            <label className={labelClass}>Point name<input required name="name" defaultValue={point.name} className={inputClass} /></label>
                            <label className={labelClass}>Hardware name<input name="hardwarePointName" defaultValue={point.hardware_point_name ?? ""} className={inputClass} /></label>
                            <label className={labelClass}>Notes<input name="notes" defaultValue={point.notes ?? ""} className={inputClass} /></label>
                            <PendingSubmitButton className="rounded-lg bg-brand-700 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-800 sm:justify-self-start">Save point</PendingSubmitButton>
                          </form>
                          <form action={deleteCoursePointAction} className="mt-2 text-right">
                            <input type="hidden" name="bookingId" value={booking.id} />
                            <input type="hidden" name="occurrenceId" value={booking.occurrence_id} />
                            <input type="hidden" name="pointId" value={point.id} />
                            <button className="text-sm font-semibold text-red-700 hover:text-red-900">Remove point</button>
                          </form>
                        </div>
                      </details>
                    </li>
                  ))}
                  <li>
                    <details>
                      <summary className="flex cursor-pointer list-none items-center gap-2 px-4 py-2.5 text-sm font-semibold text-brand-800 hover:bg-brand-50 [&::-webkit-details-marker]:hidden">
                        <Plus aria-hidden className="size-4" /> Add a course point
                      </summary>
                      <form action={addCoursePointAction} className="grid gap-3 border-t border-slate-100 bg-slate-50/50 px-4 py-3 sm:grid-cols-3">
                        <input type="hidden" name="bookingId" value={booking.id} />
                        <input type="hidden" name="occurrenceId" value={booking.occurrence_id} />
                        <label className={labelClass}>Point name<input required name="name" placeholder="Finish" className={inputClass} /></label>
                        <label className={labelClass}>Hardware name<input name="hardwarePointName" placeholder="POPPY" className={inputClass} /></label>
                        <label className={labelClass}>Notes<input name="notes" className={inputClass} /></label>
                        <PendingSubmitButton className="rounded-lg bg-brand-700 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-800 sm:justify-self-start">Add point</PendingSubmitButton>
                      </form>
                    </details>
                  </li>
                </ul>
              </div>
            </div>
          </SetupStep>

          <SetupStep
            id="notes"
            step={6}
            title="Expectations and notes"
            done={notesFilled}
            defaultOpen={false}
            summary={notesFilled
              ? [booking.scoring_expectations, booking.post_event_expectations, booking.operations_notes]
                  .filter(Boolean)
                  .join(" · ")
              : "Optional · scoring support, post-event and ops notes"}
          >
            <form action={updateOccurrenceOperationsAction} className="grid gap-4 sm:grid-cols-2">
              <input type="hidden" name="bookingId" value={booking.id} />
              <input type="hidden" name="occurrenceId" value={booking.occurrence_id} />
              <label className={labelClass}>Scoring and support<textarea name="scoringExpectations" defaultValue={booking.scoring_expectations ?? ""} rows={3} placeholder="What the client expects from scoring on the day" className={inputClass} /></label>
              <label className={labelClass}>After the race<textarea name="postEventExpectations" defaultValue={booking.post_event_expectations ?? ""} rows={3} placeholder="Results posting, awards list, recap…" className={inputClass} /></label>
              <label className={`${labelClass} sm:col-span-2`}>Operations notes<textarea name="operationsNotes" defaultValue={booking.operations_notes ?? ""} rows={3} placeholder="Parking, power, start line setup…" className={inputClass} /></label>
              <PendingSubmitButton className="rounded-lg bg-brand-700 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-800 sm:justify-self-start">
                Save notes
              </PendingSubmitButton>
            </form>
          </SetupStep>

          <div id="activity" className="scroll-mt-24 space-y-4 pt-2">
            <ActivityComposer
              recordKind="booking"
              recordId={booking.id}
              recordTitle={booking.event_name}
              contacts={bookingEmails.map((email) => ({
                email,
                label: email === booking.primary_contact_email ? "Primary contact" : "Crew / related",
                defaultSelected: true,
              }))}
              people={[...people.rows, ...crewPeople.rows]
                .filter((person, index, rows) => rows.findIndex((item) => item.id === person.id) === index)
                .map((person) => ({
                  id: person.id,
                  name: person.display_name,
                  email: person.email,
                }))}
            />

            <ActivityAndTasksFeed
              taskCount={tasks.rows.length}
              activityCount={feedActivityCount}
              collapsible
            >
              {feed.map((item) => {
                if (item.kind === "task") {
                  const task = taskById.get(item.id);
                  if (!task) return null;
                  return (
                    <article
                      key={`task-${task.id}`}
                      data-feed-kind="task"
                      className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm"
                    >
                      <p className="flex flex-wrap items-center gap-2 font-semibold">
                        <CalendarClock aria-hidden className="size-4 text-brand-700" />
                        Task · {formatTaskHeadline(task.title, task.notes)}
                        <TaskCalendarSyncControl
                          taskId={task.id}
                          syncStatus={task.calendar_sync_status}
                        />
                      </p>
                      <p className="mt-1 text-slate-500">
                        {formatDate(task.due_at, true)} · {task.status}
                      </p>
                      {task.notes && formatTaskHeadline(task.title, task.notes) === task.title ? (
                        <p className="mt-1 whitespace-pre-wrap text-slate-700">{task.notes}</p>
                      ) : null}
                    </article>
                  );
                }
                const activity = activityById.get(item.id);
                if (!activity) return null;
                return (
                  <div key={`activity-${activity.id}`} data-feed-kind="activity">
                    <ActivityTimelineItem
                      activity={activity}
                      actions={
                        isMeetingActivity(activity) &&
                        !parseMeetingMetadata(activity.metadata)?.wrapUp ? (
                          <MeetingWrapUpButton
                            activityId={activity.id}
                            recordKind="booking"
                          />
                        ) : null
                      }
                    />
                  </div>
                );
              })}
            </ActivityAndTasksFeed>
          </div>
        </div>

        <aside className="min-w-0 space-y-5 lg:col-start-2 lg:row-start-2">
          <section id="client" className="scroll-mt-24 rounded-2xl border border-slate-200 bg-white p-5">
            <InlineEdit
              version={JSON.stringify([
                booking.direct_client_id, booking.event_owner_id,
                booking.primary_contact_person_id, booking.assigned_user_id,
              ])}
              heading={<h2 className="flex items-center gap-2 text-base font-bold text-slate-950"><Building2 className="size-4 text-brand-700" /> Client</h2>}
              view={(
                <dl className="space-y-3 text-sm">
                  <div><dt className="text-xs font-semibold text-slate-500">Client</dt><dd className="font-medium"><Link href={`/organizations/${booking.direct_client_id}`} className="hover:text-brand-700">{booking.direct_client}</Link>{booking.event_owner && booking.event_owner_id !== booking.direct_client_id ? <span className="block text-slate-500">for {booking.event_owner}</span> : null}</dd></div>
                  <div><dt className="text-xs font-semibold text-slate-500">Contact</dt><dd className="font-medium">{booking.primary_contact ?? <span className="text-slate-400">Not set</span>}{booking.primary_contact_email ? <span className="block font-normal"><MailtoLink email={booking.primary_contact_email} className="text-brand-700 hover:underline" /></span> : null}</dd></div>
                  <div><dt className="text-xs font-semibold text-slate-500">Assigned to</dt><dd className="font-medium">{booking.assignee ?? <span className="text-slate-400">Unassigned</span>}</dd></div>
                </dl>
              )}
            >
              <form action={updateBookingRelationshipsAction} className="space-y-3">
                <input type="hidden" name="bookingId" value={booking.id} />
                <input type="hidden" name="occurrenceId" value={booking.occurrence_id} />
                <label className={labelClass}>Client (who pays)<select required name="directClientId" defaultValue={booking.direct_client_id} className={inputClass}>{organizations.rows.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
                <label className={labelClass}>Event owner<select name="eventOwnerId" defaultValue={booking.event_owner_id ?? ""} className={inputClass}><option value="">Same as client</option>{organizations.rows.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
                <label className={labelClass}>Contact<select name="primaryContactPersonId" defaultValue={booking.primary_contact_person_id ?? ""} className={inputClass}><option value="">None</option>{people.rows.map((item) => <option key={item.id} value={item.id}>{item.display_name}</option>)}</select></label>
                <label className={labelClass}>Assigned to<select name="assignedUserId" defaultValue={booking.assigned_user_id ?? ""} className={inputClass}><option value="">Unassigned</option>{users.rows.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
                <PendingSubmitButton className="rounded-lg bg-brand-700 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-800">Save client</PendingSubmitButton>
              </form>
            </InlineEdit>
          </section>

          {canViewFinancials ? (
            <section className="rounded-2xl border border-slate-200 bg-white p-5">
              <InlineEdit
                version={JSON.stringify([
                  booking.expected_revenue, booking.amount_paid, booking.payment_due_local,
                  booking.payment_local, booking.completed_local, booking.notes,
                  booking.race_number, booking.invoice_number, booking.invoice_needs_review,
                ])}
                heading={<h2 className="flex items-center gap-2 text-base font-bold text-slate-950"><Banknote className="size-4 text-brand-700" /> Money</h2>}
                view={(
                  <div className="space-y-3 text-sm">
                    <div className="flex items-end justify-between gap-3">
                      <div>
                        <p className="text-2xl font-bold tabular-nums text-slate-950">
                          {formatMoney(paidAmount > 0 ? booking.amount_paid : booking.expected_revenue)}
                        </p>
                        <p className="text-xs text-slate-500">
                          {paidAmount > 0
                            ? `paid${booking.expected_revenue && Number(booking.expected_revenue) !== paidAmount ? ` · ${formatMoney(booking.expected_revenue)} expected` : ""}`
                            : "expected"}
                        </p>
                      </div>
                      <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
                        booking.payment_at
                          ? "bg-emerald-100 text-emerald-800"
                          : "bg-amber-100 text-amber-800"
                      }`}>
                        {booking.payment_at ? `Paid ${formatShortDate(booking.payment_at)}` : booking.payment_due_at ? `Due ${formatShortDate(booking.payment_due_at)}` : "Unpaid"}
                      </span>
                    </div>
                    {booking.race_number || booking.invoice_number ? (
                      <p className="text-slate-600">
                        {booking.race_number ? `Race #${booking.race_number}` : null}
                        {booking.race_number && booking.invoice_number ? " · " : null}
                        {booking.invoice_number ? `Invoice ${booking.invoice_number}` : null}
                      </p>
                    ) : null}
                    {booking.invoice_needs_review ? (
                      <p className="rounded-lg bg-amber-50 px-3 py-2 text-amber-800">
                        Race number changed: invoice {booking.invoice_number} no longer matches {booking.live_invoice_number}. Check before updating the invoice.
                      </p>
                    ) : null}
                    {booking.completed_at ? (
                      <p className="text-slate-500">Completed {formatShortDate(booking.completed_at)}</p>
                    ) : null}
                    {booking.notes ? (
                      <p className="whitespace-pre-wrap rounded-lg bg-slate-50 px-3 py-2 text-slate-700">{booking.notes}</p>
                    ) : null}
                  </div>
                )}
              >
                <form action={updateBookingFinancialsAction} className="grid grid-cols-2 gap-3">
                  <input type="hidden" name="bookingId" value={booking.id} />
                  <label className={labelClass}>Expected $<input name="expectedRevenue" defaultValue={booking.expected_revenue ?? ""} inputMode="decimal" className={inputClass} /></label>
                  <label className={labelClass}>Paid $<input name="amountPaid" defaultValue={booking.amount_paid ?? ""} inputMode="decimal" className={inputClass} /></label>
                  <label className={`${labelClass} col-span-2`}>Payment due<input type="datetime-local" name="paymentDueAt" defaultValue={booking.payment_due_local ?? ""} className={inputClass} /></label>
                  <label className={`${labelClass} col-span-2`}>Paid on<input type="datetime-local" name="paymentAt" defaultValue={booking.payment_local ?? ""} className={inputClass} /></label>
                  <label className={`${labelClass} col-span-2`}>Completed<input type="datetime-local" name="completedAt" defaultValue={booking.completed_local ?? ""} className={inputClass} /></label>
                  <label className={`${labelClass} col-span-2`}>Notes<textarea name="notes" defaultValue={booking.notes ?? ""} rows={3} className={inputClass} /></label>
                  <PendingSubmitButton className="col-span-2 rounded-lg bg-brand-700 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-800 justify-self-start">Save money</PendingSubmitButton>
                </form>
              </InlineEdit>
              <div className="mt-4">
                <BookingExpenses
                  bookingId={booking.id}
                  today={easternToday()}
                  revenue={Number((paidAmount > 0 ? booking.amount_paid : booking.expected_revenue) ?? 0)}
                  expenses={expenses.rows.map((expense) => ({
                    id: expense.id,
                    category: expense.category,
                    description: expense.description,
                    amount: expense.amount,
                    spentOn: expense.spent_on,
                    hasReceipt: expense.has_receipt,
                    receiptMime: expense.receipt_mime,
                  }))}
                />
              </div>
            </section>
          ) : null}

          <section id="calendar" className="scroll-mt-24 rounded-2xl border border-slate-200 bg-white p-5">
            <h2 className="mb-3 flex items-center gap-2 text-base font-bold text-slate-950">
              <CalendarDays className="size-4 text-brand-700" /> Calendar invite
            </h2>
            <BookingCalendarCard
              bookingId={booking.id}
              link={calendarRow}
              canCreate={Boolean(calendarUrl)}
              templateUrl={calendarUrl}
              dateMismatch={catalogOverview?.dateMismatch}
              tone="light"
            />
          </section>

          <details className="rounded-2xl border border-slate-200 bg-white px-5 py-3 text-sm">
            <summary className="cursor-pointer font-semibold text-slate-600">
              {booking.archived_at ? "Archived · restore or delete" : "Archive this booking"}
            </summary>
            {booking.archived_at ? (
              <div className="mt-3 space-y-4">
                <form action={setBookingArchivedAction}>
                  <input type="hidden" name="bookingId" value={booking.id} />
                  <input type="hidden" name="operation" value="restore" />
                  <button className="rounded-lg border border-slate-300 bg-white px-4 py-2 font-semibold">Restore booking</button>
                </form>
                <form action={permanentlyDeleteBookingAction} className="space-y-2">
                  <label className="block text-sm text-red-900">Type DELETE to permanently remove eligible CRM-owned data.
                    <input required name="confirmation" className="mt-1 block w-full rounded-lg border border-red-300 px-3 py-2" />
                  </label>
                  <input type="hidden" name="bookingId" value={booking.id} />
                  <button className="rounded-lg bg-red-700 px-4 py-2 font-semibold text-white">Permanently delete</button>
                </form>
              </div>
            ) : (
              <form action={setBookingArchivedAction} className="mt-3">
                <input type="hidden" name="bookingId" value={booking.id} />
                <input type="hidden" name="operation" value="archive" />
                <p className="mb-2 text-slate-500">Hides it from lists. You can restore it later.</p>
                <button className="rounded-lg bg-red-700 px-4 py-2 font-semibold text-white">Archive booking</button>
              </form>
            )}
          </details>
        </aside>
      </div>
    </div>
  );
}

function formatMoney(value: string | null) {
  if (value == null || value === "") return "—";
  const amount = Number(value);
  if (!Number.isFinite(amount)) return value;
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: amount % 1 ? 2 : 0,
  }).format(amount);
}

/** "2026-11-26 07:30:00" or "2026-11-26T07:30" (wall-clock time) → "7:30 AM". */
function formatRaceClock(value: string | null) {
  const match = value?.match(/[T ](\d{2}):(\d{2})/);
  if (!match) return null;
  const hours = Number(match[1]);
  const suffix = hours >= 12 ? "PM" : "AM";
  return `${hours % 12 || 12}:${match[2]} ${suffix}`;
}

function formatClockOnly(value: string, timeZone: string | null) {
  return new Intl.DateTimeFormat("en-US", {
    timeStyle: "short",
    timeZone: timeZone || "America/New_York",
  }).format(new Date(value));
}

function formatLongDate(value: string, timeZone: string | null) {
  return new Intl.DateTimeFormat("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: timeZone || "America/New_York",
  }).format(new Date(value));
}

function formatShortDate(value: string) {
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "America/New_York",
  }).format(new Date(value));
}
