ALTER TABLE "users" ADD COLUMN "can_create_organization" boolean DEFAULT false NOT NULL;--> statement-breakpoint
UPDATE "users" SET "can_create_organization" = true WHERE "id" IN (SELECT DISTINCT "user_id" FROM "organization_members" WHERE "role_key" = 'org_owner' AND "status" = 'active');
