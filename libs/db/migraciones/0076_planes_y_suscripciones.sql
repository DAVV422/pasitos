-- T-M501: planes con versiones, suscripciones, extras y las condiciones de cada evento publicado.
-- btree_gist es una extensión de confianza (PostgreSQL 13+): la instala el dueño de la base.
CREATE EXTENSION IF NOT EXISTS btree_gist;
--> statement-breakpoint
CREATE TABLE "evento_condiciones" (
	"evento_id" uuid PRIMARY KEY NOT NULL,
	"organizacion_id" uuid NOT NULL,
	"suscripcion_id" uuid NOT NULL,
	"periodo_inicio" timestamp with time zone NOT NULL,
	"con_extra" boolean DEFAULT false NOT NULL,
	"condiciones" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "plan_versiones" (
	"id" uuid PRIMARY KEY NOT NULL,
	"plan_id" uuid NOT NULL,
	"numero" integer NOT NULL,
	"estado" text DEFAULT 'borrador' NOT NULL,
	"condiciones" jsonb NOT NULL,
	"opciones" jsonb NOT NULL,
	"publicada_por" uuid,
	"publicada_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "plan_versiones_numero" UNIQUE("plan_id","numero"),
	CONSTRAINT "plan_versiones_estado" CHECK ("plan_versiones"."estado" in ('borrador', 'vigente', 'retirada'))
);
--> statement-breakpoint
CREATE TABLE "planes" (
	"id" uuid PRIMARY KEY NOT NULL,
	"codigo" text NOT NULL,
	"nombre" text NOT NULL,
	"descripcion" text DEFAULT '' NOT NULL,
	"interno" boolean DEFAULT false NOT NULL,
	"estado" text DEFAULT 'activo' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "planes_codigo_unique" UNIQUE("codigo"),
	CONSTRAINT "planes_estado" CHECK ("planes"."estado" in ('activo', 'archivado'))
);
--> statement-breakpoint
CREATE TABLE "suscripcion_extras" (
	"id" uuid PRIMARY KEY NOT NULL,
	"organizacion_id" uuid NOT NULL,
	"suscripcion_id" uuid NOT NULL,
	"evento_id" uuid,
	"tipo" text NOT NULL,
	"condicion" text,
	"cantidad" integer,
	"origen" text DEFAULT 'pasitos' NOT NULL,
	"motivo" text,
	"creado_por" uuid,
	"anulado_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "suscripcion_extras_tipo" CHECK ("suscripcion_extras"."tipo" in ('eventos', 'limite', 'modulo')),
	CONSTRAINT "suscripcion_extras_origen" CHECK ("suscripcion_extras"."origen" in ('pasitos', 'cortesia')),
	CONSTRAINT "suscripcion_extras_forma" CHECK (("suscripcion_extras"."tipo" = 'eventos') = ("suscripcion_extras"."condicion" is null) and ("suscripcion_extras"."tipo" = 'modulo') = ("suscripcion_extras"."cantidad" is null) and ("suscripcion_extras"."cantidad" is null or "suscripcion_extras"."cantidad" > 0))
);
--> statement-breakpoint
CREATE TABLE "suscripciones" (
	"id" uuid PRIMARY KEY NOT NULL,
	"organizacion_id" uuid NOT NULL,
	"plan_version_id" uuid NOT NULL,
	"inicio_at" timestamp with time zone NOT NULL,
	"fin_at" timestamp with time zone NOT NULL,
	"opcion" text,
	"es_prueba" boolean DEFAULT false NOT NULL,
	"estado" text DEFAULT 'vigente' NOT NULL,
	"ajustes" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"precio_acordado" numeric(12, 2),
	"moneda" text,
	"renueva_a" uuid,
	"creada_por" uuid,
	"motivo" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "suscripciones_estado" CHECK ("suscripciones"."estado" in ('vigente', 'suspendida', 'cancelada')),
	CONSTRAINT "suscripciones_fechas" CHECK ("suscripciones"."fin_at" > "suscripciones"."inicio_at"),
	CONSTRAINT "suscripciones_moneda" CHECK ("suscripciones"."moneda" in ('BOB', 'USD')),
	CONSTRAINT "suscripciones_precio" CHECK (("suscripciones"."precio_acordado" is null) = ("suscripciones"."moneda" is null) and ("suscripciones"."precio_acordado" is null or "suscripciones"."precio_acordado" >= 0))
);
--> statement-breakpoint
ALTER TABLE "evento_condiciones" ADD CONSTRAINT "evento_condiciones_evento_id_eventos_id_fk" FOREIGN KEY ("evento_id") REFERENCES "public"."eventos"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "evento_condiciones" ADD CONSTRAINT "evento_condiciones_organizacion_id_organizaciones_id_fk" FOREIGN KEY ("organizacion_id") REFERENCES "public"."organizaciones"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "evento_condiciones" ADD CONSTRAINT "evento_condiciones_suscripcion_id_suscripciones_id_fk" FOREIGN KEY ("suscripcion_id") REFERENCES "public"."suscripciones"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "plan_versiones" ADD CONSTRAINT "plan_versiones_plan_id_planes_id_fk" FOREIGN KEY ("plan_id") REFERENCES "public"."planes"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "plan_versiones" ADD CONSTRAINT "plan_versiones_publicada_por_usuarios_id_fk" FOREIGN KEY ("publicada_por") REFERENCES "public"."usuarios"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "suscripcion_extras" ADD CONSTRAINT "suscripcion_extras_organizacion_id_organizaciones_id_fk" FOREIGN KEY ("organizacion_id") REFERENCES "public"."organizaciones"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "suscripcion_extras" ADD CONSTRAINT "suscripcion_extras_suscripcion_id_suscripciones_id_fk" FOREIGN KEY ("suscripcion_id") REFERENCES "public"."suscripciones"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "suscripcion_extras" ADD CONSTRAINT "suscripcion_extras_evento_id_eventos_id_fk" FOREIGN KEY ("evento_id") REFERENCES "public"."eventos"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "suscripcion_extras" ADD CONSTRAINT "suscripcion_extras_creado_por_usuarios_id_fk" FOREIGN KEY ("creado_por") REFERENCES "public"."usuarios"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "suscripciones" ADD CONSTRAINT "suscripciones_organizacion_id_organizaciones_id_fk" FOREIGN KEY ("organizacion_id") REFERENCES "public"."organizaciones"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "suscripciones" ADD CONSTRAINT "suscripciones_plan_version_id_plan_versiones_id_fk" FOREIGN KEY ("plan_version_id") REFERENCES "public"."plan_versiones"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "suscripciones" ADD CONSTRAINT "suscripciones_renueva_a_suscripciones_id_fk" FOREIGN KEY ("renueva_a") REFERENCES "public"."suscripciones"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "suscripciones" ADD CONSTRAINT "suscripciones_creada_por_usuarios_id_fk" FOREIGN KEY ("creada_por") REFERENCES "public"."usuarios"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX "evento_condiciones_periodo" ON "evento_condiciones" USING btree ("suscripcion_id","periodo_inicio");
--> statement-breakpoint
CREATE UNIQUE INDEX "plan_versiones_una_vigente" ON "plan_versiones" USING btree ("plan_id") WHERE "plan_versiones"."estado" = 'vigente';
--> statement-breakpoint
CREATE UNIQUE INDEX "plan_versiones_un_borrador" ON "plan_versiones" USING btree ("plan_id") WHERE "plan_versiones"."estado" = 'borrador';
--> statement-breakpoint
CREATE INDEX "suscripcion_extras_suscripcion" ON "suscripcion_extras" USING btree ("suscripcion_id");
--> statement-breakpoint
CREATE INDEX "suscripcion_extras_evento" ON "suscripcion_extras" USING btree ("evento_id");
--> statement-breakpoint
CREATE INDEX "suscripciones_organizacion" ON "suscripciones" USING btree ("organizacion_id","inicio_at");
--> statement-breakpoint
CREATE INDEX "suscripciones_plan_version" ON "suscripciones" USING btree ("plan_version_id");
--> statement-breakpoint
-- Dos suscripciones no canceladas de una organización no se superponen. El fin no se incluye: una
-- puede empezar cuando termina la otra.
ALTER TABLE "suscripciones" ADD CONSTRAINT "suscripciones_sin_superponer"
  EXCLUDE USING gist ("organizacion_id" WITH =, tstzrange("inicio_at", "fin_at") WITH &&)
  WHERE ("estado" <> 'cancelada');
--> statement-breakpoint
-- Una versión publicada no se edita, ni con SQL: se crea otra.
CREATE FUNCTION proteger_version_publicada() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.estado = 'borrador' THEN
    RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
  END IF;
  IF TG_OP = 'DELETE' OR NEW.estado = 'borrador'
     OR (NEW.plan_id, NEW.numero, NEW.condiciones, NEW.opciones)
        IS DISTINCT FROM (OLD.plan_id, OLD.numero, OLD.condiciones, OLD.opciones) THEN
    RAISE EXCEPTION 'Una versión publicada de un plan no se cambia: crea otra';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER version_publicada BEFORE UPDATE OR DELETE ON "plan_versiones"
  FOR EACH ROW EXECUTE FUNCTION proteger_version_publicada();
--> statement-breakpoint
ALTER TABLE "suscripciones" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "suscripciones" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY aislamiento_organizacion ON "suscripciones"
  USING (organizacion_id = nullif(current_setting('app.organizacion_id', true), '')::uuid)
  WITH CHECK (organizacion_id = nullif(current_setting('app.organizacion_id', true), '')::uuid);
--> statement-breakpoint
ALTER TABLE "suscripcion_extras" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "suscripcion_extras" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY aislamiento_organizacion ON "suscripcion_extras"
  USING (organizacion_id = nullif(current_setting('app.organizacion_id', true), '')::uuid)
  WITH CHECK (organizacion_id = nullif(current_setting('app.organizacion_id', true), '')::uuid);
--> statement-breakpoint
ALTER TABLE "evento_condiciones" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "evento_condiciones" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY aislamiento_organizacion ON "evento_condiciones"
  USING (organizacion_id = nullif(current_setting('app.organizacion_id', true), '')::uuid)
  WITH CHECK (organizacion_id = nullif(current_setting('app.organizacion_id', true), '')::uuid);
--> statement-breakpoint
-- La aplicación solo lee: planes, suscripciones y extras se escriben desde la consola.
REVOKE INSERT, UPDATE, DELETE ON "planes", "plan_versiones", "suscripciones", "suscripcion_extras" FROM pasitos_app;
--> statement-breakpoint
-- Al publicar se copian las condiciones; después solo cambia de qué período se descuenta.
REVOKE UPDATE, DELETE ON "evento_condiciones" FROM pasitos_app;
--> statement-breakpoint
GRANT UPDATE ("suscripcion_id", "periodo_inicio", "con_extra") ON "evento_condiciones" TO pasitos_app;
--> statement-breakpoint
-- Nada de esto se borra: se archiva, se cancela o se anula.
REVOKE DELETE ON "planes", "plan_versiones", "suscripciones", "suscripcion_extras", "evento_condiciones" FROM pasitos_sistema;
--> statement-breakpoint
-- Los planes iniciales, SIN precios: el repositorio es público y los carga el administrador
-- principal desde la consola.
INSERT INTO "planes" ("id", "codigo", "nombre", "descripcion", "interno") VALUES
  (gen_random_uuid(), 'comunidad', 'Comunidad', 'Para comunidades aprobadas por Pasitos.', false),
  (gen_random_uuid(), 'programa', 'Programa', 'Para organizaciones que hacen eventos seguido.', false),
  (gen_random_uuid(), 'prueba', 'Prueba', 'Para conocer Pasitos con un evento chico.', false),
  (gen_random_uuid(), 'piloto', 'Piloto', 'Solo para los eventos anteriores a los planes.', true);
--> statement-breakpoint
INSERT INTO "plan_versiones" ("id", "plan_id", "numero", "estado", "condiciones", "opciones", "publicada_at")
SELECT gen_random_uuid(), p.id, 1, 'vigente', v.condiciones::jsonb, v.opciones::jsonb, now()
FROM (VALUES
  ('comunidad',
   '{"eventos":{"cantidad":1,"ventana":"mes"},"borradores":1,"duracionMaximaHoras":24,"asistentesPorEvento":300,"colaboradoresPorEvento":5,"pantallasPorEvento":10,"mesasPorEvento":3,"retosPorEvento":null,"correosPorEvento":null,"modulos":[],"cortesias":1}',
   '[{"codigo":"mensual","nombre":"Mensual","unidad":"meses","cantidad":1,"prueba":false,"precioBob":null,"precioUsd":null},{"codigo":"anual","nombre":"Anual","unidad":"meses","cantidad":12,"prueba":false,"precioBob":null,"precioUsd":null}]'),
  ('programa',
   '{"eventos":{"cantidad":1,"ventana":"mes"},"borradores":3,"duracionMaximaHoras":120,"asistentesPorEvento":500,"colaboradoresPorEvento":10,"pantallasPorEvento":20,"mesasPorEvento":5,"retosPorEvento":null,"correosPorEvento":null,"modulos":["estadisticas_avanzadas","reportes_sponsor","comparar_eventos"],"cortesias":0}',
   '[{"codigo":"mensual","nombre":"Mensual","unidad":"meses","cantidad":1,"prueba":false,"precioBob":null,"precioUsd":null},{"codigo":"anual","nombre":"Anual","unidad":"meses","cantidad":12,"prueba":false,"precioBob":null,"precioUsd":null}]'),
  ('prueba',
   '{"eventos":{"cantidad":1,"ventana":"vigencia"},"borradores":1,"duracionMaximaHoras":24,"asistentesPorEvento":50,"colaboradoresPorEvento":5,"pantallasPorEvento":10,"mesasPorEvento":3,"retosPorEvento":null,"correosPorEvento":null,"modulos":[],"cortesias":1}',
   '[{"codigo":"14-dias","nombre":"14 días","unidad":"dias","cantidad":14,"prueba":true,"precioBob":null,"precioUsd":null}]'),
  ('piloto',
   '{"eventos":{"cantidad":0,"ventana":"vigencia"},"borradores":0,"duracionMaximaHoras":168,"asistentesPorEvento":null,"colaboradoresPorEvento":null,"pantallasPorEvento":null,"mesasPorEvento":null,"retosPorEvento":null,"correosPorEvento":null,"modulos":["estadisticas_avanzadas","reportes_sponsor","comparar_eventos"],"cortesias":0}',
   '[]')
) AS v(codigo, condiciones, opciones)
JOIN "planes" p ON p.codigo = v.codigo;
