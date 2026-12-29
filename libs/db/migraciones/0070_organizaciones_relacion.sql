-- HU-M422: la relación de cada organización con el evento. Las de hoy quedan como sponsor.
ALTER TABLE "sponsors" ADD COLUMN "relacion" text DEFAULT 'sponsor' NOT NULL;--> statement-breakpoint
ALTER TABLE "sponsors" ADD COLUMN "etiqueta" text;--> statement-breakpoint
ALTER TABLE "sponsors" ADD CONSTRAINT "sponsors_relacion" CHECK ("sponsors"."relacion" in ('sponsor', 'financiador', 'coorganiza', 'aliado', 'apoyo', 'comunidad', 'medio', 'proveedor'));--> statement-breakpoint
ALTER TABLE "sponsors" ADD CONSTRAINT "sponsors_etiqueta" CHECK ("sponsors"."etiqueta" is null or char_length("sponsors"."etiqueta") between 1 and 40);
