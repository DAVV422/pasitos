-- HU-M420: el tipo *persona* (escanear la entrada de un mentor o una speaker).
ALTER TABLE "retos" DROP CONSTRAINT "retos_tipo";--> statement-breakpoint
ALTER TABLE "retos" ADD CONSTRAINT "retos_tipo" CHECK ("retos"."tipo" in ('qr', 'otorgado', 'verificacion_ci', 'foto', 'ruta', 'cuestionario', 'conexion', 'persona'));--> statement-breakpoint
CREATE TABLE "reto_personas" (
	"reto_id" uuid NOT NULL REFERENCES "retos"("id") ON DELETE cascade,
	"persona_id" uuid NOT NULL REFERENCES "personas_evento"("id") ON DELETE cascade,
	"organizacion_id" uuid NOT NULL REFERENCES "organizaciones"("id"),
	CONSTRAINT "reto_personas_reto_id_persona_id_pk" PRIMARY KEY("reto_id","persona_id")
);
--> statement-breakpoint
CREATE TABLE "reto_persona_escaneos" (
	"id" uuid PRIMARY KEY NOT NULL,
	"organizacion_id" uuid NOT NULL REFERENCES "organizaciones"("id"),
	"evento_id" uuid NOT NULL REFERENCES "eventos"("id"),
	"reto_id" uuid NOT NULL REFERENCES "retos"("id"),
	"persona_id" uuid REFERENCES "personas_evento"("id") ON DELETE set null,
	"asistente_id" uuid REFERENCES "asistentes"("id"),
	"movimiento_id" uuid REFERENCES "movimientos"("id"),
	"created_at" timestamp with time zone DEFAULT now(),
	CONSTRAINT "reto_persona_escaneos_unico" UNIQUE("asistente_id","reto_id","persona_id")
);
--> statement-breakpoint
CREATE INDEX "reto_personas_persona" ON "reto_personas" USING btree ("persona_id");--> statement-breakpoint
CREATE INDEX "reto_persona_escaneos_persona" ON "reto_persona_escaneos" USING btree ("persona_id","reto_id");--> statement-breakpoint
CREATE INDEX "reto_persona_escaneos_reto" ON "reto_persona_escaneos" USING btree ("reto_id");--> statement-breakpoint
ALTER TABLE "reto_personas" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "reto_personas" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY aislamiento_organizacion ON "reto_personas"
  USING (organizacion_id = nullif(current_setting('app.organizacion_id', true), '')::uuid)
  WITH CHECK (organizacion_id = nullif(current_setting('app.organizacion_id', true), '')::uuid);--> statement-breakpoint
ALTER TABLE "reto_persona_escaneos" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "reto_persona_escaneos" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY aislamiento_organizacion ON "reto_persona_escaneos"
  USING (organizacion_id = nullif(current_setting('app.organizacion_id', true), '')::uuid)
  WITH CHECK (organizacion_id = nullif(current_setting('app.organizacion_id', true), '')::uuid);
