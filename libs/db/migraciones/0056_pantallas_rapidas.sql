-- T-M202: el organizador decide si cambiar de reto en la pantalla pide el PIN. Por defecto sí: un
-- evento que no toca la configuración se comporta como antes.
ALTER TABLE "eventos" ADD COLUMN "pin_cambio_reto" boolean DEFAULT true NOT NULL;--> statement-breakpoint
-- HU-M207: una pantalla abierta desde otra es su pestaña.
ALTER TABLE "pantallas" ADD COLUMN "pantalla_madre_id" uuid;--> statement-breakpoint
ALTER TABLE "pantallas" ADD CONSTRAINT "pantallas_pantalla_madre_id_pantallas_id_fk" FOREIGN KEY ("pantalla_madre_id") REFERENCES "public"."pantallas"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "pantallas_madre" ON "pantallas" USING btree ("pantalla_madre_id") WHERE "pantalla_madre_id" is not null;
