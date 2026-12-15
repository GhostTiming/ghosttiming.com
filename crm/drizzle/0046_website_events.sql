-- Anonymous visit stats from ghosttiming.com (/api/ops/pulse), read by the CRM's
-- Website pages. One row per page view, page time, click or problem. No network
-- address is stored; place is Vercel's approximate city, region and country.
CREATE TABLE IF NOT EXISTS "crm"."website_events" (
  "id" bigserial PRIMARY KEY NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "session_id" text NOT NULL,
  "site_host" text,
  "event_type" text NOT NULL,
  "event_name" text NOT NULL,
  "path" text NOT NULL,
  "ref_path" text,
  "zone" text,
  "label" text,
  "country" text,
  "region" text,
  "city" text,
  "metadata" jsonb
);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "website_events_created_idx" ON "crm"."website_events" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "website_events_session_idx" ON "crm"."website_events" USING btree ("session_id", "created_at");--> statement-breakpoint
ALTER TABLE "crm"."website_inquiries" ADD COLUMN IF NOT EXISTS "session_id" text;
