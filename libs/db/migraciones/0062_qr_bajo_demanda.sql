-- HU-M401: el QR que el operador muestra cuando alguien se lo ganó. El nonce lo crea el servidor,
-- con su vencimiento y el reto que tenía la pantalla en ese momento.
ALTER TABLE "pantallas" ADD COLUMN "demanda_nonce" text;--> statement-breakpoint
ALTER TABLE "pantallas" ADD COLUMN "demanda_reto_id" uuid;--> statement-breakpoint
ALTER TABLE "pantallas" ADD COLUMN "demanda_vence_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "pantallas" ADD CONSTRAINT "pantallas_demanda_reto_id_retos_id_fk" FOREIGN KEY ("demanda_reto_id") REFERENCES "public"."retos"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "qr_emitidos" DROP CONSTRAINT "qr_emitidos_modo";--> statement-breakpoint
ALTER TABLE "qr_emitidos" ADD CONSTRAINT "qr_emitidos_modo" CHECK ("qr_emitidos"."modo" in ('por_tiempo', 'un_uso', 'bajo_demanda', 'usos_limitados'));
