-- HU-M403: el código para escribir, debajo del QR. Apagado salvo que se pida en el reto.
ALTER TABLE "retos" ADD COLUMN "codigo_corto" boolean DEFAULT false NOT NULL;--> statement-breakpoint
-- El secreto con el que el servidor calcula los códigos de la pantalla, cifrado.
ALTER TABLE "pantallas" ADD COLUMN "codigo_secreto_cifrado" bytea;--> statement-breakpoint
ALTER TABLE "escaneos" DROP CONSTRAINT "escaneos_metodo";--> statement-breakpoint
ALTER TABLE "escaneos" ADD CONSTRAINT "escaneos_metodo" CHECK ("escaneos"."metodo" in ('qr', 'codigo_corto'));
