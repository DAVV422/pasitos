import { formatHoraPublica, type MovimientoPublico, type TipoMovimiento } from '@pasitos/dominio';
import { movimientoPublicoSchema } from '@pasitos/dominio/esquemas';
import { buildHoja, buildHuella, buildRaiz, toHex, type Conteo } from '@pasitos/firmas';
import type { MovimientoParaLote } from './sellador.repository';

export interface ContenidoLote {
  readonly publicos: readonly MovimientoPublico[];
  /** El hash de cada uno, en el mismo orden. */
  readonly hojas: readonly Uint8Array[];
  readonly raiz: Uint8Array;
  readonly conteos: readonly Conteo[];
  readonly huella: Uint8Array;
}

/**
 * Con qué formato se arma el contenido (T-M401). La 1 omitía el QR firmado, porque buscaba otros
 * nombres; ya está en Stellar, así que esos lotes se rearman igual para verificarlos. **Cambiar lo que
 * se publica pide una versión nueva**, nunca tocar una vieja.
 *
 * La 3 (HU-M418 §7) no deja deducir quién se conectó con quién: en los movimientos de una conexión, el
 * asistente es un identificador de un solo uso, la hora se redondea y van al final del lote.
 */
export const VERSION_CONTENIDO_LOTE = 3;

const PERIODO_CONEXION_MS = 5 * 60 * 1000;

/**
 * El orden en que se numeran los movimientos de un lote nuevo. Los de conexiones van al final, por su
 * identificador de un solo uso: quedar al lado de otro movimiento diría de quién son. Un lote ya
 * armado conserva sus números.
 */
export function sortParaLote<T extends MovimientoParaLote>(movimientos: readonly T[]): T[] {
  return [
    ...movimientos.filter((m) => !m.deConexion),
    ...movimientos.filter((m) => m.deConexion).sort((a, b) => Buffer.compare(a.idUnico, b.idUnico)),
  ];
}

/**
 * Lo que se publica de un movimiento (Contrato §4.1, HU-102 §2). Sin datos personales:
 * el asistente va con su id anónimo y el autor como "equipo #k".
 */
export function toMovimientoPublico(
  movimiento: MovimientoParaLote,
  n: number,
  autores: ReadonlyMap<string, number>,
  nPorMovimiento: ReadonlyMap<string, number>,
  version: number,
): MovimientoPublico {
  const tipo = movimiento.tipo as TipoMovimiento;
  const reservado = version >= 3 && movimiento.deConexion;
  const hora = reservado
    ? new Date(
        Math.floor(movimiento.createdAt.getTime() / PERIODO_CONEXION_MS) * PERIODO_CONEXION_MS,
      )
    : movimiento.createdAt;
  const publico: Record<string, unknown> = {
    n,
    tipo,
    asistente: toHex(reservado ? movimiento.idUnico : movimiento.idAnonimo),
    puntos: movimiento.puntos,
    hora: formatHoraPublica(hora),
  };
  if (movimiento.retoNumero !== null) publico['reto'] = movimiento.retoNumero;
  if (movimiento.pantallaNumero !== null) publico['pantalla'] = movimiento.pantallaNumero;
  // Si `movimientos.qr` no tiene la forma de `QrGuardado`, el esquema de abajo falla: nunca se omite.
  if (version >= 2 && movimiento.qr) publico['qr'] = movimiento.qr;
  if (tipo === 'anulacion' && movimiento.anulaMovimientoId) {
    const anula = movimiento.anulaN ?? nPorMovimiento.get(movimiento.anulaMovimientoId);
    if (anula !== undefined) publico['anula'] = anula;
  }
  if ((tipo === 'ajuste' || tipo === 'anulacion') && movimiento.autorId) {
    const numero = autores.get(movimiento.autorId);
    if (numero !== undefined) publico['autor'] = `equipo #${numero}`;
  }
  if (tipo === 'ajuste' && movimiento.motivo) {
    // La fase 3 guarda el motivo como categoría (*Falló el QR*, *Compensación*), sin texto libre.
    publico['motivo'] = movimiento.motivo;
  }
  // El esquema estricto garantiza que no se cuele ningún campo de más.
  return movimientoPublicoSchema.parse(publico);
}

/** Arma los movimientos públicos, la raíz, los conteos por reto y la huella encadenada del lote. */
export async function buildContenidoLote(entrada: {
  readonly eventoIdHash: Uint8Array;
  readonly numero: number;
  readonly huellaAnterior: Uint8Array;
  readonly movimientos: readonly (MovimientoParaLote & { readonly n: number })[];
  readonly autores: ReadonlyMap<string, number>;
  /** La del lote (`lotes.version_contenido`), también al rearmar y al verificar. */
  readonly version: number;
}): Promise<ContenidoLote> {
  const nPorMovimiento = new Map(entrada.movimientos.map((m) => [m.id, m.n]));
  const publicos = entrada.movimientos.map((m) =>
    toMovimientoPublico(m, m.n, entrada.autores, nPorMovimiento, entrada.version),
  );
  const hojas = await Promise.all(publicos.map((m) => buildHoja(m)));
  const raiz = await buildRaiz(hojas);

  const porReto = new Map<number, number>();
  for (const m of publicos) {
    if (m.tipo === 'reto' && m.reto !== undefined) {
      porReto.set(m.reto, (porReto.get(m.reto) ?? 0) + 1);
    }
  }
  const conteos = [...porReto.entries()].sort(([a], [b]) => a - b) as Conteo[];

  const huella = await buildHuella({
    eventoIdHash: entrada.eventoIdHash,
    n: entrada.numero,
    huellaAnterior: entrada.huellaAnterior,
    raiz,
    conteos,
  });
  return { publicos, hojas, raiz, conteos, huella };
}
