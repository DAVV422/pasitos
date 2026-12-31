-- Las solicitudes del plan Comunidad (fase M5, etapa 5: HU-M515). Llegan sin organización: la
-- tienen recién al aprobarse. No se borran solas; al borrar los datos personales quedan nulos.
CREATE TABLE "solicitudes_comunidad" (
	"id" uuid PRIMARY KEY NOT NULL,
	"nombre" text NOT NULL,
	"tipo" text NOT NULL,
	"enlace" text,
	"responsable" text,
	"email" "citext",
	"asistentes_aprox" text NOT NULL,
	"eventos_anio" text NOT NULL,
	"entrada" text NOT NULL,
	"comentario" text,
	"version_privacidad" text NOT NULL,
	"estado" text DEFAULT 'pendiente' NOT NULL,
	"pregunta" text,
	"motivo" text,
	"nota_interna" text,
	"organizacion_id" uuid REFERENCES "organizaciones"("id"),
	"organizacion_nueva" boolean,
	"atendida_por" uuid REFERENCES "usuarios"("id"),
	"atendida_at" timestamp with time zone,
	"resuelta_at" timestamp with time zone,
	"datos_borrados_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "solicitudes_comunidad_tipo" CHECK ("solicitudes_comunidad"."tipo" in ('comunidad', 'estudiantil', 'fundacion', 'cultural', 'otro')),
	CONSTRAINT "solicitudes_comunidad_asistentes" CHECK ("solicitudes_comunidad"."asistentes_aprox" in ('menos_100', '100_300', '300_1000', 'mas_1000')),
	CONSTRAINT "solicitudes_comunidad_eventos" CHECK ("solicitudes_comunidad"."eventos_anio" in ('1', '2_4', '5_12', 'mas_12')),
	CONSTRAINT "solicitudes_comunidad_entrada" CHECK ("solicitudes_comunidad"."entrada" in ('gratuita', 'simbolica', 'pagada')),
	CONSTRAINT "solicitudes_comunidad_estado" CHECK ("solicitudes_comunidad"."estado" in ('pendiente', 'en_espera', 'aprobada', 'rechazada')),
	CONSTRAINT "solicitudes_comunidad_organizacion" CHECK (("solicitudes_comunidad"."estado" = 'aprobada') = ("solicitudes_comunidad"."organizacion_id" is not null)),
	CONSTRAINT "solicitudes_comunidad_datos" CHECK ("solicitudes_comunidad"."datos_borrados_at" is not null or ("solicitudes_comunidad"."email" is not null and "solicitudes_comunidad"."responsable" is not null))
);
--> statement-breakpoint
CREATE INDEX "solicitudes_comunidad_estado_fecha" ON "solicitudes_comunidad" USING btree ("estado","created_at");
--> statement-breakpoint
CREATE INDEX "solicitudes_comunidad_email" ON "solicitudes_comunidad" USING btree ("email");
--> statement-breakpoint
-- El sitio solo las crea: leerlas y decidirlas es de la consola.
REVOKE SELECT, UPDATE, DELETE ON "solicitudes_comunidad" FROM pasitos_app;
--> statement-breakpoint
ALTER TABLE "solicitudes_comunidad" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "solicitudes_comunidad" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
-- La única escritura del sitio es una solicitud nueva, que todavía no es de ninguna organización.
CREATE POLICY aislamiento_organizacion ON "solicitudes_comunidad"
  USING (organizacion_id = nullif(current_setting('app.organizacion_id', true), '')::uuid)
  WITH CHECK (organizacion_id is null);
--> statement-breakpoint
-- Cuántas se piensa aprobar por mes. Nulo: sin máximo. Avisa, nunca impide aprobar.
ALTER TABLE "ajustes_plataforma"
	ADD COLUMN "maximo_aprobaciones_mes" integer,
	ADD CONSTRAINT "ajustes_plataforma_maximo_aprobaciones" CHECK ("ajustes_plataforma"."maximo_aprobaciones_mes" between 1 and 1000);
