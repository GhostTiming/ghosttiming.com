-- Out-of-pocket costs on a booking (gas, tolls, parking...) with an optional receipt image/PDF.
CREATE TABLE IF NOT EXISTS "crm"."booking_expenses" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "booking_id" uuid NOT NULL REFERENCES "crm"."bookings"("id") ON DELETE CASCADE,
  "category" text NOT NULL DEFAULT 'other',
  "description" text,
  "amount" numeric(12, 2) NOT NULL,
  "spent_on" date,
  "receipt" bytea,
  "receipt_mime" text,
  "receipt_name" text,
  "receipt_size" integer,
  "created_by_user_id" uuid REFERENCES "crm"."users"("id") ON DELETE SET NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "booking_expenses_amount_check" CHECK ("amount" >= 0),
  CONSTRAINT "booking_expenses_category_check" CHECK (
    "category" IN ('gas', 'tolls', 'parking', 'meals', 'lodging', 'supplies', 'equipment', 'other')
  ),
  CONSTRAINT "booking_expenses_receipt_size_check" CHECK ("receipt_size" IS NULL OR "receipt_size" <= 5242880)
);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "booking_expenses_booking_idx" ON "crm"."booking_expenses" ("booking_id", "spent_on");--> statement-breakpoint

-- Per-user saved list filters ("views"); one may be the user's default for a page.
CREATE TABLE IF NOT EXISTS "crm"."saved_views" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "user_id" uuid NOT NULL REFERENCES "crm"."users"("id") ON DELETE CASCADE,
  "page" text NOT NULL,
  "name" text NOT NULL,
  "query" text NOT NULL,
  "is_default" boolean DEFAULT false NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "saved_views_name_check" CHECK (length(trim("name")) BETWEEN 1 AND 60)
);--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "saved_views_user_page_name_uidx" ON "crm"."saved_views" ("user_id", "page", lower("name"));--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "saved_views_one_default_uidx" ON "crm"."saved_views" ("user_id", "page") WHERE "is_default";
