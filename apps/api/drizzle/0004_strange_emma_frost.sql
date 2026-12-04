ALTER TABLE "registration_answers" DROP CONSTRAINT "registration_answers_custom_field_id_event_custom_fields_id_fk";
--> statement-breakpoint
ALTER TABLE "registration_answers" ADD CONSTRAINT "registration_answers_custom_field_id_event_custom_fields_id_fk" FOREIGN KEY ("custom_field_id") REFERENCES "public"."event_custom_fields"("id") ON DELETE cascade ON UPDATE no action;