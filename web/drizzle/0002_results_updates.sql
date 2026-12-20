CREATE TABLE IF NOT EXISTS "update_races" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code" text NOT NULL,
	"provider" text DEFAULT 'runsignup' NOT NULL,
	"provider_race_id" text NOT NULL,
	"name" text NOT NULL,
	"award_config" jsonb NOT NULL,
	"accept_crew" boolean DEFAULT false NOT NULL,
	"accept_runners" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "update_races_code_unique" UNIQUE("code")
);
CREATE INDEX IF NOT EXISTS "update_races_provider_race_idx" ON "update_races" USING btree ("provider","provider_race_id");

CREATE TABLE IF NOT EXISTS "update_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"race_id" uuid NOT NULL REFERENCES "update_races"("id") ON DELETE cascade,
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
	"applied_at" timestamp with time zone,
	"verify_status" text,
	"verify_checked_at" timestamp with time zone,
	"verified_at" timestamp with time zone
);
CREATE INDEX IF NOT EXISTS "update_requests_status_idx" ON "update_requests" USING btree ("status","created_at" DESC);
CREATE INDEX IF NOT EXISTS "update_requests_race_idx" ON "update_requests" USING btree ("race_id","created_at" DESC);
CREATE INDEX IF NOT EXISTS "update_requests_verify_idx" ON "update_requests" USING btree ("verify_status","applied_at");
