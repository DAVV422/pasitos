ALTER TABLE "miembros_evento" ADD COLUMN "sponsor_id" uuid;--> statement-breakpoint
ALTER TABLE "miembros_evento" ADD CONSTRAINT "miembros_evento_sponsor_id_sponsors_id_fk" FOREIGN KEY ("sponsor_id") REFERENCES "public"."sponsors"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "miembros_evento" ADD CONSTRAINT "miembros_evento_sponsor" CHECK (("miembros_evento"."sponsor_id" is null or "miembros_evento"."rol" = 'financiador'));
