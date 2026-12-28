-- HU-M418 y HU-M419: el tipo *conexion* (dos asistentes se conectan), sus solicitudes y sus pares.
ALTER TABLE "eventos" ADD COLUMN "llave_conexiones" bytea DEFAULT sha256((gen_random_uuid()::text || gen_random_uuid()::text)::bytea) NOT NULL;--> statement-breakpoint
ALTER TABLE "retos" DROP CONSTRAINT "retos_tipo";--> statement-breakpoint
ALTER TABLE "retos" ADD COLUMN "forma_puntos" text;--> statement-breakpoint
ALTER TABLE "retos" ADD COLUMN "meta_conexiones" integer;--> statement-breakpoint
ALTER TABLE "retos" ADD COLUMN "con_quien" text;--> statement-breakpoint
ALTER TABLE "retos" ADD COLUMN "grupo_origen_id" uuid REFERENCES "grupos"("id");--> statement-breakpoint
ALTER TABLE "retos" ADD COLUMN "grupo_destino_id" uuid REFERENCES "grupos"("id");--> statement-breakpoint
ALTER TABLE "retos" ADD CONSTRAINT "retos_tipo" CHECK ("retos"."tipo" in ('qr', 'otorgado', 'verificacion_ci', 'foto', 'ruta', 'cuestionario', 'conexion'));--> statement-breakpoint
ALTER TABLE "retos" ADD CONSTRAINT "retos_conexion" CHECK (("retos"."tipo" = 'conexion') = ("retos"."forma_puntos" is not null) and ("retos"."tipo" = 'conexion') = ("retos"."meta_conexiones" is not null) and ("retos"."tipo" = 'conexion') = ("retos"."con_quien" is not null));--> statement-breakpoint
ALTER TABLE "retos" ADD CONSTRAINT "retos_forma_puntos" CHECK ("retos"."forma_puntos" is null or ("retos"."forma_puntos" = 'por_conexion' and "retos"."meta_conexiones" between 1 and 10) or ("retos"."forma_puntos" = 'al_completar' and "retos"."meta_conexiones" between 1 and 50));--> statement-breakpoint
ALTER TABLE "retos" ADD CONSTRAINT "retos_con_quien" CHECK ("retos"."con_quien" is null or "retos"."con_quien" in ('cualquiera', 'fuera_de_mi_grupo') or ("retos"."con_quien" = 'de_otro_grupo' and "retos"."grupo_origen_id" is not null and "retos"."grupo_destino_id" is not null and "retos"."grupo_origen_id" <> "retos"."grupo_destino_id"));--> statement-breakpoint
-- A17: ráfagas y conexiones entre dos cuentas con la misma huella.
ALTER TABLE "alertas" DROP CONSTRAINT "alertas_tipo";--> statement-breakpoint
ALTER TABLE "alertas" ADD CONSTRAINT "alertas_tipo" CHECK ("alertas"."tipo" in ('A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'A7', 'A8', 'A9', 'A10', 'A11', 'A12', 'A13', 'A17', 'no_fui_yo', 'foto_inapropiada'));--> statement-breakpoint
-- El contenido del lote 3 no deja deducir quién se conectó con quién. Los anteriores no cambian.
ALTER TABLE "lotes" DROP CONSTRAINT "lotes_version_contenido";--> statement-breakpoint
ALTER TABLE "lotes" ADD CONSTRAINT "lotes_version_contenido" CHECK ("lotes"."version_contenido" in (1, 2, 3));--> statement-breakpoint
CREATE TABLE "solicitudes_conexion" (
	"id" uuid PRIMARY KEY NOT NULL,
	"organizacion_id" uuid NOT NULL REFERENCES "organizaciones"("id"),
	"evento_id" uuid NOT NULL REFERENCES "eventos"("id"),
	"solicitante_id" uuid NOT NULL REFERENCES "asistentes"("id"),
	"solicitado_id" uuid NOT NULL REFERENCES "asistentes"("id"),
	"reto_ids" uuid[] NOT NULL,
	"estado" text DEFAULT 'pendiente' NOT NULL,
	"dispositivo_id" uuid REFERENCES "dispositivos"("id"),
	"firma_solicitud" bytea,
	"dispositivo_respuesta_id" uuid REFERENCES "dispositivos"("id"),
	"firma_respuesta" bytea,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"vence_at" timestamp with time zone NOT NULL,
	"respondida_at" timestamp with time zone,
	CONSTRAINT "solicitudes_conexion_estado" CHECK ("estado" in ('pendiente', 'aceptada', 'rechazada', 'vencida')),
	CONSTRAINT "solicitudes_conexion_otra" CHECK ("solicitante_id" <> "solicitado_id")
);
--> statement-breakpoint
CREATE TABLE "conexiones" (
	"id" uuid PRIMARY KEY NOT NULL,
	"organizacion_id" uuid NOT NULL REFERENCES "organizaciones"("id"),
	"evento_id" uuid NOT NULL REFERENCES "eventos"("id"),
	"reto_id" uuid NOT NULL REFERENCES "retos"("id"),
	"solicitud_id" uuid REFERENCES "solicitudes_conexion"("id"),
	"asistente_a_id" uuid NOT NULL REFERENCES "asistentes"("id"),
	"asistente_b_id" uuid REFERENCES "asistentes"("id"),
	"escaneo_de_id" uuid REFERENCES "asistentes"("id"),
	"movimiento_a_id" uuid REFERENCES "movimientos"("id"),
	"movimiento_b_id" uuid REFERENCES "movimientos"("id"),
	"entre_grupos" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"anulada_at" timestamp with time zone,
	"anulada_por" uuid REFERENCES "usuarios"("id"),
	CONSTRAINT "conexiones_unica" UNIQUE("reto_id","asistente_a_id","asistente_b_id"),
	CONSTRAINT "conexiones_orden" CHECK ("asistente_b_id" is null or "asistente_a_id" < "asistente_b_id")
);
--> statement-breakpoint
CREATE UNIQUE INDEX "solicitudes_conexion_pendiente" ON "solicitudes_conexion" USING btree (least("solicitante_id", "solicitado_id"), greatest("solicitante_id", "solicitado_id")) WHERE "estado" = 'pendiente';--> statement-breakpoint
CREATE INDEX "solicitudes_conexion_solicitante" ON "solicitudes_conexion" USING btree ("solicitante_id","created_at");--> statement-breakpoint
CREATE INDEX "solicitudes_conexion_solicitado" ON "solicitudes_conexion" USING btree ("solicitado_id","created_at");--> statement-breakpoint
CREATE INDEX "solicitudes_conexion_vence" ON "solicitudes_conexion" USING btree ("vence_at") WHERE "estado" = 'pendiente';--> statement-breakpoint
CREATE INDEX "conexiones_a" ON "conexiones" USING btree ("asistente_a_id","reto_id");--> statement-breakpoint
CREATE INDEX "conexiones_b" ON "conexiones" USING btree ("asistente_b_id","reto_id");--> statement-breakpoint
CREATE INDEX "conexiones_solicitud" ON "conexiones" USING btree ("solicitud_id");--> statement-breakpoint
CREATE UNIQUE INDEX "conexiones_movimiento_a" ON "conexiones" USING btree ("movimiento_a_id") WHERE "movimiento_a_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "conexiones_movimiento_b" ON "conexiones" USING btree ("movimiento_b_id") WHERE "movimiento_b_id" is not null;--> statement-breakpoint
ALTER TABLE "solicitudes_conexion" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "solicitudes_conexion" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY aislamiento_organizacion ON "solicitudes_conexion"
  USING (organizacion_id = nullif(current_setting('app.organizacion_id', true), '')::uuid)
  WITH CHECK (organizacion_id = nullif(current_setting('app.organizacion_id', true), '')::uuid);--> statement-breakpoint
ALTER TABLE "conexiones" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "conexiones" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY aislamiento_organizacion ON "conexiones"
  USING (organizacion_id = nullif(current_setting('app.organizacion_id', true), '')::uuid)
  WITH CHECK (organizacion_id = nullif(current_setting('app.organizacion_id', true), '')::uuid);
