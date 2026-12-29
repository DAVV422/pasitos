-- T-M403: el tipo *ruta*, un reto que se cumple solo cuando la persona cumple otros.
ALTER TABLE "retos" DROP CONSTRAINT "retos_tipo";--> statement-breakpoint
ALTER TABLE "retos" ADD CONSTRAINT "retos_tipo" CHECK ("retos"."tipo" in ('qr', 'otorgado', 'encuesta', 'verificacion_ci', 'foto', 'ruta'));--> statement-breakpoint
ALTER TABLE "retos" ADD COLUMN "regla_ruta" text;--> statement-breakpoint
ALTER TABLE "retos" ADD COLUMN "minimo_ruta" integer;--> statement-breakpoint
ALTER TABLE "retos" ADD COLUMN "en_orden" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "retos" ADD COLUMN "filtro_ruta" jsonb;--> statement-breakpoint
-- HU-M404: un reto de una búsqueda del tesoro. No se ve hasta que la persona lo descubre.
ALTER TABLE "retos" ADD COLUMN "oculto" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "retos" ADD CONSTRAINT "retos_regla_ruta" CHECK (("retos"."tipo" = 'ruta') = ("retos"."regla_ruta" is not null) and ("retos"."regla_ruta" is null or "retos"."regla_ruta" in ('seleccion', 'todos', 'cualquiera')));--> statement-breakpoint
ALTER TABLE "retos" ADD CONSTRAINT "retos_minimo_ruta" CHECK ("retos"."minimo_ruta" is null or "retos"."minimo_ruta" between 1 and 50);--> statement-breakpoint
ALTER TABLE "retos" ADD CONSTRAINT "retos_en_orden" CHECK (not "retos"."en_orden" or ("retos"."regla_ruta" = 'seleccion' and "retos"."minimo_ruta" is null));--> statement-breakpoint
ALTER TABLE "retos" ADD CONSTRAINT "retos_oculto" CHECK (not "retos"."oculto" or "retos"."tipo" <> 'ruta');--> statement-breakpoint
-- El libro pregunta en cada reclamo si el evento tiene alguna ruta activa.
CREATE INDEX "retos_rutas_activas" ON "retos" USING btree ("evento_id") WHERE "retos"."tipo" = 'ruta' and "retos"."estado" = 'activo';--> statement-breakpoint
CREATE TABLE "ruta_retos" (
	"organizacion_id" uuid NOT NULL,
	"ruta_id" uuid NOT NULL,
	"reto_id" uuid NOT NULL,
	"obligatorio" boolean DEFAULT false NOT NULL,
	"orden" integer NOT NULL,
	CONSTRAINT "ruta_retos_ruta_id_reto_id_pk" PRIMARY KEY("ruta_id","reto_id"),
	CONSTRAINT "ruta_retos_otra" CHECK ("ruta_retos"."ruta_id" <> "ruta_retos"."reto_id")
);
--> statement-breakpoint
ALTER TABLE "ruta_retos" ADD CONSTRAINT "ruta_retos_organizacion_id_organizaciones_id_fk" FOREIGN KEY ("organizacion_id") REFERENCES "public"."organizaciones"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ruta_retos" ADD CONSTRAINT "ruta_retos_ruta_id_retos_id_fk" FOREIGN KEY ("ruta_id") REFERENCES "public"."retos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ruta_retos" ADD CONSTRAINT "ruta_retos_reto_id_retos_id_fk" FOREIGN KEY ("reto_id") REFERENCES "public"."retos"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ruta_retos_reto" ON "ruta_retos" USING btree ("reto_id");--> statement-breakpoint
ALTER TABLE "ruta_retos" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "ruta_retos" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY aislamiento_organizacion ON "ruta_retos"
  USING (organizacion_id = nullif(current_setting('app.organizacion_id', true), '')::uuid)
  WITH CHECK (organizacion_id = nullif(current_setting('app.organizacion_id', true), '')::uuid);--> statement-breakpoint
-- HU-M406: una ruta dada por cumplida a mano queda en el libro con 0 puntos.
ALTER TABLE "movimientos" DROP CONSTRAINT "movimientos_signo";--> statement-breakpoint
ALTER TABLE "movimientos" ADD CONSTRAINT "movimientos_signo" CHECK (("movimientos"."tipo" = 'checkin' and "movimientos"."puntos" >= 0)
        or ("movimientos"."tipo" = 'reto' and "movimientos"."puntos" >= 0)
        or ("movimientos"."tipo" = 'canje' and "movimientos"."puntos" <= 0)
        or ("movimientos"."tipo" = 'vencimiento' and "movimientos"."puntos" < 0)
        or ("movimientos"."tipo" = 'ajuste' and "movimientos"."puntos" <> 0)
        or "movimientos"."tipo" = 'anulacion');
