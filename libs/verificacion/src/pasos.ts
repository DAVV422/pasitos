import type { MovimientoPublico } from '@pasitos/dominio';
import {
  buildGenesis,
  buildHoja,
  buildHuella,
  buildRaiz,
  canonicalizeJson,
  encodeUtf8,
  equalBytes,
  fromHex,
  importLlavePublica,
  toHex,
  verifyQrReto,
  type Conteo,
  type DatosQrReto,
} from '@pasitos/firmas';
import { compareConCierre, type ReporteAComparar } from './comparar';
import type { ArchivoLote, ManifiestoVerificacion } from './formato';
import type { Ancla, RegistrosContrato } from './fuente-contrato';
import type { CierreSellado } from './leer-cierre';

/**
 * Cada comprobación por separado (HU-403 §3), sin red: devuelve el problema en palabras simples, o
 * `null` si coincide. Los textos se muestran tal cual: a un reto se lo nombra solo si el manifiesto
 * trae su nombre.
 */

/** *75.001*, como en el reporte. */
export const formatNumero = (n: number) => String(n).replace(/\B(?=(\d{3})+$)/g, '.');

const enOrden = (a: readonly [number, number], b: readonly [number, number]) => a[0] - b[0];

const sameConteos = (
  a: readonly (readonly [number, number])[],
  b: readonly (readonly [number, number])[],
) => a.length === b.length && a.every(([reto, n], i) => b[i]?.[0] === reto && b[i]?.[1] === n);

export function countPorReto(movimientos: readonly MovimientoPublico[]): Conteo[] {
  const porReto = new Map<number, number>();
  for (const m of movimientos) {
    if (m.tipo === 'reto' && m.reto !== undefined) {
      porReto.set(m.reto, (porReto.get(m.reto) ?? 0) + 1);
    }
  }
  return ([...porReto] as [number, number][]).sort(enOrden);
}

export function formatReto(manifiesto: ManifiestoVerificacion, numero: number): string {
  const nombre = manifiesto.retos.find((r) => r.numero === numero)?.nombre;
  return nombre ? `el reto ${numero} (${nombre})` : `el reto ${numero}`;
}

/** Paso 2: la raíz y los conteos del archivo salen de sus movimientos (o de sus hashes). */
export async function checkLote(
  lote: ArchivoLote,
  numero: number,
  manifiesto: ManifiestoVerificacion,
): Promise<string | null> {
  const modificado = `Los datos del sello ${numero} fueron modificados`;
  try {
    if (lote.lote !== numero || lote.contrato !== manifiesto.contrato) return modificado;
    if (manifiesto.detalle === 'completo' && !lote.movimientos) return modificado;
    const hojas = lote.movimientos
      ? await Promise.all(lote.movimientos.map((m) => buildHoja(m)))
      : (lote.hojas ?? []).map(fromHex);
    if (toHex(await buildRaiz(hojas)) !== lote.raiz) return modificado;
    if (lote.movimientos && !sameConteos(countPorReto(lote.movimientos), lote.conteos)) {
      return modificado;
    }
    return null;
  } catch {
    // Un archivo sin la forma esperada tampoco es el que se publicó.
    return modificado;
  }
}

/** Paso 3: de la génesis a la huella final del contrato, con los sellos en orden. */
export async function checkCadena(
  lotes: readonly ArchivoLote[],
  idHash: string,
  cierre: CierreSellado,
): Promise<string | null> {
  const eventoIdHash = fromHex(idHash);
  let anterior = await buildGenesis(eventoIdHash);
  let siguienteN = 1;
  for (const [i, lote] of lotes.entries()) {
    const huella = await buildHuella({
      eventoIdHash,
      n: i + 1,
      huellaAnterior: anterior,
      raiz: fromHex(lote.raiz),
      conteos: lote.conteos,
    });
    if (lote.huellaAnterior !== toHex(anterior) || lote.huella !== toHex(huella)) {
      return `La cadena se corta en el sello ${i + 1}`;
    }
    for (const m of lote.movimientos ?? []) {
      if (m.n !== siguienteN) return `Faltan movimientos en el sello ${i + 1}`;
      siguienteN++;
    }
    anterior = huella;
  }
  if (cierre.lotes !== lotes.length) {
    return `En Stellar hay ${cierre.lotes} sellos y aquí ${lotes.length}`;
  }
  return equalBytes(anterior, fromHex(cierre.huellaFinal))
    ? null
    : 'La cadena no llega a la huella final que se selló';
}

/** Paso 4: lo que recibió Stellar en la transacción de ese lote. */
export function checkAncla(lote: ArchivoLote, ancla: Ancla | null): string | null {
  const coincide =
    ancla !== null &&
    ancla.lote === lote.lote &&
    ancla.raiz === lote.raiz &&
    ancla.huellaAnterior === lote.huellaAnterior &&
    sameConteos(ancla.conteos, lote.conteos);
  return coincide ? null : `Los datos del sello ${lote.lote} no son los que recibió Stellar`;
}

export interface ResultadoFirmas {
  readonly problema: string | null;
  readonly conFirma: number;
  readonly sinQr: number;
  /** De una pantalla conectada con el evento en curso, antes de que Stellar la registrara. */
  readonly antesDelRegistro: number;
}

/** Paso 5: cada QR lo firmó una pantalla registrada en el contrato. */
export async function checkFirmas(
  lotes: readonly ArchivoLote[],
  pantallas: RegistrosContrato['pantallas'],
): Promise<ResultadoFirmas> {
  const llaves = new Map<number, CryptoKey>();
  for (const [numero, { llave }] of pantallas) llaves.set(numero, await importLlavePublica(llave));
  let conFirma = 0;
  let sinQr = 0;
  let antesDelRegistro = 0;
  for (const lote of lotes) {
    const validas = await Promise.all(
      (lote.movimientos ?? []).map(async (m) => {
        if (!m.qr) {
          if (m.tipo === 'reto') sinQr++;
          return true;
        }
        const llave = llaves.get(m.pantalla ?? 0);
        if (!llave || m.reto === undefined || m.pantalla === undefined) return false;
        const { firma, ...qr } = m.qr;
        const datos: DatosQrReto = { p: m.pantalla, r: m.reto, ...qr };
        const mensaje = encodeUtf8(canonicalizeJson(datos));
        if (!(await verifyQrReto(llave, { datos, mensaje, firma }))) return false;
        conFirma++;
        const registrada = pantallas.get(m.pantalla)?.registradaAt.getTime() ?? 0;
        if (Date.parse(m.hora) < registrada) antesDelRegistro++;
        return true;
      }),
    );
    if (validas.includes(false)) {
      const problema = `Un QR del sello ${lote.lote} no lo firmó una pantalla del evento`;
      return { problema, conFirma, sinQr, antesDelRegistro };
    }
  }
  return { problema: null, conFirma, sinQr, antesDelRegistro };
}

/** Paso 6, con lo que se sabe de cualquier evento: los topes del contrato. */
export function checkTopes(
  lotes: readonly ArchivoLote[],
  retos: RegistrosContrato['retos'],
  manifiesto: ManifiestoVerificacion,
): string | null {
  for (const [numero, total] of sumConteos(lotes)) {
    const enContrato = retos.get(numero);
    if (!enContrato) return `En Stellar no está ${formatReto(manifiesto, numero)}`;
    if (total > enContrato.tope) {
      return `Se pasó el tope en ${formatReto(manifiesto, numero)}: ${formatNumero(total)} de ${formatNumero(enContrato.tope)}`;
    }
  }
  return null;
}

/** Paso 6, con los movimientos: las veces por persona y el check-in. */
export function checkPersonas(
  movimientos: readonly MovimientoPublico[],
  manifiesto: ManifiestoVerificacion,
): string | null {
  const reglas = new Map(manifiesto.retos.map((r) => [r.numero, r]));
  const conCheckIn = new Set(
    movimientos.filter((m) => m.tipo === 'checkin').map((m) => m.asistente),
  );
  const veces = new Map<string, number>();
  for (const m of getVigentes(movimientos)) {
    const reto = m.reto ?? 0;
    const regla = reglas.get(reto);
    // Los identificadores de una conexión son de un solo uso: no dicen de quién es (HU-M418 §7).
    if (!regla || regla.conexion) continue;
    if (manifiesto.requiereCheckIn && !conCheckIn.has(m.asistente)) {
      return `Alguien sin registro de ingreso participó en ${formatReto(manifiesto, reto)}`;
    }
    const clave = `${reto}:${m.asistente}`;
    const total = (veces.get(clave) ?? 0) + 1;
    veces.set(clave, total);
    if (total > regla.vecesPorPersona) {
      return `Alguien superó las veces permitidas en ${formatReto(manifiesto, reto)}`;
    }
  }
  return null;
}

/** Paso 7: lo que suman los lotes es lo que se selló al cerrar, y eso es lo que dice el reporte. */
export function checkSumas(
  lotes: readonly ArchivoLote[],
  cierre: CierreSellado,
  reporte: ReporteAComparar,
  manifiesto: ManifiestoVerificacion,
): string | null {
  const porReto = sumConteos(lotes);
  for (const numero of new Set([...porReto.keys(), ...cierre.participaciones.keys()])) {
    const suma = porReto.get(numero) ?? 0;
    const sellado = cierre.participaciones.get(numero) ?? 0;
    if (suma !== sellado) {
      return `Las participaciones no coinciden en ${formatReto(manifiesto, numero)}: los sellos suman ${formatNumero(suma)} y Stellar dice ${formatNumero(sellado)}`;
    }
  }
  if (manifiesto.detalle === 'completo') {
    const movimientos = lotes.flatMap((l) => l.movimientos ?? []);
    const sumar = (tipos: readonly string[]) =>
      movimientos.reduce((s, m) => (tipos.includes(m.tipo) ? s + m.puntos : s), 0);
    // `|| 0`: sin movimientos, `-0` no es distinto de 0.
    const sumas = {
      ganados: sumar(['checkin', 'reto']),
      canjeados: -sumar(['canje']) || 0,
      ajustados: sumar(['ajuste', 'anulacion']),
      vencidos: -sumar(['vencimiento']) || 0,
    };
    for (const clave of ['ganados', 'canjeados', 'ajustados', 'vencidos'] as const) {
      if (sumas[clave] !== cierre.puntos[clave]) {
        return `Los puntos ${clave} no coinciden: los sellos suman ${formatNumero(sumas[clave])} y Stellar dice ${formatNumero(cierre.puntos[clave])}`;
      }
    }
    const deRetos = checkRetosDelReporte(movimientos, reporte, manifiesto);
    if (deRetos) return deRetos;
  }
  const comparacion = compareConCierre(cierre, reporte);
  const mala = [...comparacion.retos, ...comparacion.puntos].find((f) => !f.coincide);
  if (mala) {
    return `${mala.nombre}: el reporte dice ${mala.reporte === null ? '—' : formatNumero(mala.reporte)} y Stellar ${formatNumero(mala.sellado)}`;
  }
  return comparacion.huellaCoincide ? null : 'La huella final del reporte no es la que se selló';
}

/** Las anuladas y las personas de cada reto, contadas desde los movimientos. */
function checkRetosDelReporte(
  movimientos: readonly MovimientoPublico[],
  reporte: ReporteAComparar,
  manifiesto: ManifiestoVerificacion,
): string | null {
  const vigentes = getVigentes(movimientos);
  const conexiones = new Set(manifiesto.retos.filter((r) => r.conexion).map((r) => r.numero));
  for (const reto of reporte.retos) {
    const suyos = vigentes.filter((m) => m.reto === reto.numero);
    if (suyos.length !== reto.participaciones) {
      return `${reto.nombre}: el reporte dice ${formatNumero(reto.participaciones)} y los sellos suman ${formatNumero(suyos.length)}`;
    }
    const personas = new Set(suyos.map((m) => m.asistente)).size;
    if (reto.personas !== undefined && !conexiones.has(reto.numero) && personas !== reto.personas) {
      return `${reto.nombre}: el reporte dice ${formatNumero(reto.personas)} personas y los sellos, ${formatNumero(personas)}`;
    }
  }
  return null;
}

/** Las participaciones que no se anularon después. */
export function getVigentes(movimientos: readonly MovimientoPublico[]): MovimientoPublico[] {
  const anulados = new Set(movimientos.flatMap((m) => (m.anula === undefined ? [] : [m.anula])));
  return movimientos.filter((m) => m.tipo === 'reto' && !anulados.has(m.n));
}

function sumConteos(lotes: readonly ArchivoLote[]): Map<number, number> {
  const total = new Map<number, number>();
  for (const lote of lotes) {
    for (const [reto, n] of lote.conteos) total.set(reto, (total.get(reto) ?? 0) + n);
  }
  return total;
}
