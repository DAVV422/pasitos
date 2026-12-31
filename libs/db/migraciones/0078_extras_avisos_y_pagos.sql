-- Extras, avisos, vencimientos y pagos (fase M5, etapa 4).
-- HU-M510: lo que se cobra por un extra, y hasta cuándo vale un módulo dado a un evento.
ALTER TABLE "suscripcion_extras"
	ADD COLUMN "precio_acordado" numeric(12, 2),
	ADD COLUMN "moneda" text,
	ADD COLUMN "acceso_dias" integer,
	ADD COLUMN "acceso_hasta" date,
	ADD CONSTRAINT "suscripcion_extras_moneda" CHECK ("suscripcion_extras"."moneda" in ('BOB', 'USD')),
	ADD CONSTRAINT "suscripcion_extras_precio" CHECK (("suscripcion_extras"."precio_acordado" is null) = ("suscripcion_extras"."moneda" is null) and ("suscripcion_extras"."precio_acordado" is null or "suscripcion_extras"."precio_acordado" >= 0)),
	ADD CONSTRAINT "suscripcion_extras_acceso" CHECK (num_nonnulls("suscripcion_extras"."acceso_dias", "suscripcion_extras"."acceso_hasta") = 0 or (num_nonnulls("suscripcion_extras"."acceso_dias", "suscripcion_extras"."acceso_hasta") = 1 and "suscripcion_extras"."tipo" = 'modulo' and "suscripcion_extras"."evento_id" is not null and coalesce("suscripcion_extras"."acceso_dias" between 1 and 3650, true)));
--> statement-breakpoint
-- El extra queda aunque se borre su borrador: guarda el id del evento, sin exigir que exista.
ALTER TABLE "suscripcion_extras" DROP CONSTRAINT "suscripcion_extras_evento_id_eventos_id_fk";
--> statement-breakpoint
CREATE OR REPLACE FUNCTION borrar_borrador(borrador uuid) RETURNS void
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
  -- HU-M510 §3: sus extras se anulan con él y no vuelven a la suscripción. La fila queda.
  UPDATE suscripcion_extras SET anulado_at = now() WHERE evento_id = borrador AND anulado_at IS NULL;
  DELETE FROM eventos WHERE id = borrador;
END $$;
--> statement-breakpoint
-- HU-M511: lo que el administrador principal configura para toda la plataforma. Una sola fila.
CREATE TABLE "ajustes_plataforma" (
	"id" integer PRIMARY KEY DEFAULT 1 NOT NULL,
	"dias_aviso_vencimiento" integer[] DEFAULT '{7,3,1}' NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ajustes_plataforma_una" CHECK ("ajustes_plataforma"."id" = 1),
	CONSTRAINT "ajustes_plataforma_dias" CHECK (cardinality("ajustes_plataforma"."dias_aviso_vencimiento") between 1 and 5 and 1 <= all("ajustes_plataforma"."dias_aviso_vencimiento") and 60 >= all("ajustes_plataforma"."dias_aviso_vencimiento"))
);
--> statement-breakpoint
INSERT INTO "ajustes_plataforma" ("id") VALUES (1);
--> statement-breakpoint
REVOKE INSERT, UPDATE, DELETE ON "ajustes_plataforma" FROM pasitos_app;
--> statement-breakpoint
-- Cada aviso sale una vez. Con otra fecha de fin, vuelven a contar. `dias` 0 es el de vencimiento.
CREATE TABLE "avisos_suscripcion" (
	"suscripcion_id" uuid NOT NULL REFERENCES "suscripciones"("id"),
	"fin_at" timestamp with time zone NOT NULL,
	"dias" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "avisos_suscripcion_pk" PRIMARY KEY("suscripcion_id","fin_at","dias")
);
--> statement-breakpoint
-- Solo la usa el trabajador.
REVOKE ALL ON "avisos_suscripcion" FROM pasitos_app;
--> statement-breakpoint
-- HU-M512 §2: ya se avisó que no pudo iniciar. Se borra al cambiar el inicio.
ALTER TABLE "eventos" ADD COLUMN "aviso_sin_iniciar_at" timestamp with time zone;
--> statement-breakpoint
-- HU-M509: los pagos que se registran a mano. Solo se agregan filas: anular también es una fila.
CREATE TABLE "pagos_suscripcion" (
	"id" uuid PRIMARY KEY NOT NULL,
	"organizacion_id" uuid NOT NULL REFERENCES "organizaciones"("id"),
	"suscripcion_id" uuid NOT NULL REFERENCES "suscripciones"("id"),
	"extra_id" uuid REFERENCES "suscripcion_extras"("id"),
	"tipo" text NOT NULL,
	"anula_a" uuid REFERENCES "pagos_suscripcion"("id"),
	"monto" numeric(12, 2),
	"moneda" text NOT NULL,
	"metodo" text,
	"pagado_el" date NOT NULL,
	"referencia" text,
	"motivo" text,
	"nota" text,
	"registrado_por" uuid NOT NULL REFERENCES "usuarios"("id"),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "pagos_suscripcion_anula_a_unique" UNIQUE("anula_a"),
	CONSTRAINT "pagos_suscripcion_tipo" CHECK ("pagos_suscripcion"."tipo" in ('pago', 'devolucion', 'saldado', 'anulacion')),
	CONSTRAINT "pagos_suscripcion_anulacion" CHECK (("pagos_suscripcion"."tipo" = 'anulacion') = ("pagos_suscripcion"."anula_a" is not null)),
	CONSTRAINT "pagos_suscripcion_monto" CHECK ("pagos_suscripcion"."monto" > 0 and "pagos_suscripcion"."tipo" <> 'saldado' or "pagos_suscripcion"."monto" is null and "pagos_suscripcion"."tipo" in ('saldado', 'anulacion')),
	CONSTRAINT "pagos_suscripcion_moneda" CHECK ("pagos_suscripcion"."moneda" in ('BOB', 'USD')),
	CONSTRAINT "pagos_suscripcion_metodo" CHECK (("pagos_suscripcion"."metodo" is null) = ("pagos_suscripcion"."tipo" in ('saldado', 'anulacion')) and ("pagos_suscripcion"."metodo" is null or "pagos_suscripcion"."metodo" in ('qr_bancario', 'transferencia', 'efectivo', 'usdc', 'otro'))),
	CONSTRAINT "pagos_suscripcion_motivo" CHECK ("pagos_suscripcion"."motivo" is not null or "pagos_suscripcion"."tipo" = 'pago')
);
--> statement-breakpoint
CREATE INDEX "pagos_suscripcion_suscripcion" ON "pagos_suscripcion" USING btree ("suscripcion_id");
--> statement-breakpoint
CREATE INDEX "pagos_suscripcion_extra" ON "pagos_suscripcion" USING btree ("extra_id");
--> statement-breakpoint
CREATE INDEX "pagos_suscripcion_fecha" ON "pagos_suscripcion" USING btree ("pagado_el","id");
--> statement-breakpoint
ALTER TABLE "pagos_suscripcion" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "pagos_suscripcion" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY aislamiento_organizacion ON "pagos_suscripcion"
  USING (organizacion_id = nullif(current_setting('app.organizacion_id', true), '')::uuid)
  WITH CHECK (organizacion_id = nullif(current_setting('app.organizacion_id', true), '')::uuid);
--> statement-breakpoint
CREATE TRIGGER solo_agregar BEFORE UPDATE OR DELETE ON "pagos_suscripcion" FOR EACH ROW EXECUTE FUNCTION rechazar_cambios();
--> statement-breakpoint
REVOKE UPDATE, DELETE ON "pagos_suscripcion" FROM pasitos_app, pasitos_sistema;
--> statement-breakpoint
-- El dueño los lee en *Mi plan*; se registran desde la consola.
REVOKE INSERT ON "pagos_suscripcion" FROM pasitos_app;
