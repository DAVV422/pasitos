-- Límites según la suscripción (fase M5, etapa 3).
-- La bitácora y los accesos de Pasitos quedan aunque se borre un borrador (HU-M506 §1): guardan el
-- id del evento, sin exigir que exista.
ALTER TABLE "bitacora" DROP CONSTRAINT "bitacora_evento_id_eventos_id_fk";
--> statement-breakpoint
ALTER TABLE "accesos_pasitos" DROP CONSTRAINT "accesos_pasitos_evento_id_eventos_id_fk";
--> statement-breakpoint
-- HU-M507 §3.
ALTER TABLE "evento_condiciones" ADD COLUMN "aviso_asistentes_at" timestamp with time zone;
--> statement-breakpoint
-- HU-M508 §3: los pedidos desde *Mi plan* llegan a la bandeja de contactos, que es global. La
-- organización va aparte, con RLS.
CREATE TABLE "pedidos_plan" (
	"mensaje_id" uuid PRIMARY KEY NOT NULL REFERENCES "mensajes_contacto"("id") ON DELETE cascade,
	"organizacion_id" uuid NOT NULL REFERENCES "organizaciones"("id"),
	"pedido" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "pedidos_plan_pedido" CHECK ("pedidos_plan"."pedido" in ('renovar', 'ampliar', 'evento_extra', 'otro'))
);
--> statement-breakpoint
CREATE INDEX "pedidos_plan_organizacion" ON "pedidos_plan" USING btree ("organizacion_id","created_at");
--> statement-breakpoint
ALTER TABLE "pedidos_plan" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "pedidos_plan" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY aislamiento_organizacion ON "pedidos_plan"
  USING (organizacion_id = nullif(current_setting('app.organizacion_id', true), '')::uuid)
  WITH CHECK (organizacion_id = nullif(current_setting('app.organizacion_id', true), '')::uuid);
--> statement-breakpoint
REVOKE UPDATE, DELETE ON "pedidos_plan" FROM pasitos_app;
--> statement-breakpoint
-- Borrar un borrador con todo lo que tiene. Corre como el dueño de las tablas, que también está
-- sujeto a RLS: solo borra en la organización puesta en `app.organizacion_id`. No toca el libro, la
-- bitácora ni Stellar: con alguna fila ahí, la base lo rechaza entero.
CREATE FUNCTION borrar_borrador(borrador uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  PERFORM 1 FROM eventos WHERE id = borrador AND estado = 'borrador' FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Solo se borra un evento en borrador';
  END IF;
  DELETE FROM reto_persona_escaneos WHERE evento_id = borrador;
  DELETE FROM conexiones WHERE evento_id = borrador;
  DELETE FROM solicitudes_conexion WHERE evento_id = borrador;
  DELETE FROM respuestas_cuestionario WHERE intento_id IN (SELECT id FROM intentos_cuestionario WHERE evento_id = borrador);
  DELETE FROM intentos_cuestionario WHERE evento_id = borrador;
  DELETE FROM desbloqueos WHERE evento_id = borrador;
  DELETE FROM escaneos WHERE evento_id = borrador;
  DELETE FROM envios_foto WHERE evento_id = borrador;
  DELETE FROM canje_items WHERE canje_id IN (SELECT id FROM canjes WHERE evento_id = borrador);
  DELETE FROM canjes WHERE evento_id = borrador;
  DELETE FROM check_ins WHERE evento_id = borrador;
  DELETE FROM alertas WHERE evento_id = borrador;
  DELETE FROM registros_tecnicos WHERE evento_id = borrador;
  DELETE FROM vinculaciones WHERE evento_id = borrador;
  DELETE FROM qr_emitidos WHERE evento_id = borrador;
  DELETE FROM reto_responsables WHERE evento_id = borrador;
  DELETE FROM miembro_terminales WHERE miembro_evento_id IN (SELECT id FROM miembros_evento WHERE evento_id = borrador);
  -- Los correos en cola no salen; los enlaces ya enviados dejan de servir.
  UPDATE envios_correo SET estado = 'cancelado', updated_at = now()
    WHERE estado = 'en_cola' AND ref_id IN (
      SELECT id FROM invitaciones WHERE evento_id = borrador
      UNION ALL SELECT id FROM miembros_evento WHERE evento_id = borrador);
  DELETE FROM tokens WHERE evento_id = borrador
    OR ref_id IN (SELECT id FROM miembros_evento WHERE evento_id = borrador);
  DELETE FROM invitaciones WHERE evento_id = borrador;
  DELETE FROM saldos WHERE evento_id = borrador;
  DELETE FROM asistente_grupos WHERE evento_id = borrador;
  DELETE FROM operaciones WHERE evento_id = borrador;
  DELETE FROM dispositivos WHERE evento_id = borrador;
  DELETE FROM personas_evento WHERE evento_id = borrador;
  DELETE FROM actividades WHERE evento_id = borrador;
  DELETE FROM premios WHERE evento_id = borrador;
  DELETE FROM asistentes WHERE evento_id = borrador;
  DELETE FROM qr_registro WHERE evento_id = borrador;
  DELETE FROM ruta_retos WHERE reto_id IN (SELECT id FROM retos WHERE evento_id = borrador);
  DELETE FROM pantallas WHERE evento_id = borrador;
  DELETE FROM miembros_evento WHERE evento_id = borrador;
  DELETE FROM mesas WHERE evento_id = borrador;
  UPDATE eventos SET reto_verificacion_id = NULL WHERE id = borrador;
  DELETE FROM retos WHERE evento_id = borrador;
  DELETE FROM grupos WHERE evento_id = borrador;
  DELETE FROM reportes_sponsor WHERE evento_id = borrador;
  DELETE FROM reportes WHERE evento_id = borrador;
  DELETE FROM sponsors WHERE evento_id = borrador;
  DELETE FROM preguntas_frecuentes WHERE evento_id = borrador;
  DELETE FROM lugares WHERE evento_id = borrador;
  DELETE FROM archivos WHERE evento_id = borrador;
  DELETE FROM outbox WHERE evento_id = borrador;
  DELETE FROM eventos WHERE id = borrador;
END $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION borrar_borrador(uuid) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION borrar_borrador(uuid) TO pasitos_app;
