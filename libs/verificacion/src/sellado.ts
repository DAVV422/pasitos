import {
  buildHojaConEtiqueta,
  buildPruebaInclusion,
  buildRaiz,
  fromHex,
  toHex,
  verifyPruebaInclusion,
  type PasoPrueba,
} from '@pasitos/firmas';

/** Qué es un reto y de quién (T-M416). Con su sal: sin ella se podrían adivinar las de otros. */
export interface HojaFicha {
  readonly numero: number;
  readonly nombre: string;
  readonly tipo: string;
  readonly sponsor: string | null;
  readonly lugar: string | null;
  readonly sal: string;
}

/** Los datos de un reto que van en la ficha. */
export type RetoFicha = Omit<HojaFicha, 'sal'>;

const buildHojaFicha = (hoja: HojaFicha) => buildHojaConEtiqueta('PASITOS-FICHA-v1', hoja);

/** La raíz que se guarda en el contrato. Siempre la misma para los mismos retos. */
export async function buildRaizFicha(hojas: readonly HojaFicha[]): Promise<string> {
  return toHex(await buildRaiz(await Promise.all(hojas.map(buildHojaFicha))));
}

/** La prueba de que cada reto pedido está en la ficha, sin mostrar los demás. */
export async function buildPruebasFicha(
  hojas: readonly HojaFicha[],
  numeros: ReadonlySet<number>,
): Promise<Map<number, PasoPrueba[]>> {
  const hashes = await Promise.all(hojas.map(buildHojaFicha));
  const pruebas = new Map<number, PasoPrueba[]>();
  for (const [i, { numero }] of hojas.entries()) {
    if (numeros.has(numero)) pruebas.set(numero, await buildPruebaInclusion(hashes, i));
  }
  return pruebas;
}

export async function verifyHojaFicha(
  hoja: HojaFicha,
  prueba: readonly PasoPrueba[],
  raiz: string,
): Promise<boolean> {
  return verifyPruebaInclusion(await buildHojaFicha(hoja), prueba, fromHex(raiz));
}

/** Un reporte como estaba al cerrar (T-M417), con lo que hace falta para comprobarlo. */
export interface ReporteSellado {
  readonly datos: unknown;
  readonly sal: string;
  readonly prueba: readonly PasoPrueba[];
}

/**
 * Con menos reportes, el árbol se completa con hojas al azar: por el largo de la prueba, un sponsor no
 * sabe cuántos hay (T-M417 §Criterios).
 */
const HOJAS_MINIMAS = 64;

export const getHojasReportes = (cantidad: number): number => {
  let total = HOJAS_MINIMAS;
  while (total < cantidad) total *= 2;
  return total;
};

const buildHojaReporte = (datos: unknown, sal: string) =>
  buildHojaConEtiqueta('PASITOS-REPORTE-v1', { datos, sal });

/**
 * La raíz de los reportes y la prueba de cada uno. Las hojas van ordenadas por su hash, para que la
 * posición no diga nada. `relleno`: hashes de más, en hex, hasta completar `getHojasReportes`.
 */
export async function sealReportes(
  reportes: readonly { readonly datos: unknown; readonly sal: string }[],
  relleno: readonly string[],
): Promise<{ raiz: string; pruebas: PasoPrueba[][] }> {
  const propias = await Promise.all(
    reportes.map(async (r) => toHex(await buildHojaReporte(r.datos, r.sal))),
  );
  const orden = [...propias, ...relleno].sort();
  const hojas = orden.map(fromHex);
  const pruebas: PasoPrueba[][] = [];
  for (const hash of propias) {
    pruebas.push(await buildPruebaInclusion(hojas, orden.indexOf(hash)));
  }
  return { raiz: toHex(await buildRaiz(hojas)), pruebas };
}

export async function verifyReporteSellado(sellado: ReporteSellado, raiz: string) {
  const hoja = await buildHojaReporte(sellado.datos, sellado.sal);
  return verifyPruebaInclusion(hoja, sellado.prueba, fromHex(raiz));
}

/**
 * Lo que puede cambiar después del cierre y no se sella: cuándo se generó, las imágenes, y las fotos con
 * autorización, porque la persona puede retirarla.
 */
const NO_SE_SELLA: ReadonlySet<string> = new Set([
  'generadoAt',
  'logo',
  'planoUrl',
  'conAutorizacion',
]);

/**
 * El reporte sellado como lo muestra la página: el simple con sus secciones (HU-M513 §4.1). Cada parte
 * trae solo sus campos, y reemplaza los que el simple tiene vacíos.
 */
export function joinSellado(datos: unknown, partes: readonly ReporteSellado[] = []): unknown {
  return partes.reduce<unknown>((actual, { datos: parte }) => {
    if (!isObjeto(actual) || !isObjeto(parte)) return actual;
    const suyos = Object.entries(parte).filter(([clave]) => clave !== 'seccion');
    return suyos.reduce<Record<string, unknown>>((unido, [clave, valor]) => {
      const antes = unido[clave];
      return {
        ...unido,
        [clave]: isObjeto(antes) && isObjeto(valor) ? { ...antes, ...valor } : valor,
      };
    }, actual);
  }, datos);
}

/** Los datos de un reporte público, sin lo que puede cambiar después. */
export function toDatosSellados(datos: unknown): unknown {
  if (Array.isArray(datos)) return datos.map(toDatosSellados);
  if (typeof datos !== 'object' || datos === null) return datos;
  return Object.fromEntries(
    Object.entries(datos)
      .filter(([clave, valor]) => !NO_SE_SELLA.has(clave) && valor !== undefined)
      .map(([clave, valor]) => [clave, toDatosSellados(valor)]),
  );
}

export interface DiferenciasReporte {
  /** *invitados: 130 (sellado: 120)*. */
  readonly cambios: readonly string[];
  /** Lo que muestra la página y no existía al cerrar: un formato más nuevo. No está sellado. */
  readonly nuevos: readonly string[];
}

/** Compara lo que muestra la página con lo sellado, campo por campo. */
export function diffReporteSellado(mostrado: unknown, sellado: unknown): DiferenciasReporte {
  const cambios: string[] = [];
  const nuevos: string[] = [];
  const compare = (ahora: unknown, antes: unknown, clave: string, de: string): void => {
    if (ahora === antes) return;
    const nombre = `${de}${toPalabras(clave)}`;
    if (Array.isArray(ahora) && Array.isArray(antes)) {
      if (ahora.length !== antes.length) {
        cambios.push(`${nombre}: ${ahora.length} (sellado: ${antes.length})`);
        return;
      }
      ahora.forEach((valor, i) => compare(valor, antes[i], clave, getDe(antes[i]) ?? de));
      return;
    }
    if (isObjeto(ahora) && isObjeto(antes)) {
      for (const [campo, valor] of Object.entries(ahora)) {
        if (campo in antes) compare(valor, antes[campo], campo, de);
        else if (valor !== null) nuevos.push(`${de}${toPalabras(campo)}`);
      }
      return;
    }
    cambios.push(`${nombre}: ${toTexto(ahora)} (sellado: ${toTexto(antes)})`);
  };
  compare(omitVersion(toDatosSellados(mostrado)), omitVersion(sellado), 'reporte', '');
  return { cambios: [...new Set(cambios)], nuevos: [...new Set(nuevos)] };
}

/** La versión del formato no es un número del reporte: puede subir sin que nada haya cambiado. */
function omitVersion(datos: unknown): unknown {
  if (!isObjeto(datos)) return datos;
  return Object.fromEntries(Object.entries(datos).filter(([clave]) => clave !== 'version'));
}

function isObjeto(valor: unknown): valor is Record<string, unknown> {
  return typeof valor === 'object' && valor !== null && !Array.isArray(valor);
}

/** De qué fila es: *«Visita al stand», participaciones*. */
function getDe(fila: unknown): string | null {
  return isObjeto(fila) && typeof fila['nombre'] === 'string' ? `«${fila['nombre']}», ` : null;
}

/** `conAutorizacion` → *con autorizacion*. */
const toPalabras = (clave: string) =>
  clave.replace(/([A-Z])/g, (letra) => ` ${letra.toLowerCase()}`);

const toTexto = (valor: unknown): string =>
  valor === null || valor === undefined
    ? 'nada'
    : typeof valor === 'string'
      ? `«${valor}»`
      : typeof valor === 'object'
        ? 'otros datos'
        : String(valor);
