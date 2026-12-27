CREATE TABLE "premio_retos" (
	"organizacion_id" uuid NOT NULL,
	"premio_id" uuid NOT NULL,
	"reto_id" uuid NOT NULL,
	CONSTRAINT "premio_retos_premio_id_reto_id_pk" PRIMARY KEY("premio_id","reto_id")
);
--> statement-breakpoint
ALTER TABLE "premios" ADD COLUMN "requisito" text DEFAULT 'ninguno' NOT NULL;--> statement-breakpoint
ALTER TABLE "premio_retos" ADD CONSTRAINT "premio_retos_organizacion_id_organizaciones_id_fk" FOREIGN KEY ("organizacion_id") REFERENCES "public"."organizaciones"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "premio_retos" ADD CONSTRAINT "premio_retos_premio_id_premios_id_fk" FOREIGN KEY ("premio_id") REFERENCES "public"."premios"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "premio_retos" ADD CONSTRAINT "premio_retos_reto_id_retos_id_fk" FOREIGN KEY ("reto_id") REFERENCES "public"."retos"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "premio_retos_reto" ON "premio_retos" USING btree ("reto_id");--> statement-breakpoint
ALTER TABLE "premios" ADD CONSTRAINT "premios_requisito" CHECK ("premios"."requisito" in ('ninguno', 'reto_del_sponsor', 'retos'));--> statement-breakpoint
ALTER TABLE "premios" ADD CONSTRAINT "premios_requisito_sponsor" CHECK ("premios"."requisito" <> 'reto_del_sponsor' or "premios"."sponsor_id" is not null);--> statement-breakpoint
ALTER TABLE "premio_retos" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "premio_retos" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY aislamiento_organizacion ON "premio_retos"
  USING (organizacion_id = nullif(current_setting('app.organizacion_id', true), '')::uuid)
  WITH CHECK (organizacion_id = nullif(current_setting('app.organizacion_id', true), '')::uuid);
