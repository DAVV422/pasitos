-- HU-M516: el acceso de lectura de Pasitos al evento de un cliente. Dura 8 horas.
CREATE TABLE "accesos_pasitos" (
	"id" uuid PRIMARY KEY NOT NULL,
	"usuario_id" uuid NOT NULL,
	"evento_id" uuid NOT NULL,
	"motivo" text NOT NULL,
	"vence_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "accesos_pasitos" ADD CONSTRAINT "accesos_pasitos_usuario_id_usuarios_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuarios"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "accesos_pasitos" ADD CONSTRAINT "accesos_pasitos_evento_id_eventos_id_fk" FOREIGN KEY ("evento_id") REFERENCES "public"."eventos"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX "accesos_pasitos_vigente" ON "accesos_pasitos" USING btree ("usuario_id", "evento_id", "vence_at" DESC);
--> statement-breakpoint
-- Global, sin RLS: solo la usa la conexión de sistema (la consola y el guard).
REVOKE ALL ON "accesos_pasitos" FROM pasitos_app;
