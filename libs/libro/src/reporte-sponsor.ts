import { sql, type SQL } from 'drizzle-orm';
import {
  getComparacionSponsor,
  toGruposSponsor,
  type DatosReporte,
  type DatosSponsor,
  type FranjaReporte,
  type FotosSponsorReporte,
  type PremioSponsorReporte,
} from '@pasitos/dominio';
import type { ConsultaReporte } from './reporte';

type Fila = Record<string, unknown>;

async function filas<T extends Fila>(tx: ConsultaReporte, consulta: SQL): Promise<T[]> {
  const resultado = await tx.execute<T>(consulta);
  return resultado.rows as T[];
}

const n = (valor: unknown): number => Number(valor ?? 0);
const iso = (valor: unknown): string =>
  valor === null || valor === undefined ? '' : new Date(valor as string).toISOString();

const noAnulado = sql`not exists (select 1 from movimientos x where x.anula_movimiento_id = m.id)`;

/**
 * Arma `DatosSponsor` (HU-M113 §2) al pedirlo, usando `datosEvento` para que los números coincidan
 * exactamente con el reporte del evento, más las consultas de solo lectura específicas del sponsor.
 * Devuelve `null` si el sponsor no pertenece al evento.
 */
export async function buildDatosSponsor(
  tx: ConsultaReporte,
  eventoId: string,
  sponsorId: string,
  datosEvento: DatosReporte,
): Promise<DatosSponsor | null> {
  const [sponsor] = await filas<{
    id: string;
    nombre: string;
    logo: string | null;
    lugar_nombre: string | null;
    numero_mapa: number | null;
  }>(
    tx,
    sql`select s.id, s.nombre,
               case when s.logo_archivo_id is null then null
                    else '/api/v1/archivos/' || s.logo_archivo_id::text || '/400' end as logo,
               l.nombre as lugar_nombre, l.numero_mapa
          from sponsors s
          left join lugares l on l.id = s.lugar_id
         where s.id = ${sponsorId} and s.evento_id = ${eventoId}`,
  );
  if (!sponsor) return null;

  const porReto = datosEvento.participacion.porReto.filter((r) =>
    r.sponsorId !== undefined ? r.sponsorId === sponsorId : r.sponsor === sponsor.nombre,
  );
  const filaSponsor = datosEvento.participacion.porSponsor.find((s) =>
    s.id !== undefined ? s.id === sponsorId : s.nombre === sponsor.nombre,
  );

  const presentes = datosEvento.asistencia.presentes;
  const participaciones =
    filaSponsor?.participaciones ?? porReto.reduce((acc, r) => acc + r.participaciones, 0);
  const personas =
    filaSponsor?.personas !== undefined ? filaSponsor.personas : porReto.length === 0 ? 0 : null;
  const alcancePorcentaje =
    personas !== null && presentes > 0
      ? Math.min(100, Math.round((personas / presentes) * 100))
      : null;

  let franjas: FranjaReporte[] | null = null;
  if (!datosEvento.pequeno) {
    const zona = datosEvento.evento.zonaHoraria;
    const horas = await filas<{ hora: string; activos: number }>(
      tx,
      sql`select (date_trunc('hour', m.created_at at time zone ${zona}) at time zone ${zona}) as hora,
                 count(distinct m.asistente_id)::int as activos
            from movimientos m
            join retos r on r.id = m.reto_id
           where m.evento_id = ${eventoId}
             and r.sponsor_id = ${sponsorId}
             and m.tipo = 'reto'
             and ${noAnulado}
           group by 1 order by 1`,
    );
    franjas = horas.map((h) => ({
      hora: iso(h.hora),
      checkIns: 0,
      activos: n(h.activos),
    }));
  }

  let fotos: FotosSponsorReporte | null = null;
  const tieneRetoFoto = porReto.some((r) => r.tipo === 'foto');
  if (tieneRetoFoto) {
    const [filaFotos] = await filas<{
      enviadas: number;
      aprobadas: number;
      con_autorizacion: number;
    }>(
      tx,
      sql`select count(*)::int as enviadas,
                 count(*) filter (where f.estado = 'aprobada')::int as aprobadas,
                 count(*) filter (where f.estado = 'aprobada' and f.autoriza_uso
                                    and f.autoriza_uso_retirada_at is null)::int as con_autorizacion
            from envios_foto f
            join retos r on r.id = f.reto_id
           where f.evento_id = ${eventoId} and r.sponsor_id = ${sponsorId}`,
    );
    fotos = {
      enviadas: n(filaFotos?.enviadas),
      aprobadas: n(filaFotos?.aprobadas),
      conAutorizacion: n(filaFotos?.con_autorizacion),
    };
  }

  const premiosFilas = await filas<{ nombre: string; entregados: number; stock_total: number }>(
    tx,
    sql`select p.nombre,
               coalesce(sum(i.cantidad) filter (where c.estado = 'confirmado'), 0)::int as entregados,
               p.stock_total
          from premios p
          left join canje_items i on i.premio_id = p.id
          left join canjes c on c.id = i.canje_id
         where p.evento_id = ${eventoId} and p.sponsor_id = ${sponsorId}
         group by p.id, p.nombre, p.stock_total, p.orden
         order by entregados desc, p.orden, p.nombre`,
  );
  const premios: PremioSponsorReporte[] = premiosFilas.map((p) => ({
    nombre: p.nombre,
    entregados: n(p.entregados),
    stockTotal: n(p.stock_total),
  }));

  const comparacion = datosEvento.pequeno
    ? null
    : getComparacionSponsor(
        datosEvento.participacion.porSponsor,
        sponsorId,
        sponsor.nombre,
        presentes,
      );

  // Una ruta se gana una sola vez: sus participaciones son personas.
  const rutas = datosEvento.pequeno
    ? []
    : porReto
        .filter((r) => r.tipo === 'ruta')
        .map((r) => ({ nombre: r.nombre, completaron: r.participaciones }));

  return {
    sponsor: {
      id: sponsor.id,
      nombre: sponsor.nombre,
      logo: sponsor.logo,
      stand: sponsor.lugar_nombre
        ? {
            nombre: sponsor.lugar_nombre,
            numeroMapa: sponsor.numero_mapa === null ? null : n(sponsor.numero_mapa),
          }
        : null,
    },
    evento: {
      nombre: datosEvento.evento.nombre,
      organizacion: datosEvento.evento.organizacion,
      tipo: datosEvento.evento.tipo,
      zonaHoraria: datosEvento.evento.zonaHoraria,
      inicioAt: datosEvento.evento.inicioAt,
      finAt: datosEvento.evento.finAt,
      lugar: datosEvento.evento.lugar,
      presentes,
      pequeno: datosEvento.pequeno,
      generadoAt: datosEvento.generadoAt,
    },
    resumen: {
      personas,
      alcancePorcentaje,
      participaciones,
      retos: porReto.length,
    },
    porReto,
    franjas,
    comparacion,
    fotos,
    premios,
    porGrupo: toGruposSponsor(datosEvento.participacion.porGrupo, porReto),
    ...(rutas.length > 0 ? { rutas } : {}),
  };
}
