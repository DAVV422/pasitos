import { sql, type SQL } from 'drizzle-orm';
import {
  SECCIONES_REPORTE,
  type DatosReporte,
  type RetoReporte,
  type SeccionReporte,
} from '@pasitos/dominio';
import {
  buildPruebasFicha,
  type DetalleLotes,
  type FichaManifiesto,
  type HojaFicha,
  type ManifiestoVerificacion,
  type SelladoManifiesto,
} from '@pasitos/verificacion';
import { getStellarReporte, type ConsultaReporte } from './reporte';
import { listHojasFicha } from './reportes-sellados';

export interface OpcionesManifiesto {
  readonly red: 'local' | 'testnet';
  /** Lo que muestra el reporte. En el de un sponsor, solo sus retos y sin los puntos. */
  readonly retos: readonly RetoReporte[];
  readonly puntos: DatosReporte['puntos'] | null;
  /** De qué sponsor es el reporte. `null`: el del evento completo. */
  readonly sponsorId: string | null;
  /**
   * Qué secciones muestra ese reporte (HU-M513 §4.1): de las otras no se entrega nada. `null`: todas,
   * o el de un sponsor.
   */
  readonly secciones?: readonly SeccionReporte[] | null;
}

/**
 * Lo que hace falta para verificar un reporte (HU-403 §2). `null` si el evento no tiene contrato.
 * Los nombres son solo los de los retos que ese reporte muestra: de los otros va el número.
 */
export async function buildManifiesto(
  tx: ConsultaReporte,
  eventoId: string,
  { red, retos, puntos, sponsorId, secciones = null }: OpcionesManifiesto,
): Promise<ManifiestoVerificacion | null> {
  const query = async <T extends Record<string, unknown>>(consulta: SQL) =>
    (await tx.execute<T>(consulta)).rows as T[];
  const [evento] = await query<{
    contrato_id: string | null;
    zona: string;
    id_hash: string;
    detalle: DetalleLotes | null;
    evidencia: boolean;
    requiere_check_in: boolean;
    regla_cambio: boolean;
    lotes: number;
    sin_archivo: number;
  }>(sql`
    select e.contrato_id, e.zona_horaria as zona, encode(sha256(convert_to(e.id::text, 'UTF8')), 'hex') as id_hash,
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
    zona: evento.zona,
    // `null` en los eventos piloto: se comprueban con los siete pasos de siempre (D61).
    ficha: await getFichaManifiesto(tx, eventoId, new Set(mostrados.keys())),
    ...(await getSelladoManifiesto(tx, eventoId, sponsorId, secciones)),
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

/** Qué cambió, sin decir qué decía antes: el reto pudo ser de otro sponsor. */
const CAMBIOS_FICHA = [
  ['nombre', 'el nombre'],
  ['sponsor', 'la marca'],
  ['lugar', 'el lugar'],
  ['tipo', 'el tipo'],
] as const;

/** Solo los retos de ese reporte, cada uno con la prueba de que está en la ficha sellada (T-M416 §1). */
async function getFichaManifiesto(
  tx: ConsultaReporte,
  eventoId: string,
  numeros: ReadonlySet<number>,
): Promise<FichaManifiesto | null> {
  const { rows } = await tx.execute<{
    version: number;
    hojas: HojaFicha[];
    tx_hash: string | null;
    sellada_at: string;
  }>(sql`
    select version, hojas, tx_hash, sellada_at
      from fichas_retos where evento_id = ${eventoId} order by version`);
  const ultima = rows.at(-1);
  if (!ultima) return null;
  const pruebas = new Map(
    await Promise.all(
      rows.map(
        async (fila) => [fila.version, await buildPruebasFicha(fila.hojas, numeros)] as const,
      ),
    ),
  );
  const correcciones: { numero: number; selladaAt: string; nombre: string; cambios: string[] }[] =
    [];
  const retos = ultima.hojas
    .filter((h) => numeros.has(h.numero))
    .map((hoja) => {
      let desde = ultima;
      let anterior: HojaFicha | undefined;
      for (const fila of rows) {
        const suya = fila.hojas.find((h) => h.numero === hoja.numero);
        if (!suya) continue;
        const cambios = CAMBIOS_FICHA.filter(
          ([campo]) => anterior !== undefined && anterior[campo] !== suya[campo],
        ).map(([, texto]) => texto);
        if (cambios.length > 0) {
          correcciones.push({
            numero: hoja.numero,
            nombre: hoja.nombre,
            selladaAt: new Date(fila.sellada_at).toISOString(),
            cambios,
          });
        }
        if (!anterior || cambios.length > 0) desde = fila;
        anterior = suya;
      }
      return {
        hoja,
        prueba: pruebas.get(ultima.version)?.get(hoja.numero) ?? [],
        desde: {
          version: Number(desde.version),
          tx: desde.tx_hash,
          prueba: pruebas.get(desde.version)?.get(hoja.numero) ?? [],
        },
      };
    });
  const conteos =
    correcciones.length === 0
      ? []
      : (
          await tx.execute<{ orden: number; total: number }>(sql`
            select x.orden::int as orden, count(m.id)::int as total
              from jsonb_to_recordset(${JSON.stringify(correcciones.map((c, orden) => ({ ...c, orden })))}::jsonb)
                   as x(orden int, numero int, "selladaAt" timestamptz)
              join retos r on r.evento_id = ${eventoId} and r.numero = x.numero
              left join movimientos m on m.reto_id = r.id and m.evento_id = ${eventoId}
                                     and m.tipo = 'reto' and m.created_at < x."selladaAt"
             group by x.orden`)
        ).rows;
  const totales = new Map(conteos.map((c) => [Number(c.orden), Number(c.total)]));
  const actuales = await listHojasFicha(tx, eventoId);
  return {
    versiones: Number(ultima.version),
    tx: ultima.tx_hash,
    retos,
    correcciones: correcciones.map(({ nombre, selladaAt, cambios }, i) => ({
      nombre,
      selladaAt,
      cambios,
      participaciones: totales.get(i) ?? 0,
    })),
    actuales: actuales
      .filter((r) => numeros.has(r.numero))
      .map(({ numero, nombre, tipo, sponsor, lugar }) => ({
        numero,
        nombre,
        tipo,
        sponsor,
        lugar,
      })),
  };
}

/**
 * El reporte sellado al cerrar (T-M417). `corregidoAt`: si el que se muestra se volvió a armar después, a
 * mano o por un formato más nuevo. El del evento va con las partes que se muestran, y ninguna otra
 * (HU-M513 §4.1). Uno de antes se selló en una sola pieza: si se oculta algo, no se entrega.
 */
export async function getSelladoManifiesto(
  tx: ConsultaReporte,
  eventoId: string,
  sponsorId: string | null,
  secciones: readonly SeccionReporte[] | null = null,
): Promise<{ sellado: SelladoManifiesto | null; selladoEnUnaPieza?: boolean }> {
  const { rows } = await tx.execute<{
    seccion: 'simple' | SeccionReporte | null;
    datos: unknown;
    sal: string;
    prueba: SelladoManifiesto['prueba'];
    corregido_at: string | null;
  }>(sql`
    select s.seccion, s.datos, s.sal, s.prueba,
           (select max(x.cuando)
              from (select max(b.created_at) as cuando from bitacora b
                     where b.evento_id = s.evento_id and b.accion = 'reporte.regenerar'
                       and b.created_at > s.created_at
                    union all
                    select r.generado_at from reportes r
                     where r.evento_id = s.evento_id and r.generado_at > s.created_at
                       and r.version > e.version) x) as corregido_at
      from reportes_sellados s
      join lateral (select (datos ->> 'version')::int as version from reportes_sellados
                     where evento_id = s.evento_id and sponsor_id is null and raiz = s.raiz
                       and coalesce(seccion, 'simple') = 'simple') e on true
     where s.evento_id = ${eventoId} and s.sponsor_id is not distinct from ${sponsorId}::uuid
       and s.raiz = (select u.raiz from reportes_sellados u where u.evento_id = s.evento_id
                      order by u.created_at desc, u.id desc limit 1)`);
  const completo = secciones === null || SECCIONES_REPORTE.every((s) => secciones.includes(s));
  const base = rows.find((f) => f.seccion === null || f.seccion === 'simple');
  if (!base) return { sellado: null };
  if (sponsorId === null && base.seccion === null && !completo) {
    return { sellado: null, selladoEnUnaPieza: true };
  }
  const partes = SECCIONES_REPORTE.flatMap((seccion) => {
    const fila = rows.find((f) => f.seccion === seccion);
    return fila && (completo || secciones.includes(seccion))
      ? [{ datos: fila.datos, sal: fila.sal, prueba: fila.prueba }]
      : [];
  });
  return {
    sellado: {
      datos: base.datos,
      sal: base.sal,
      prueba: base.prueba,
      corregidoAt: base.corregido_at ? new Date(base.corregido_at).toISOString() : null,
      ...(partes.length > 0 ? { partes } : {}),
    },
  };
}
