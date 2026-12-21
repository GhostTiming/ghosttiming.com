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
	"via" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE INDEX IF NOT EXISTS "update_messages_request_idx" ON "update_messages" ("request_id", "created_at");

-- Emails waiting a few seconds for the CRM to send them through the connected Gmail. A row is
-- deleted as soon as it is sent (or handed to the backup sender), so no address or link stays here.
CREATE TABLE IF NOT EXISTS "update_outbox" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"send_as" text NOT NULL,
	"to_address" text NOT NULL,
	"reply_to" text,
	"subject" text NOT NULL,
	"body_text" text NOT NULL,
	"body_html" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
