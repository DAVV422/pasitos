import { sql } from 'drizzle-orm';
import type { Db, Tx } from '../cliente';

/**
 * El plan *Desarrollo*, para las semillas y las pruebas (T-M502 §3): sin límites y sin vencimiento
 * cercano. **No existe en producción**, y no es el plan *Prueba* que se les da a los clientes.
 * Idempotente. SQL directo para que las pruebas de punta a punta usen lo mismo (`SQL_PLAN_DESARROLLO`).
 */
export async function assignPlanDesarrollo(db: Db | Tx, organizacionId: string): Promise<void> {
  const [plan, version, suscripcion] = SQL_PLAN_DESARROLLO;
  await db.execute(sql.raw(plan));
  await db.execute(sql.raw(version));
  await db.execute(sql.raw(suscripcion(organizacionId)));
}

const UUID = /^[0-9a-f-]{36}$/i;

export const SQL_PLAN_DESARROLLO = [
  `insert into planes (id, codigo, nombre, descripcion, interno)
   values (gen_random_uuid(), 'desarrollo', 'Desarrollo', 'Solo para semillas y pruebas.', true)
   on conflict (codigo) do nothing`,
  `insert into plan_versiones (id, plan_id, numero, estado, condiciones, opciones, publicada_at)
   select gen_random_uuid(), id, 1, 'vigente',
          '{"eventos":{"cantidad":null,"ventana":"vigencia"},"borradores":null,"duracionMaximaHoras":168,"asistentesPorEvento":null,"colaboradoresPorEvento":null,"pantallasPorEvento":null,"mesasPorEvento":null,"retosPorEvento":null,"correosPorEvento":null,"modulos":["estadisticas_avanzadas","reportes_sponsor","comparar_eventos"],"cortesias":0}',
          '[]', now()
     from planes where codigo = 'desarrollo'
   on conflict (plan_id, numero) do nothing`,
  (organizacionId: string) => {
    if (!UUID.test(organizacionId)) {
      throw new Error('organizacionId inválido');
    }
    return `insert into suscripciones (id, organizacion_id, plan_version_id, inicio_at, fin_at, motivo)
     select gen_random_uuid(), '${organizacionId}', v.id, '2020-01-01T04:00:00Z', '2100-01-01T04:00:00Z', 'Datos de prueba'
       from plan_versiones v join planes p on p.id = v.plan_id
      where p.codigo = 'desarrollo' and v.estado = 'vigente'
        and not exists (select 1 from suscripciones s
                         where s.organizacion_id = '${organizacionId}' and s.estado <> 'cancelada')`;
  },
] as const;
