-- T-M405 a HU-M409: el tipo *cuestionario* (palabra clave, preguntas y encuesta) y el candado.
ALTER TABLE "retos" DROP CONSTRAINT "retos_tipo";--> statement-breakpoint
ALTER TABLE "retos" ADD COLUMN "variante_cuestionario" text;--> statement-breakpoint
ALTER TABLE "retos" ADD COLUMN "candado_qr" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "retos" ADD COLUMN "minutos_para_responder" integer;--> statement-breakpoint
ALTER TABLE "retos" ADD COLUMN "apertura_clave" text DEFAULT 'horario' NOT NULL;--> statement-breakpoint
ALTER TABLE "retos" ADD COLUMN "clave_abierta_desde" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "retos" ADD COLUMN "clave_abierta_hasta" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "retos" ADD COLUMN "espera_entre_intentos_segundos" integer DEFAULT 60 NOT NULL;--> statement-breakpoint
ALTER TABLE "retos" ADD COLUMN "preguntas_por_intento" integer;--> statement-breakpoint
ALTER TABLE "retos" ADD COLUMN "minimo_correctas" integer;--> statement-breakpoint
ALTER TABLE "retos" ADD COLUMN "tiempo_limite_segundos" integer;--> statement-breakpoint
ALTER TABLE "retos" ADD COLUMN "mostrar_correctas" text DEFAULT 'al_cerrar_el_reto' NOT NULL;--> statement-breakpoint
ALTER TABLE "retos" ADD COLUMN "anonima" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "retos" ADD COLUMN "encuesta_cerrada_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "retos" ADD COLUMN "version_cuestionario" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
-- El tipo viejo *encuesta* nunca se pudo crear desde el panel; si hay alguna fila, pasa al nuevo.
UPDATE "retos" SET "tipo" = 'cuestionario', "variante_cuestionario" = 'encuesta' WHERE "tipo" = 'encuesta';--> statement-breakpoint
ALTER TABLE "retos" ADD CONSTRAINT "retos_tipo" CHECK ("retos"."tipo" in ('qr', 'otorgado', 'verificacion_ci', 'foto', 'ruta', 'cuestionario'));--> statement-breakpoint
ALTER TABLE "retos" ADD CONSTRAINT "retos_variante_cuestionario" CHECK (("retos"."tipo" = 'cuestionario') = ("retos"."variante_cuestionario" is not null) and ("retos"."variante_cuestionario" is null or "retos"."variante_cuestionario" in ('clave', 'evaluado', 'encuesta')));--> statement-breakpoint
ALTER TABLE "retos" ADD CONSTRAINT "retos_candado" CHECK (not "retos"."candado_qr" or "retos"."lugar_id" is not null);--> statement-breakpoint
ALTER TABLE "retos" ADD CONSTRAINT "retos_minutos_para_responder" CHECK ("retos"."minutos_para_responder" is null or "retos"."minutos_para_responder" between 1 and 60);--> statement-breakpoint
ALTER TABLE "retos" ADD CONSTRAINT "retos_apertura_clave" CHECK ("retos"."apertura_clave" in ('horario', 'manual'));--> statement-breakpoint
ALTER TABLE "retos" ADD CONSTRAINT "retos_espera_intentos" CHECK ("retos"."espera_entre_intentos_segundos" between 0 and 600);--> statement-breakpoint
ALTER TABLE "retos" ADD CONSTRAINT "retos_preguntas_por_intento" CHECK ("retos"."preguntas_por_intento" is null or "retos"."preguntas_por_intento" between 1 and 20);--> statement-breakpoint
ALTER TABLE "retos" ADD CONSTRAINT "retos_minimo_correctas" CHECK ("retos"."minimo_correctas" is null or "retos"."minimo_correctas" between 1 and 20);--> statement-breakpoint
ALTER TABLE "retos" ADD CONSTRAINT "retos_tiempo_limite" CHECK ("retos"."tiempo_limite_segundos" is null or "retos"."tiempo_limite_segundos" between 30 and 900);--> statement-breakpoint
ALTER TABLE "retos" ADD CONSTRAINT "retos_mostrar_correctas" CHECK ("retos"."mostrar_correctas" in ('nunca', 'al_cerrar_el_reto'));--> statement-breakpoint
-- HU-M407: la alerta de muchos aciertos con la misma huella al abrirse la palabra clave.
ALTER TABLE "alertas" DROP CONSTRAINT "alertas_tipo";--> statement-breakpoint
ALTER TABLE "alertas" ADD CONSTRAINT "alertas_tipo" CHECK ("alertas"."tipo" in ('A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'A7', 'A8', 'A9', 'A10', 'A11', 'A12', 'A13', 'no_fui_yo', 'foto_inapropiada'));--> statement-breakpoint
CREATE TABLE "reto_claves" (
	"organizacion_id" uuid NOT NULL REFERENCES "organizaciones"("id"),
	"reto_id" uuid NOT NULL REFERENCES "retos"("id") ON DELETE cascade,
	"clave" text NOT NULL,
	"clave_normalizada" text NOT NULL,
	"orden" integer NOT NULL,
	CONSTRAINT "reto_claves_reto_id_clave_normalizada_pk" PRIMARY KEY("reto_id","clave_normalizada"),
	CONSTRAINT "reto_claves_largo" CHECK (char_length("clave_normalizada") between 1 and 80)
);
--> statement-breakpoint
CREATE TABLE "reto_preguntas" (
	"id" uuid PRIMARY KEY NOT NULL,
	"organizacion_id" uuid NOT NULL REFERENCES "organizaciones"("id"),
	"reto_id" uuid NOT NULL REFERENCES "retos"("id") ON DELETE cascade,
	"orden" integer NOT NULL,
	"texto" text NOT NULL,
	"tipo" text NOT NULL,
	"obligatoria" boolean DEFAULT true NOT NULL,
	"escala_max" integer,
	"etiqueta_min" text,
	"etiqueta_max" text,
	"activa" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "reto_preguntas_tipo" CHECK ("tipo" in ('opcion_unica', 'opcion_multiple', 'si_no', 'escala', 'texto_corto')),
	CONSTRAINT "reto_preguntas_texto" CHECK (char_length("texto") between 3 and 300),
	CONSTRAINT "reto_preguntas_escala" CHECK (("tipo" = 'escala') = ("escala_max" is not null) and ("escala_max" is null or "escala_max" in (5, 10)))
);
--> statement-breakpoint
CREATE TABLE "reto_opciones" (
	"id" uuid PRIMARY KEY NOT NULL,
	"organizacion_id" uuid NOT NULL REFERENCES "organizaciones"("id"),
	"pregunta_id" uuid NOT NULL REFERENCES "reto_preguntas"("id") ON DELETE cascade,
	"orden" integer NOT NULL,
	"texto" text NOT NULL,
	"es_correcta" boolean DEFAULT false NOT NULL,
	CONSTRAINT "reto_opciones_texto" CHECK (char_length("texto") between 1 and 120)
);
--> statement-breakpoint
CREATE TABLE "reto_respuestas_aceptadas" (
	"organizacion_id" uuid NOT NULL REFERENCES "organizaciones"("id"),
	"pregunta_id" uuid NOT NULL REFERENCES "reto_preguntas"("id") ON DELETE cascade,
	"texto" text NOT NULL,
	"orden" integer NOT NULL,
	CONSTRAINT "reto_respuestas_aceptadas_pregunta_id_orden_pk" PRIMARY KEY("pregunta_id","orden")
);
--> statement-breakpoint
CREATE TABLE "desbloqueos" (
	"id" uuid PRIMARY KEY NOT NULL,
	"organizacion_id" uuid NOT NULL REFERENCES "organizaciones"("id"),
	"evento_id" uuid NOT NULL REFERENCES "eventos"("id"),
	"reto_id" uuid NOT NULL REFERENCES "retos"("id"),
	"asistente_id" uuid NOT NULL REFERENCES "asistentes"("id"),
	"escaneo_id" uuid NOT NULL REFERENCES "escaneos"("id"),
	"vence_at" timestamp with time zone,
	"acepta_perder_ruta" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "desbloqueos_unico" UNIQUE("reto_id","asistente_id")
);
--> statement-breakpoint
CREATE TABLE "intentos_cuestionario" (
	"id" uuid PRIMARY KEY NOT NULL,
	"organizacion_id" uuid NOT NULL REFERENCES "organizaciones"("id"),
	"evento_id" uuid NOT NULL REFERENCES "eventos"("id"),
	"reto_id" uuid NOT NULL REFERENCES "retos"("id"),
	"asistente_id" uuid REFERENCES "asistentes"("id"),
	"dispositivo_id" uuid REFERENCES "dispositivos"("id"),
	"intento" integer NOT NULL,
	"estado" text NOT NULL,
	"preguntas" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"mas_tiempo" boolean DEFAULT false NOT NULL,
	"iniciado_at" timestamp with time zone NOT NULL,
	"vence_at" timestamp with time zone,
	"enviado_at" timestamp with time zone,
	"segundos" integer,
	"correctas" integer,
	"total" integer,
	"aprobado" boolean DEFAULT false NOT NULL,
	"espera_cupo" boolean DEFAULT false NOT NULL,
	"movimiento_id" uuid REFERENCES "movimientos"("id"),
	"firma_dispositivo" bytea,
	"borrado_at" timestamp with time zone,
	CONSTRAINT "intentos_cuestionario_unico" UNIQUE("reto_id","asistente_id","intento"),
	CONSTRAINT "intentos_cuestionario_estado" CHECK ("estado" in ('abierto', 'enviado', 'vencido', 'anulado'))
);
--> statement-breakpoint
CREATE TABLE "respuestas_cuestionario" (
	"id" uuid PRIMARY KEY NOT NULL,
	"organizacion_id" uuid NOT NULL REFERENCES "organizaciones"("id"),
	"intento_id" uuid NOT NULL REFERENCES "intentos_cuestionario"("id"),
	"pregunta_id" uuid NOT NULL REFERENCES "reto_preguntas"("id"),
	"opcion_ids" uuid[] DEFAULT '{}'::uuid[] NOT NULL,
	"texto" text,
	"valor" integer,
	"correcta" boolean,
	CONSTRAINT "respuestas_cuestionario_unica" UNIQUE("intento_id","pregunta_id"),
	CONSTRAINT "respuestas_cuestionario_texto" CHECK ("texto" is null or char_length("texto") <= 200)
);
--> statement-breakpoint
CREATE INDEX "reto_preguntas_reto" ON "reto_preguntas" USING btree ("reto_id","orden");--> statement-breakpoint
CREATE INDEX "reto_opciones_pregunta" ON "reto_opciones" USING btree ("pregunta_id","orden");--> statement-breakpoint
CREATE INDEX "desbloqueos_evento" ON "desbloqueos" USING btree ("evento_id");--> statement-breakpoint
CREATE UNIQUE INDEX "intentos_cuestionario_abierto" ON "intentos_cuestionario" USING btree ("reto_id","asistente_id") WHERE "estado" = 'abierto';--> statement-breakpoint
CREATE INDEX "intentos_cuestionario_asistente" ON "intentos_cuestionario" USING btree ("asistente_id");--> statement-breakpoint
CREATE INDEX "intentos_cuestionario_reto" ON "intentos_cuestionario" USING btree ("reto_id","enviado_at");--> statement-breakpoint
CREATE UNIQUE INDEX "intentos_cuestionario_movimiento" ON "intentos_cuestionario" USING btree ("movimiento_id") WHERE "movimiento_id" is not null;--> statement-breakpoint
CREATE INDEX "intentos_cuestionario_espera" ON "intentos_cuestionario" USING btree ("reto_id","enviado_at") WHERE "espera_cupo";--> statement-breakpoint
CREATE INDEX "respuestas_cuestionario_pregunta" ON "respuestas_cuestionario" USING btree ("pregunta_id");--> statement-breakpoint
ALTER TABLE "reto_claves" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "reto_claves" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY aislamiento_organizacion ON "reto_claves"
  USING (organizacion_id = nullif(current_setting('app.organizacion_id', true), '')::uuid)
  WITH CHECK (organizacion_id = nullif(current_setting('app.organizacion_id', true), '')::uuid);--> statement-breakpoint
ALTER TABLE "reto_preguntas" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "reto_preguntas" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY aislamiento_organizacion ON "reto_preguntas"
  USING (organizacion_id = nullif(current_setting('app.organizacion_id', true), '')::uuid)
  WITH CHECK (organizacion_id = nullif(current_setting('app.organizacion_id', true), '')::uuid);--> statement-breakpoint
ALTER TABLE "reto_opciones" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "reto_opciones" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY aislamiento_organizacion ON "reto_opciones"
  USING (organizacion_id = nullif(current_setting('app.organizacion_id', true), '')::uuid)
  WITH CHECK (organizacion_id = nullif(current_setting('app.organizacion_id', true), '')::uuid);--> statement-breakpoint
ALTER TABLE "reto_respuestas_aceptadas" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "reto_respuestas_aceptadas" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY aislamiento_organizacion ON "reto_respuestas_aceptadas"
  USING (organizacion_id = nullif(current_setting('app.organizacion_id', true), '')::uuid)
  WITH CHECK (organizacion_id = nullif(current_setting('app.organizacion_id', true), '')::uuid);--> statement-breakpoint
ALTER TABLE "desbloqueos" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "desbloqueos" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY aislamiento_organizacion ON "desbloqueos"
  USING (organizacion_id = nullif(current_setting('app.organizacion_id', true), '')::uuid)
  WITH CHECK (organizacion_id = nullif(current_setting('app.organizacion_id', true), '')::uuid);--> statement-breakpoint
ALTER TABLE "intentos_cuestionario" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "intentos_cuestionario" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY aislamiento_organizacion ON "intentos_cuestionario"
  USING (organizacion_id = nullif(current_setting('app.organizacion_id', true), '')::uuid)
  WITH CHECK (organizacion_id = nullif(current_setting('app.organizacion_id', true), '')::uuid);--> statement-breakpoint
ALTER TABLE "respuestas_cuestionario" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "respuestas_cuestionario" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY aislamiento_organizacion ON "respuestas_cuestionario"
  USING (organizacion_id = nullif(current_setting('app.organizacion_id', true), '')::uuid)
  WITH CHECK (organizacion_id = nullif(current_setting('app.organizacion_id', true), '')::uuid);
