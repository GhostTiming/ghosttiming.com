-- Inquiries from the public ghosttiming.com contact form. The public site inserts;
-- the CRM Inquiries page reads and updates status. Additive only.
CREATE TABLE IF NOT EXISTS "crm"."website_inquiries" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "need" text NOT NULL,
  "routing" text NOT NULL,
  "status" text DEFAULT 'new' NOT NULL,
  "name" text NOT NULL,
  "email" text NOT NULL,
  "phone" text,
  "organization" text,
  "event_name" text,
  "event_date" date,
  "location" text,
  "message" text,
  "details" jsonb DEFAULT '{}'::jsonb NOT NULL,
  "source_page" text,
  "email_notified_at" timestamp with time zone,
  "handled_at" timestamp with time zone,
  "handled_by_user_id" uuid REFERENCES "crm"."users"("id") ON DELETE SET NULL,
  "notes" text,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "website_inquiries_need_check" CHECK ("need" IN ('race_timing', 'timing_support', 'consulting', 'race_study', 'other')),
  CONSTRAINT "website_inquiries_routing_check" CHECK ("routing" IN ('run_4_a_cause', 'ghost_timing', 'review')),
  CONSTRAINT "website_inquiries_status_check" CHECK ("status" IN ('new', 'replied', 'closed', 'spam'))
);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "website_inquiries_status_created_idx"
  ON "crm"."website_inquiries" USING btree ("status", "created_at");
