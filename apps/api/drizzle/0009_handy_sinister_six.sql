CREATE TYPE "public"."session_rsvp_status" AS ENUM('reserved', 'cancelled');--> statement-breakpoint
CREATE TABLE "session_rsvps" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"session_id" uuid NOT NULL,
	"registration_id" uuid NOT NULL,
	"status" "session_rsvp_status" DEFAULT 'reserved' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"cancelled_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "session_rsvp_enabled" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "session_rsvps" ADD CONSTRAINT "session_rsvps_session_id_event_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."event_sessions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "session_rsvps" ADD CONSTRAINT "session_rsvps_registration_id_registrations_id_fk" FOREIGN KEY ("registration_id") REFERENCES "public"."registrations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "session_rsvps_session_registration_unique" ON "session_rsvps" USING btree ("session_id","registration_id");--> statement-breakpoint
CREATE INDEX "session_rsvps_registration_idx" ON "session_rsvps" USING btree ("registration_id");--> statement-breakpoint
CREATE INDEX "session_rsvps_session_status_idx" ON "session_rsvps" USING btree ("session_id","status");