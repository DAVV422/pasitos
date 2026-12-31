-- Módulos por plan en los reportes y desbloqueos (fase M5, etapa 5: HU-M513 y HU-M514).
-- Qué suma el enlace público al reporte simple. Nulo: un reporte de antes, que muestra todo.
ALTER TABLE "reportes"
	ADD COLUMN "secciones_publicas" text[],
	ADD CONSTRAINT "reportes_secciones_publicas" CHECK ("reportes"."secciones_publicas" <@ array['horas', 'embudo', 'lugares', 'grupos']);
--> statement-breakpoint
-- El reporte se sella por partes. Nulo: el de un sponsor, o uno de antes, en una sola pieza.
ALTER TABLE "reportes_sellados"
	ADD COLUMN "seccion" text,
	ADD CONSTRAINT "reportes_sellados_seccion" CHECK ("reportes_sellados"."seccion" is null or ("reportes_sellados"."seccion" in ('simple', 'horas', 'embudo', 'lugares', 'grupos') and "reportes_sellados"."sponsor_id" is null)),
	DROP CONSTRAINT "reportes_sellados_unico",
	ADD CONSTRAINT "reportes_sellados_unico" UNIQUE NULLS NOT DISTINCT("evento_id","sponsor_id","seccion","raiz");
--> statement-breakpoint
-- Cuántos días antes se avisa que termina el acceso a los módulos de un evento.
ALTER TABLE "ajustes_plataforma"
	ADD COLUMN "dias_aviso_modulos" integer DEFAULT 7 NOT NULL,
	ADD CONSTRAINT "ajustes_plataforma_dias_modulos" CHECK ("ajustes_plataforma"."dias_aviso_modulos" between 1 and 60);
--> statement-breakpoint
-- Ese aviso sale una vez por fecha de fin. Solo la usa el trabajador.
CREATE TABLE "avisos_acceso" (
	"evento_id" uuid NOT NULL REFERENCES "eventos"("id"),
	"fin_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "avisos_acceso_pk" PRIMARY KEY("evento_id","fin_at")
);
--> statement-breakpoint
REVOKE ALL ON "avisos_acceso" FROM pasitos_app;
--> statement-breakpoint
ALTER TABLE "pedidos_plan"
	ADD COLUMN "evento_id" uuid REFERENCES "eventos"("id"),
	DROP CONSTRAINT "pedidos_plan_pedido",
	ADD CONSTRAINT "pedidos_plan_pedido" CHECK ("pedidos_plan"."pedido" in ('renovar', 'ampliar', 'evento_extra', 'desbloquear_evento', 'otro')),
	ADD CONSTRAINT "pedidos_plan_evento" CHECK (("pedidos_plan"."evento_id" is not null) = ("pedidos_plan"."pedido" = 'desbloquear_evento'));
--> statement-breakpoint
-- HU-M514 §3: la única forma en que el dueño suma un extra. Toma el candado de la suscripción
-- (`lockSuscripcion`), valida el cupo y guarda los dos módulos. Corre como el dueño de las tablas,
-- que también está sujeto a RLS: solo ve la organización puesta en `app.organizacion_id`.
CREATE FUNCTION usar_cortesia(p_evento uuid, p_usuario uuid, p_ahora timestamptz, p_ids uuid[]) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_organizacion uuid;
  v_suscripcion uuid;
  v_cortesias integer;
  v_dias integer;
BEGIN
  SELECT organizacion_id INTO v_organizacion FROM eventos
   WHERE id = p_evento AND estado = 'cerrado' AND tipo = 'real' FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Solo se desbloquea un evento real y cerrado';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('suscripcion:' || v_organizacion::text, 0));
  SELECT s.id, coalesce((s.ajustes ->> 'cortesias')::int, (v.condiciones ->> 'cortesias')::int, 0)
    INTO v_suscripcion, v_cortesias
    FROM suscripciones s JOIN plan_versiones v ON v.id = s.plan_version_id
   WHERE s.organizacion_id = v_organizacion AND s.estado = 'vigente'
     AND s.inicio_at <= p_ahora AND s.fin_at > p_ahora;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'La organización no tiene una suscripción activa';
  END IF;
  -- Uno anulado también cuenta: la cortesía no se devuelve.
  IF (SELECT count(DISTINCT evento_id) FROM suscripcion_extras
       WHERE suscripcion_id = v_suscripcion AND origen = 'cortesia') >= v_cortesias THEN
    RAISE EXCEPTION 'No quedan desbloqueos de cortesía' USING ERRCODE = 'PA001';
  END IF;
  SELECT (condiciones ->> 'modulosDias')::int INTO v_dias
    FROM evento_condiciones WHERE evento_id = p_evento;
  INSERT INTO suscripcion_extras
    (id, organizacion_id, suscripcion_id, evento_id, tipo, condicion, acceso_dias, origen, motivo, creado_por, created_at)
  VALUES
    (p_ids[1], v_organizacion, v_suscripcion, p_evento, 'modulo', 'estadisticas_avanzadas', v_dias, 'cortesia', 'Cortesía del plan', p_usuario, p_ahora),
    (p_ids[2], v_organizacion, v_suscripcion, p_evento, 'modulo', 'reportes_sponsor', v_dias, 'cortesia', 'Cortesía del plan', p_usuario, p_ahora);
END $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION usar_cortesia(uuid, uuid, timestamptz, uuid[]) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION usar_cortesia(uuid, uuid, timestamptz, uuid[]) TO pasitos_app;
