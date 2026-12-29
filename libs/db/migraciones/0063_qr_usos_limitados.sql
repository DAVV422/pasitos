-- HU-M402: cuántas personas entran por tanda (una época de la pantalla).
ALTER TABLE "retos" ADD COLUMN "usos_limite" integer;--> statement-breakpoint
ALTER TABLE "retos" ADD CONSTRAINT "retos_usos_limite" CHECK ("retos"."usos_limite" is null or "retos"."usos_limite" between 1 and 1000);--> statement-breakpoint
ALTER TABLE "retos" ADD CONSTRAINT "retos_usos_limite_modo" CHECK ("retos"."modo_qr" <> 'usos_limitados' or "retos"."usos_limite" is not null);--> statement-breakpoint
ALTER TABLE "escaneos" DROP CONSTRAINT "escaneos_resultado";--> statement-breakpoint
ALTER TABLE "escaneos" ADD CONSTRAINT "escaneos_resultado" CHECK ("escaneos"."resultado" in ('aceptado', 'firma_invalida', 'evento_no_activo', 'vencido', 'ya_usado', 'fuera_de_horario', 'solo_para_grupo', 'sin_check_in', 'ya_completado', 'agotado', 'tanda_llena', 'dispositivo_anulado', 'error'));--> statement-breakpoint
-- Para contar la tanda dentro del reclamo sin recorrer los escaneos del evento.
CREATE INDEX "escaneos_tanda" ON "escaneos" USING btree ("pantalla_id","reto_id","qr_epoca") WHERE "escaneos"."resultado" = 'aceptado';
