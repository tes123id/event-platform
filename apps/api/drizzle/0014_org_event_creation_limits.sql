ALTER TABLE "users" ADD COLUMN "max_organizations" integer;
ALTER TABLE "users" ADD COLUMN "max_active_events" integer;

-- Backfill: existing users with org-creation permission get default limits.
UPDATE "users"
SET "max_organizations" = 1,
    "max_active_events" = 5
WHERE "can_create_organization" = true;
