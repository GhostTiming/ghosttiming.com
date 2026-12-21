-- Every email sent about a results update, so the review page can show the exchange. Additive only.
CREATE TABLE IF NOT EXISTS "update_messages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"request_id" uuid NOT NULL REFERENCES "update_requests"("id") ON DELETE CASCADE,
	"audience" text NOT NULL,
	"kind" text NOT NULL,
	"subject" text NOT NULL,
	"body" text NOT NULL,
	"sent_to" text NOT NULL,
	"sent" boolean NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE INDEX IF NOT EXISTS "update_messages_request_idx" ON "update_messages" ("request_id", "created_at");
