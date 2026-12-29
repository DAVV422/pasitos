-- T-M415: el contrato guarda dos huellas más, la ficha de los retos y la de los reportes.
ALTER TABLE transacciones_stellar DROP CONSTRAINT transacciones_stellar_operacion;
--> statement-breakpoint
ALTER TABLE transacciones_stellar ADD CONSTRAINT transacciones_stellar_operacion CHECK (operacion IN ('upload_wasm', 'deploy', 'add_retos', 'raise_tope', 'add_pantallas', 'set_ficha', 'anchor', 'close', 'extend_ttl'));
--> statement-breakpoint
-- T-M416: qué es cada reto y de quién, en cada versión que se selló.
CREATE TABLE fichas_retos (
  id uuid PRIMARY KEY,
  organizacion_id uuid NOT NULL REFERENCES organizaciones(id),
  evento_id uuid NOT NULL REFERENCES eventos(id),
  version integer NOT NULL,
  raiz bytea NOT NULL,
  hojas jsonb NOT NULL,
  tx_hash text,
  sellada_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT fichas_retos_version UNIQUE (evento_id, version),
  CONSTRAINT fichas_retos_raiz CHECK (octet_length(raiz) = 32)
);
--> statement-breakpoint
-- T-M417: los reportes como estaban al cerrar. La raíz de todos va en el cierre del contrato.
CREATE TABLE reportes_sellados (
  id uuid PRIMARY KEY,
  organizacion_id uuid NOT NULL REFERENCES organizaciones(id),
  evento_id uuid NOT NULL REFERENCES eventos(id),
  sponsor_id uuid REFERENCES sponsors(id),
  datos jsonb NOT NULL,
  sal text NOT NULL,
  prueba jsonb NOT NULL,
  raiz bytea NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT reportes_sellados_unico UNIQUE NULLS NOT DISTINCT (evento_id, sponsor_id, raiz),
  CONSTRAINT reportes_sellados_raiz CHECK (octet_length(raiz) = 32)
);
--> statement-breakpoint
ALTER TABLE fichas_retos ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE fichas_retos FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY aislamiento_organizacion ON fichas_retos
  USING (organizacion_id = nullif(current_setting('app.organizacion_id', true), '')::uuid)
  WITH CHECK (organizacion_id = nullif(current_setting('app.organizacion_id', true), '')::uuid);
--> statement-breakpoint
CREATE TRIGGER solo_agregar BEFORE UPDATE OR DELETE ON fichas_retos
  FOR EACH ROW EXECUTE FUNCTION rechazar_cambios();
--> statement-breakpoint
REVOKE UPDATE, DELETE ON fichas_retos FROM pasitos_app, pasitos_sistema;
--> statement-breakpoint
ALTER TABLE reportes_sellados ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE reportes_sellados FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY aislamiento_organizacion ON reportes_sellados
  USING (organizacion_id = nullif(current_setting('app.organizacion_id', true), '')::uuid)
  WITH CHECK (organizacion_id = nullif(current_setting('app.organizacion_id', true), '')::uuid);
--> statement-breakpoint
CREATE TRIGGER solo_agregar BEFORE UPDATE OR DELETE ON reportes_sellados
  FOR EACH ROW EXECUTE FUNCTION rechazar_cambios();
--> statement-breakpoint
REVOKE UPDATE, DELETE ON reportes_sellados FROM pasitos_app, pasitos_sistema;
