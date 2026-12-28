import { sql, type SQL } from 'drizzle-orm';
import type { DatosReporte, RetoReporte } from '@pasitos/dominio';
import type { DetalleLotes, ManifiestoVerificacion } from '@pasitos/verificacion';
import { getStellarReporte, type ConsultaReporte } from './reporte';

export interface OpcionesManifiesto {
  readonly red: 'local' | 'testnet';
  /** Lo que muestra el reporte. En el de un sponsor, solo sus retos y sin los puntos. */
  readonly retos: readonly RetoReporte[];
  readonly puntos: DatosReporte['puntos'] | null;
}

/**
 * Lo que hace falta para verificar un reporte (HU-403 §2). `null` si el evento no tiene contrato.
 * Los nombres son solo los de los retos que ese reporte muestra: de los otros va el número.
 */
export async function buildManifiesto(
  tx: ConsultaReporte,
  eventoId: string,
  { red, retos, puntos }: OpcionesManifiesto,
): Promise<ManifiestoVerificacion | null> {
  const query = async <T extends Record<string, unknown>>(consulta: SQL) =>
    (await tx.execute<T>(consulta)).rows as T[];
  const [evento] = await query<{
    contrato_id: string | null;
    id_hash: string;
    detalle: DetalleLotes | null;
    evidencia: boolean;
    requiere_check_in: boolean;
    regla_cambio: boolean;
    lotes: number;
    sin_archivo: number;
  }>(sql`
    select e.contrato_id, encode(sha256(convert_to(e.id::text, 'UTF8')), 'hex') as id_hash,
           e.lotes_publicados as detalle, e.evidencia_sha256 is not null as evidencia,
           e.retos_requieren_check_in as requiere_check_in,
           exists (select 1 from bitacora b
                    where b.evento_id = e.id and b.accion = 'puerta.config.update'
                      and b.antes ? 'retosRequierenCheckIn') as regla_cambio,
           (select count(*)::int from lotes l
             where l.evento_id = e.id and l.estado = 'confirmado') as lotes,
           (select count(*)::int from lotes l
             where l.evento_id = e.id and l.estado = 'confirmado' and l.archivo_ruta is null) as sin_archivo
      from eventos e where e.id = ${eventoId}`);
  if (!evento?.contrato_id) return null;
  const mostrados = new Map(retos.map((r) => [r.numero, r]));
  const stellar = await getStellarReporte(tx, eventoId, red, puntos ? null : [...mostrados.keys()]);
  // Si las veces por persona bajaron con el evento en curso, vale la mayor: antes estaba permitido.
  const reglas = await query<{ numero: number; veces: number; conexion: boolean }>(sql`
    select r.numero, r.tipo = 'conexion' as conexion,
           greatest(r.veces_por_persona,
                    (select max((b.antes ->> 'vecesPorPersona')::int) from bitacora b
                      where b.evento_id = r.evento_id and b.objeto_id = r.id
                        and b.accion = 'reto.update' and b.antes ? 'vecesPorPersona'))::int as veces
      from retos r where r.evento_id = ${eventoId} order by r.numero`);
  return {
    version: 1,
    red,
    contrato: evento.contrato_id,
    idHash: evento.id_hash,
    txCierre: stellar.cierre?.txHash ?? null,
    lotes: Number(evento.lotes),
    // Si falta uno, no se ofrece verificar a medias.
    detalle: Number(evento.sin_archivo) === 0 ? evento.detalle : null,
    conEvidencia: evento.evidencia,
    requiereCheckIn: evento.regla_cambio ? null : evento.requiere_check_in,
    retos: reglas.map((r) => {
      const nombre = mostrados.get(Number(r.numero))?.nombre;
      return {
        numero: Number(r.numero),
        ...(nombre === undefined ? {} : { nombre }),
        vecesPorPersona: Number(r.veces),
        conexion: r.conexion,
      };
    }),
    reporte: {
      retos: retos.map(({ numero, nombre, participaciones, personas }) => ({
        numero,
        nombre,
        participaciones,
        ...(personas === undefined ? {} : { personas }),
      })),
      anuladas: stellar.anuladas ?? [],
      puntos: puntos && {
        ganados: puntos.ganados,
        canjeados: puntos.canjeados,
        ajustados: puntos.ajustados,
        vencidos: puntos.vencidos,
      },
      huellaFinal: stellar.huellaFinal,
    },
  };
}
