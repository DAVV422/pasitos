-- HU-M501: buscar cuentas por parte del nombre o del correo, sin tildes ni mayúsculas, y ordenarlas
-- por nombre.
CREATE INDEX "usuarios_nombre_trgm" ON "usuarios" USING gin (pasitos_normalizar("nombre") gin_trgm_ops);
--> statement-breakpoint
CREATE INDEX "usuarios_email_trgm" ON "usuarios" USING gin (pasitos_normalizar("email"::text) gin_trgm_ops);
--> statement-breakpoint
CREATE INDEX "usuarios_orden_nombre" ON "usuarios" USING btree (pasitos_normalizar("nombre"), "id");
--> statement-breakpoint
-- HU-M502: lo que Pasitos hizo con una cuenta, sin recorrer toda la bitácora.
CREATE INDEX "bitacora_usuario" ON "bitacora" USING btree ("objeto_id", "id" DESC) WHERE "objeto_tipo" = 'usuario';
