-- Si el evento pide el correo al registrarse: no, opcional (como hasta ahora) u obligatorio.
ALTER TABLE "eventos" ADD COLUMN "pedir_correo" text DEFAULT 'opcional' NOT NULL;--> statement-breakpoint
ALTER TABLE "eventos" ADD CONSTRAINT "eventos_pedir_correo" CHECK ("eventos"."pedir_correo" in ('no', 'opcional', 'obligatorio'));
