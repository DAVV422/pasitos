-- T-M411 y HU-M428: la creación y el cierre del contrato de un evento, para enlazarlos en su reporte.
-- SECURITY DEFINER porque pasitos_app no lee transacciones_stellar. Devuelve solo lo que ya es público en
-- la red (hash y hora), sin comisiones ni recursos, y solo de las que entraron.
CREATE FUNCTION transacciones_de_contrato(p_evento_id uuid)
  RETURNS TABLE (operacion text, tx_hash text, fecha timestamptz)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT t.operacion, t.tx_hash, t.resuelta_at
    FROM transacciones_stellar t
   WHERE t.evento_id = p_evento_id
     AND t.operacion IN ('deploy', 'close')
     AND t.resultado = 'incluida'
   ORDER BY t.created_at
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION transacciones_de_contrato(uuid) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION transacciones_de_contrato(uuid) TO pasitos_app, pasitos_sistema;
