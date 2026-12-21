-- Proof a runner attaches to a results update (a screenshot or photo). Additive only.
CREATE TABLE IF NOT EXISTS "update_attachments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"request_id" uuid NOT NULL REFERENCES "update_requests"("id") ON DELETE CASCADE,
	"content_type" text NOT NULL,
	"data" text NOT NULL,
	"bytes" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE INDEX IF NOT EXISTS "update_attachments_request_idx" ON "update_attachments" ("request_id");
