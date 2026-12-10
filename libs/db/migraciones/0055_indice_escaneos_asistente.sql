-- HU-M201: la A5 busca en cada escaneo los aceptados de la persona en los últimos 10 s. El índice
-- por asistente pasa a llevar también la fecha, para que esa consulta no recorra todo su historial.
DROP INDEX IF EXISTS "escaneos_asistente";--> statement-breakpoint
CREATE INDEX "escaneos_asistente" ON "escaneos" USING btree ("asistente_id","created_at");
