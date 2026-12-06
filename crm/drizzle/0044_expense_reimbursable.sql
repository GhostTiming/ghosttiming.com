-- An expense can be one that someone else pays back (e.g. refilling a client's truck).
-- Reimbursable expenses never count against a race's earnings; "reimbursed_on" logs
-- the day the money came back, without touching the booking's paid amount.
ALTER TABLE "crm"."booking_expenses"
  ADD COLUMN IF NOT EXISTS "reimbursable" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "crm"."booking_expenses"
  ADD COLUMN IF NOT EXISTS "reimbursed_on" date;--> statement-breakpoint
ALTER TABLE "crm"."booking_expenses"
  DROP CONSTRAINT IF EXISTS "booking_expenses_reimbursed_check";--> statement-breakpoint
ALTER TABLE "crm"."booking_expenses"
  ADD CONSTRAINT "booking_expenses_reimbursed_check" CHECK ("reimbursed_on" IS NULL OR "reimbursable");
