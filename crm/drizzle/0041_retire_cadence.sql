-- The automated email cadence is retired. Its history tables stay for the
-- record; only the stage-change trigger goes, and the cadence is marked inactive.
DROP TRIGGER IF EXISTS prospects_exit_cadence_outside_contacting ON "crm"."prospects";--> statement-breakpoint
DROP FUNCTION IF EXISTS crm.exit_cadence_outside_contacting();--> statement-breakpoint
UPDATE "crm"."cadences" SET "is_active" = false, "updated_at" = now() WHERE "is_active";
