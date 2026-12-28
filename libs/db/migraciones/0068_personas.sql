-- HU-M421: las personas invitadas (speakers, mentores, jurado), sus papeles y sus actividades.
ALTER TABLE "archivos" DROP CONSTRAINT "archivos_proposito";--> statement-breakpoint
ALTER TABLE "archivos" ADD CONSTRAINT "archivos_proposito" CHECK ("archivos"."proposito" in ('logo_evento', 'portada', 'plano', 'logo_sponsor', 'imagen_premio', 'importacion_csv', 'mapa_estatico', 'foto_reto', 'foto_persona'));--> statement-breakpoint
CREATE TABLE "personas_evento" (
	"id" uuid PRIMARY KEY NOT NULL,
	"organizacion_id" uuid NOT NULL REFERENCES "organizaciones"("id"),
	"evento_id" uuid NOT NULL REFERENCES "eventos"("id"),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"nombre" text NOT NULL,
	"cargo" text,
	"descripcion" text,
	"foto_archivo_id" uuid REFERENCES "archivos"("id"),
	"enlace" text,
	"sponsor_id" uuid REFERENCES "sponsors"("id"),
	"asistente_id" uuid REFERENCES "asistentes"("id"),
	"acepta_at" timestamp with time zone NOT NULL,
	"acepta_confirmado_por" uuid REFERENCES "usuarios"("id"),
	"orden" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "personas_evento_enlace" CHECK ("enlace" is null or "enlace" like 'https://%')
);
--> statement-breakpoint
CREATE TABLE "persona_papeles" (
	"persona_id" uuid NOT NULL REFERENCES "personas_evento"("id") ON DELETE cascade,
	"organizacion_id" uuid NOT NULL REFERENCES "organizaciones"("id"),
	"papel" text NOT NULL,
	"etiqueta" text,
	CONSTRAINT "persona_papeles_persona_id_papel_pk" PRIMARY KEY("persona_id","papel"),
	CONSTRAINT "persona_papeles_papel" CHECK ("papel" in ('speaker', 'tallerista', 'mentor', 'jurado', 'moderador', 'invitado')),
	CONSTRAINT "persona_papeles_etiqueta" CHECK (("papel" <> 'invitado' or "etiqueta" is not null) and ("etiqueta" is null or char_length("etiqueta") between 1 and 40))
);
--> statement-breakpoint
CREATE TABLE "actividad_personas" (
	"actividad_id" uuid NOT NULL REFERENCES "actividades"("id") ON DELETE cascade,
	"persona_id" uuid NOT NULL REFERENCES "personas_evento"("id") ON DELETE cascade,
	"organizacion_id" uuid NOT NULL REFERENCES "organizaciones"("id"),
	CONSTRAINT "actividad_personas_actividad_id_persona_id_pk" PRIMARY KEY("actividad_id","persona_id")
);
--> statement-breakpoint
CREATE UNIQUE INDEX "personas_evento_asistente" ON "personas_evento" USING btree ("asistente_id") WHERE "asistente_id" is not null;--> statement-breakpoint
CREATE INDEX "personas_evento_evento" ON "personas_evento" USING btree ("evento_id","orden");--> statement-breakpoint
CREATE INDEX "actividad_personas_persona" ON "actividad_personas" USING btree ("persona_id");--> statement-breakpoint
ALTER TABLE "personas_evento" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "personas_evento" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY aislamiento_organizacion ON "personas_evento"
  USING (organizacion_id = nullif(current_setting('app.organizacion_id', true), '')::uuid)
  WITH CHECK (organizacion_id = nullif(current_setting('app.organizacion_id', true), '')::uuid);--> statement-breakpoint
ALTER TABLE "persona_papeles" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "persona_papeles" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY aislamiento_organizacion ON "persona_papeles"
  USING (organizacion_id = nullif(current_setting('app.organizacion_id', true), '')::uuid)
  WITH CHECK (organizacion_id = nullif(current_setting('app.organizacion_id', true), '')::uuid);--> statement-breakpoint
ALTER TABLE "actividad_personas" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "actividad_personas" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY aislamiento_organizacion ON "actividad_personas"
  USING (organizacion_id = nullif(current_setting('app.organizacion_id', true), '')::uuid)
  WITH CHECK (organizacion_id = nullif(current_setting('app.organizacion_id', true), '')::uuid);
