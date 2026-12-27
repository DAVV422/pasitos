CREATE TABLE "reportes_sponsor" (
	"id" uuid PRIMARY KEY NOT NULL,
	"organizacion_id" uuid NOT NULL,
	"evento_id" uuid NOT NULL,
	"sponsor_id" uuid NOT NULL,
	"publico" boolean DEFAULT false NOT NULL,
	"token_publico_hash" "bytea",
	"enlace_version" integer DEFAULT 0 NOT NULL,
	"publicado_at" timestamp with time zone,
	"publicado_por" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "reportes_sponsor_token_publico_hash_unique" UNIQUE("token_publico_hash"),
	CONSTRAINT "reportes_sponsor_publico_token" CHECK ((not "reportes_sponsor"."publico" or "reportes_sponsor"."token_publico_hash" is not null))
);
--> statement-breakpoint
ALTER TABLE "reportes_sponsor" ADD CONSTRAINT "reportes_sponsor_organizacion_id_organizaciones_id_fk" FOREIGN KEY ("organizacion_id") REFERENCES "public"."organizaciones"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reportes_sponsor" ADD CONSTRAINT "reportes_sponsor_evento_id_eventos_id_fk" FOREIGN KEY ("evento_id") REFERENCES "public"."eventos"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reportes_sponsor" ADD CONSTRAINT "reportes_sponsor_sponsor_id_sponsors_id_fk" FOREIGN KEY ("sponsor_id") REFERENCES "public"."sponsors"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "reportes_sponsor_evento_sponsor" ON "reportes_sponsor" USING btree ("evento_id","sponsor_id");--> statement-breakpoint
ALTER TABLE "reportes_sponsor" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "reportes_sponsor" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY aislamiento_organizacion ON "reportes_sponsor"
  USING (organizacion_id = nullif(current_setting('app.organizacion_id', true), '')::uuid)
  WITH CHECK (organizacion_id = nullif(current_setting('app.organizacion_id', true), '')::uuid);
