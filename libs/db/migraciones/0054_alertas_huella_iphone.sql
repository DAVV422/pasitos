-- iPhone e iPad ya no tienen huella (getCamposHuella): todos los del mismo tamaño daban la misma y
-- las alertas A1 y A9 juntaban a personas distintas. Se descartan las que siguen sin cerrar y se
-- borra la huella guardada de esos dispositivos. "modelo" es lo que ve el equipo: "iPhone · Safari"
-- o "Safari en iPhone". Las tablas tienen RLS forzada: se recorre cada organización.
DO $$
DECLARE
  organizacion uuid;
BEGIN
  FOR organizacion IN SELECT id FROM organizaciones LOOP
    PERFORM set_config('app.organizacion_id', organizacion::text, true);
    UPDATE alertas AS a
      SET estado = 'descartada',
          resolucion = 'descartar',
          nota = 'Descartada sola: la huella de iPhone no distingue un celular de otro.',
          resuelta_at = now()
      FROM dispositivos AS d
      WHERE d.id = a.dispositivo_id
        AND a.tipo IN ('A1', 'A9')
        AND a.estado IN ('abierta', 'atendiendo', 'derivada')
        AND d.modelo LIKE '%iPhone%';
    UPDATE dispositivos
      SET huella = NULL
      WHERE huella IS NOT NULL AND modelo LIKE '%iPhone%';
  END LOOP;
  PERFORM set_config('app.organizacion_id', '', true);
END $$;
