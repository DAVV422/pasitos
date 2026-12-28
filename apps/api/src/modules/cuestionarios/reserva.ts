import { sql } from 'drizzle-orm';
import { retos } from '@pasitos/db';
import { MINIMO_ANONIMA } from '@pasitos/dominio';

/**
 * HU-M409: una encuesta anónima con menos de 5 respuestas no dice a quién se le dieron sus puntos.
 * Va en toda consulta del panel que una un reto con una persona; la tabla `retos` tiene que estar
 * en la consulta. La persona la ve siempre en su app.
 */
export const RETO_RESERVADO = sql<boolean>`(${retos.anonima} and (
  select count(*) from intentos_cuestionario respondida
  where respondida.reto_id = ${retos.id} and respondida.estado = 'enviado'
    and respondida.asistente_id is not null
) < ${sql.raw(String(MINIMO_ANONIMA))})`;
