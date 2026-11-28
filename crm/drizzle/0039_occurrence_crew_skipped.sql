-- Lets a booking say "no crew needed" so the race-day checklist can count crew as ready.
-- Additive and nullable; not watched by the Google Calendar needs-sync trigger.
ALTER TABLE "crm"."event_occurrences" ADD COLUMN IF NOT EXISTS "crew_skipped_at" timestamp with time zone;
