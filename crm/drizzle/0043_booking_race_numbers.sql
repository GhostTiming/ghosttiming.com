-- Race numbers and locked invoice numbers for bookings.
-- Invoice number format: 2-digit year + 3-digit race number (26108).
-- The race number is live (view below); the invoice number is stored on the
-- booking when the invoice is created and never changes on its own.
-- Written to be safe to re-run: these objects were first created on the CRM
-- branch on 2026-12-05 before this file existed.
ALTER TABLE "crm"."bookings" ADD COLUMN IF NOT EXISTS "invoice_number" text;
--> statement-breakpoint
ALTER TABLE "crm"."bookings" ADD COLUMN IF NOT EXISTS "zoho_invoice_id" text;
--> statement-breakpoint
ALTER TABLE "crm"."bookings" ADD COLUMN IF NOT EXISTS "invoiced_at" timestamp with time zone;
--> statement-breakpoint
COMMENT ON COLUMN "crm"."bookings"."invoice_number" IS 'Locked invoice number (YY + 3-digit race number, e.g. 26108). Set when the invoice is created; never changed automatically. Compare with crm.booking_race_numbers.live_invoice_number.';
--> statement-breakpoint
CREATE OR REPLACE VIEW crm.booking_race_numbers AS
WITH b AS (
  SELECT
    b.id AS booking_id,
    eo.race_date,
    (eo.race_date AT TIME ZONE 'America/New_York')::date AS race_day,
    extract(year FROM eo.race_date AT TIME ZONE 'America/New_York')::int AS race_year,
    (SELECT min(r.start_time) FROM crm.occurrence_races r WHERE r.occurrence_id = eo.id) AS first_start,
    b.created_at,
    b.invoice_number,
    b.zoho_invoice_id,
    b.invoiced_at,
    ps.key AS stage_key
  FROM crm.bookings b
  JOIN crm.event_occurrences eo ON eo.id = b.occurrence_id
  JOIN crm.pipeline_stages ps ON ps.id = b.stage_id
  WHERE b.archived_at IS NULL
    AND eo.race_date IS NOT NULL
    AND ps.key IN ('confirmed', 'pre_event_prep', 'ready', 'completed', 'paid')
), n AS (
  SELECT *,
    row_number() OVER (
      PARTITION BY race_year
      ORDER BY race_day, first_start NULLS LAST, created_at, booking_id
    ) AS race_number
  FROM b
)
SELECT
  booking_id,
  race_year,
  race_day,
  race_number,
  (lpad((race_year % 100)::text, 2, '0') || lpad(race_number::text, 3, '0')) AS live_invoice_number,
  invoice_number,
  zoho_invoice_id,
  invoiced_at,
  (
    invoice_number IS NOT NULL
    AND invoiced_at >= '2026-12-05'
    AND invoice_number IS DISTINCT FROM
      lpad((race_year % 100)::text, 2, '0') || lpad(race_number::text, 3, '0')
  ) AS needs_review
FROM n;
--> statement-breakpoint
COMMENT ON VIEW crm.booking_race_numbers IS 'Live race number per booking (per calendar year, by race date then first start time; counts confirmed, pre-event prep, ready, completed and paid bookings). needs_review = a locked invoice number (invoiced on/after 2026-12-05) no longer matches the live number. Invoices before 2026-12-05 keep their legacy numbers.';
