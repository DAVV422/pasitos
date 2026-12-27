import { sql } from 'drizzle-orm';
import type { Tx } from '@pasitos/db';
import { groupMotivosTexto, type DatosOperacion, type DatosReporte } from '@pasitos/dominio';

/**
 * Reporte interno de operación para el equipo (HU-M110): se calcula al pedirlo dentro de
 * `withOrganizacion()`. Nunca lee `asistentes.nombre` ni `alertas.datos` ni `notas_movimiento`.
 */
export async function buildDatosOperacion(
  tx: Tx,
  eventoId: string,
  datosEvento: DatosReporte,
): Promise<DatosOperacion> {
  const checkInsAnuladosRes = await tx.execute<{ motivo_anulacion: string | null }>(sql`
    select motivo_anulacion
      from check_ins
     where evento_id = ${eventoId} and anulado_at is not null
  `);
  // HU-M204: las personas sacadas del evento.
  const sacadasRes = await tx.execute<{ total: number }>(sql`
    select count(*)::int as total
      from asistentes
     where evento_id = ${eventoId} and sacado_at is not null
  `);
  const ajustesCatRes = await tx.execute<{ categoria: string; cantidad: number; puntos: number }>(
    sql`
    select coalesce(motivo, 'sin_motivo') as categoria,
           count(*)::int as cantidad,
           coalesce(sum(puntos), 0)::int as puntos
      from movimientos
     where evento_id = ${eventoId} and tipo = 'ajuste'
     group by coalesce(motivo, 'sin_motivo')
     order by cantidad desc, categoria asc
  `,
  );
  const ajustesAutorRes = await tx.execute<{ nombre: string; cantidad: number; puntos: number }>(
    sql`
    select coalesce(u.nombre, 'Sin autor') as nombre,
           count(*)::int as cantidad,
           coalesce(sum(m.puntos), 0)::int as puntos
      from movimientos m
      left join usuarios u on u.id = m.autor_id
     where m.evento_id = ${eventoId} and m.tipo = 'ajuste'
     group by coalesce(u.nombre, 'Sin autor')
     order by cantidad desc, nombre asc
  `,
  );
  const anulacionesTipoRes = await tx.execute<{ tipo: string; total: number }>(sql`
    select coalesce(orig.tipo, 'desconocido') as tipo, count(*)::int as total
      from movimientos m
      left join movimientos orig on orig.id = m.anula_movimiento_id
     where m.evento_id = ${eventoId} and m.tipo = 'anulacion'
     group by coalesce(orig.tipo, 'desconocido')
     order by total desc, tipo asc
  `);
  // T-M201: anular un reto sube su tope y `entregados` cuenta también lo anulado (como el
  // contrato). Se agota cuando el movimiento número `tope` llega, anulados incluidos.
  const retosAnuladosRes = await tx.execute<{
    numero: number;
    nombre: string;
    tope: number;
    anulados: number;
  }>(sql`
    select r.numero, r.nombre, r.tope_total as tope, count(*)::int as anulados
      from movimientos an
      join movimientos m on m.id = an.anula_movimiento_id
      join retos r on r.id = m.reto_id
     where an.evento_id = ${eventoId}
       and an.tipo = 'anulacion'
       and m.tipo = 'reto'
     group by r.numero, r.nombre, r.tope_total
     order by r.numero asc
  `);
  const retosAgotadosRes = await tx.execute<{
    numero: number;
    nombre: string;
    tope: number;
    agotado_at: Date;
  }>(sql`
    with ordenados as (
      select r.numero, r.nombre, r.tope_total as tope, m.created_at,
             row_number() over (partition by m.reto_id order by m.id) as rn
        from movimientos m
        join retos r on r.id = m.reto_id
       where m.evento_id = ${eventoId}
         and m.tipo = 'reto'
         and r.tope_total is not null
         and r.tope_total > 0
    )
    select numero, nombre, tope, created_at as agotado_at
      from ordenados
     where rn = tope
     order by created_at asc, numero asc
  `);
  const premiosInvRes = await tx.execute<{
    id: string;
    nombre: string;
    stock_total: number;
    stock_reservado: number;
    entregado: number;
    anulado: number;
  }>(sql`
    select p.id,
           p.nombre,
           p.stock_total::int as stock_total,
           p.stock_reservado::int as stock_reservado,
           coalesce(sum(ci.cantidad) filter (where c.estado = 'confirmado'), 0)::int as entregado,
           coalesce(sum(ci.cantidad) filter (where c.estado = 'anulado'), 0)::int as anulado
      from premios p
      left join canje_items ci on ci.premio_id = p.id
      left join canjes c on c.id = ci.canje_id and c.evento_id = ${eventoId}
     where p.evento_id = ${eventoId}
     group by p.id, p.nombre, p.stock_total, p.stock_reservado
     order by p.nombre asc
  `);
  const premiosAgotadosRes = await tx.execute<{ premio_id: string; agotado_at: Date }>(sql`
    with acum as (
      select ci.premio_id,
             c.confirmado_at,
             sum(ci.cantidad) over (partition by ci.premio_id order by c.confirmado_at, c.id) as acumulado
        from canje_items ci
        join canjes c on c.id = ci.canje_id
        join premios p on p.id = ci.premio_id
       where c.evento_id = ${eventoId}
         and c.estado = 'confirmado'
         and c.confirmado_at is not null
         and p.stock_total > 0
    )
    select a.premio_id, min(a.confirmado_at) as agotado_at
      from acum a
      join premios p on p.id = a.premio_id
     where a.acumulado >= p.stock_total
     group by a.premio_id
  `);
  const canjesAnuladosRes = await tx.execute<{ motivo_anulacion: string | null }>(sql`
    select motivo_anulacion
      from canjes
     where evento_id = ${eventoId} and estado = 'anulado'
  `);
  const fotosResumenRes = await tx.execute<{
    enviadas: number;
    aprobadas: number;
    rechazadas_sistema: number;
    pendientes_al_cierre: number;
    mediana_seg: number | null;
    maximo_seg: number | null;
  }>(sql`
    select count(*)::int as enviadas,
           count(*) filter (where estado = 'aprobada')::int as aprobadas,
           count(*) filter (where estado = 'rechazada_sistema')::int as rechazadas_sistema,
           count(*) filter (where estado in ('recibida', 'en_revision'))::int as pendientes_al_cierre,
           percentile_cont(0.5) within group (
             order by extract(epoch from (revisada_at - created_at))
           ) filter (where revisada_at is not null) as mediana_seg,
           max(extract(epoch from (revisada_at - created_at))) filter (where revisada_at is not null) as maximo_seg
      from envios_foto
     where evento_id = ${eventoId}
  `);
  const fotosMotivosRes = await tx.execute<{ motivo: string; total: number }>(sql`
    select coalesce(motivo_rechazo, 'sin_motivo') as motivo, count(*)::int as total
      from envios_foto
     where evento_id = ${eventoId} and estado = 'rechazada'
     group by coalesce(motivo_rechazo, 'sin_motivo')
     order by total desc, motivo asc
  `);
  const alertasRes = await tx.execute<{
    tipo: string;
    prioridad: string;
    estado: string;
    resolucion: string | null;
    total: number;
  }>(sql`
    select tipo, prioridad, estado, resolucion, count(*)::int as total
      from alertas
     where evento_id = ${eventoId}
     group by tipo, prioridad, estado, resolucion
     order by total desc, tipo asc, prioridad asc
  `);

  const agotadoPorPremio = new Map(
    premiosAgotadosRes.rows.map((r) => [r.premio_id, new Date(r.agotado_at).toISOString()]),
  );

  const fotosFila = fotosResumenRes.rows[0];
  const medianaSeg =
    fotosFila?.mediana_seg !== null && fotosFila?.mediana_seg !== undefined
      ? Math.max(0, Math.round(Number(fotosFila.mediana_seg)))
      : null;
  const maximoSeg =
    fotosFila?.maximo_seg !== null && fotosFila?.maximo_seg !== undefined
      ? Math.max(0, Math.round(Number(fotosFila.maximo_seg)))
      : null;

  return {
    evento: {
      nombre: datosEvento.evento.nombre,
      slug: datosEvento.evento.slug ?? '',
      zonaHoraria: datosEvento.evento.zonaHoraria,
      cerradoAt: datosEvento.evento.cerradoAt,
    },
    puerta: {
      porForma: datosEvento.asistencia.porForma,
      porRegistrador: datosEvento.asistencia.porRegistrador ?? [],
      checkInsAnulados: checkInsAnuladosRes.rows.length,
      personasSacadas: Number(sacadasRes.rows[0]?.total ?? 0),
      motivosAnulacion: groupMotivosTexto(checkInsAnuladosRes.rows.map((r) => r.motivo_anulacion)),
    },
    ajustes: {
      porCategoria: ajustesCatRes.rows.map((r) => ({
        categoria: r.categoria,
        cantidad: Number(r.cantidad),
        puntos: Number(r.puntos),
      })),
      porAutor: ajustesAutorRes.rows.map((r) => ({
        nombre: r.nombre,
        cantidad: Number(r.cantidad),
        puntos: Number(r.puntos),
      })),
      anulacionesPorTipo: anulacionesTipoRes.rows.map((r) => ({
        tipo: r.tipo,
        total: Number(r.total),
      })),
    },
    retos: {
      agotados: retosAgotadosRes.rows.map((r) => ({
        numero: Number(r.numero),
        nombre: r.nombre,
        tope: Number(r.tope),
        agotadoAt: new Date(r.agotado_at).toISOString(),
      })),
      // T-M201: por qué subió el tope de un reto.
      conAnulados: retosAnuladosRes.rows.map((r) => ({
        numero: Number(r.numero),
        nombre: r.nombre,
        tope: Number(r.tope),
        anulados: Number(r.anulados),
      })),
      sinParticipaciones: datosEvento.participacion.porReto
        .filter((r) => r.participaciones === 0)
        .map((r) => ({ numero: r.numero, nombre: r.nombre })),
    },
    premios: {
      inventario: premiosInvRes.rows.map((p) => {
        const stockTotal = Number(p.stock_total);
        const entregado = Number(p.entregado);
        const anulado = Number(p.anulado);
        const reservado = Number(p.stock_reservado);
        return {
          nombre: p.nombre,
          stockTotal,
          entregado,
          anulado,
          reservado,
          sobrante: Math.max(0, stockTotal - entregado - reservado),
          agotadoAt: agotadoPorPremio.get(p.id) ?? null,
        };
      }),
      canjesAnulados: canjesAnuladosRes.rows.length,
      motivosAnulacion: groupMotivosTexto(canjesAnuladosRes.rows.map((r) => r.motivo_anulacion)),
    },
    fotos: {
      enviadas: Number(fotosFila?.enviadas ?? 0),
      aprobadas: Number(fotosFila?.aprobadas ?? 0),
      rechazadasSistema: Number(fotosFila?.rechazadas_sistema ?? 0),
      rechazadasPorMotivo: fotosMotivosRes.rows.map((r) => ({
        motivo: r.motivo,
        total: Number(r.total),
      })),
      pendientesAlCierre: Number(fotosFila?.pendientes_al_cierre ?? 0),
      tiempoRevisionSeg:
        medianaSeg !== null && maximoSeg !== null
          ? { mediana: medianaSeg, maximo: maximoSeg }
          : null,
    },
    alertas: alertasRes.rows.map((a) => ({
      tipo: a.tipo,
      prioridad: a.prioridad,
      estado: a.estado,
      resolucion: a.resolucion,
      total: Number(a.total),
    })),
  };
}
