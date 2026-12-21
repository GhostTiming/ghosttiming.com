-- Results updates, redone: races come straight from CRM bookings (no separate
-- race list), and decisions arrive from the CRM review page through update_actions.
-- The first version's tables never held a row; this refuses to run if they do.
DO $$
BEGIN
  IF to_regclass('public.update_requests') IS NOT NULL AND EXISTS (SELECT 1 FROM public.update_requests) THEN
    RAISE EXCEPTION 'update_requests is not empty; migrate it by hand';
  END IF;
END $$;

-- update_races only exists in the first version, so this is safe to run twice.
DO $$
BEGIN
  IF to_regclass('public.update_races') IS NOT NULL THEN
    DROP TABLE IF EXISTS "update_requests";
    DROP TABLE "update_races";
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS "update_race_settings" (
	"occurrence_id" uuid PRIMARY KEY NOT NULL,
	"paused" boolean DEFAULT false NOT NULL,
	"updated_by" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "update_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"occurrence_id" uuid NOT NULL,
	"race_name" text NOT NULL,
	"provider" text DEFAULT 'runsignup' NOT NULL,
	"provider_race_id" text NOT NULL,
	"source" text NOT NULL,
	"submitted_by" text,
	"lookup_key" jsonb NOT NULL,
	"registration_id" text,
	"provider_event_id" text,
	"requested" jsonb NOT NULL,
	"final_changes" jsonb,
	"before" jsonb,
	"impact" jsonb,
	"note" text,
	"status" text NOT NULL,
	"decided_by" text,
	"reviewer_note" text,
	"apply_result" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"confirmed_at" timestamp with time zone,
	"decided_at" timestamp with time zone,
	"apply_started_at" timestamp with time zone,
	"applied_at" timestamp with time zone,
	"verify_status" text,
	"verify_checked_at" timestamp with time zone,
	"verify_next_at" timestamp with time zone,
	"verified_at" timestamp with time zone
);
CREATE INDEX IF NOT EXISTS "update_requests_status_idx" ON "update_requests" USING btree ("status","created_at" DESC);
CREATE INDEX IF NOT EXISTS "update_requests_occurrence_idx" ON "update_requests" USING btree ("occurrence_id","created_at" DESC);
CREATE INDEX IF NOT EXISTS "update_requests_verify_idx" ON "update_requests" USING btree ("verify_status","verify_next_at");
CREATE INDEX IF NOT EXISTS "update_requests_registration_idx" ON "update_requests" USING btree ("provider_race_id","registration_id","created_at" DESC);

CREATE TABLE IF NOT EXISTS "update_actions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"request_id" uuid NOT NULL REFERENCES "update_requests"("id") ON DELETE cascade,
	"action" text NOT NULL,
	"payload" jsonb,
	"actor" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"processed_at" timestamp with time zone,
	"result" jsonb
);
CREATE INDEX IF NOT EXISTS "update_actions_pending_idx" ON "update_actions" USING btree ("processed_at","created_at");
