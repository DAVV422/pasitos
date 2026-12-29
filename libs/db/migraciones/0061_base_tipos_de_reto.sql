-- T-M402: hasta qué tope conoce la red a cada reto. Nulo = nunca entró en el contrato del evento.
-- Sirve para no dar puntos que el contrato después rechaza (detendría el sellado del evento).
ALTER TABLE "retos" ADD COLUMN "tope_en_stellar" integer;--> statement-breakpoint
-- Los que ya están registrados, con su tope. También los que ya dieron puntos en un evento con
-- contrato: estaban esperando que suba su tope, no entrar por primera vez.
UPDATE "retos" r SET "tope_en_stellar" = r."tope_total"
  FROM "eventos" e
 WHERE e."id" = r."evento_id" AND e."contrato_id" IS NOT NULL
   AND (r."registrado_en_stellar_at" IS NOT NULL OR r."entregados" > 0);--> statement-breakpoint
-- T-M402: qué hizo cada escaneo. Hoy, todos dan puntos; los tipos nuevos suman los demás.
ALTER TABLE "escaneos" ADD COLUMN "accion" text DEFAULT 'puntos' NOT NULL;--> statement-breakpoint
ALTER TABLE "escaneos" ADD CONSTRAINT "escaneos_accion" CHECK ("escaneos"."accion" in ('puntos', 'desbloqueo', 'entrada', 'marca', 'salida'));
