import type { FichaManifiesto, ManifiestoVerificacion, SelladoManifiesto } from './formato';
import type { FuenteContrato } from './fuente-contrato';
import type { FichaSellada } from './leer-cierre';
import { diffReporteSellado, joinSellado, verifyHojaFicha, verifyReporteSellado } from './sellado';

export interface ResultadoSellado {
  readonly estado: 'coincide' | 'corregido' | 'no_coincide' | 'no_disponible' | 'sin_respuesta';
  readonly detalle: string;
  readonly notas?: readonly string[];
}

const MAX_CAMBIOS = 5;

const formatDia = (fecha: Date, zona: string) =>
  new Intl.DateTimeFormat('es-BO', { timeZone: zona, day: 'numeric', month: 'long' }).format(fecha);

const formatHora = (fecha: Date, zona: string) =>
  new Intl.DateTimeFormat('es-BO', {
    timeZone: zona,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(fecha);

const joinLista = (partes: readonly string[]) =>
  new Intl.ListFormat('es', { type: 'conjunction' }).format(partes);

/** 8. Cada reto era el que dice el reporte, y de esa marca, según la ficha sellada (T-M416). */
export async function checkFicha(
  manifiesto: ManifiestoVerificacion,
  ficha: FichaManifiesto,
  sellada: FichaSellada,
  mostrados: MostradosFicha,
  contrato: FuenteContrato | null,
): Promise<ResultadoSellado> {
  const mal = (detalle: string): ResultadoSellado => ({ estado: 'no_coincide', detalle });
  const vivos = new Map(ficha.actuales.map((r) => [r.numero, r]));
  const hojas = new Map(ficha.retos.map((r) => [r.hoja.numero, r]));
  for (const { numero, nombre, sponsor } of mostrados.retos) {
    const reto = hojas.get(numero);
    if (!reto) return mal(`El reto «${nombre}» no está en la ficha que se selló`);
    const { hoja, prueba } = reto;
    if (!(await verifyHojaFicha(hoja, prueba, sellada.raiz))) {
      return mal(`Los datos del reto «${nombre}» no son los que se sellaron`);
    }
    const ahora = vivos.get(numero);
    const otroNombre = [nombre, ahora?.nombre].find((n) => n !== undefined && n !== hoja.nombre);
    if (otroNombre !== undefined) {
      return mal(`El reto «${otroNombre}» se selló con otro nombre: «${hoja.nombre}»`);
    }
    const marcas = [sponsor, mostrados.marca, ahora?.sponsor].filter((s) => s !== undefined);
    if (marcas.some((s) => s !== hoja.sponsor)) {
      return mal(`El reto «${nombre}» se selló como de otra marca`);
    }
    if (ahora && (ahora.tipo !== hoja.tipo || ahora.lugar !== hoja.lugar)) {
      return mal(`El reto «${nombre}» se selló con otro tipo o en otro lugar`);
    }
  }

  const zona = manifiesto.zona ?? 'America/La_Paz';
  const fecha = await findDesde(manifiesto, ficha, sellada, contrato);
  const antes =
    fecha && sellada.inicioAt && fecha < sellada.inicioAt
      ? ', antes de que empezara el evento'
      : '';
  const notas = ficha.correcciones.map((c) => {
    const que = c.cambios.length > 0 ? ` (${joinLista(c.cambios)})` : '';
    const cuando = new Date(c.selladaAt);
    const tenia =
      c.participaciones === 0
        ? 'Todavía no tenía participaciones'
        : `Ya tenía ${c.participaciones} ${c.participaciones === 1 ? 'participación' : 'participaciones'}`;
    return `El reto «${c.nombre}» se corrigió el ${formatDia(cuando, zona)} a las ${formatHora(cuando, zona)}${que}. ${tenia}.`;
  });
  // El contrato cuenta cada versión: si Pasitos informa menos, falta decir una corrección.
  if (ficha.versiones < sellada.version) {
    notas.push(
      `El contrato recibió ${sellada.version} versiones de la ficha y Pasitos informa ${ficha.versiones}.`,
    );
  }
  return {
    estado: 'coincide',
    detalle:
      mostrados.retos.length === 0
        ? 'Este reporte no tiene retos que comparar'
        : fecha
          ? `Qué era cada reto quedó registrado el ${formatDia(fecha, zona)}${antes}`
          : 'Qué era cada reto es lo que quedó registrado en Stellar',
    ...(notas.length > 0 ? { notas } : {}),
  };
}

/** Lo que muestra la página de cada reto. `marca`: en el reporte de un sponsor, su nombre. */
export interface MostradosFicha {
  readonly retos: readonly {
    readonly numero: number;
    readonly nombre: string;
    readonly sponsor?: string | null;
  }[];
  readonly marca?: string;
}

/**
 * Desde cuándo los retos de este reporte están registrados así. La hora la pone la red: si la ficha se
 * selló varias veces, se lee la transacción de esa versión. `null` si no se pudo comprobar.
 */
async function findDesde(
  { contrato: contratoId }: ManifiestoVerificacion,
  ficha: FichaManifiesto,
  sellada: FichaSellada,
  contrato: FuenteContrato | null,
): Promise<Date | null> {
  const ultimo = ficha.retos.reduce((max, r) => Math.max(max, r.desde.version), 0);
  if (ultimo === 0) return null;
  if (ultimo >= sellada.version) return new Date(sellada.selladaAt);
  const deEsa = ficha.retos.filter((r) => r.desde.version === ultimo);
  const tx = deEsa[0]?.desde.tx;
  if (!tx || !contrato) return null;
  const leida = await contrato.readFicha(contratoId, tx).catch(() => null);
  if (!leida) return null;
  for (const { hoja, desde } of deEsa) {
    if (!(await verifyHojaFicha(hoja, desde.prueba, leida.raiz))) return null;
  }
  return new Date(leida.selladaAt);
}

/** 9. El reporte que se muestra es, completo, el que se selló al cerrar (T-M417). */
export async function checkReporteSellado(
  manifiesto: ManifiestoVerificacion,
  sellado: SelladoManifiesto,
  raiz: string,
  mostrado: unknown,
): Promise<ResultadoSellado> {
  const partes = await Promise.all(
    [sellado, ...(sellado.partes ?? [])].map((parte) => verifyReporteSellado(parte, raiz)),
  );
  if (partes.includes(false)) {
    return {
      estado: 'no_coincide',
      detalle: 'El reporte guardado al cerrar no es el que se selló',
    };
  }
  if (mostrado === undefined || mostrado === null) {
    return { estado: 'sin_respuesta', detalle: 'No se pudo leer el reporte para compararlo' };
  }
  const { cambios, nuevos } = diffReporteSellado(
    mostrado,
    joinSellado(sellado.datos, sellado.partes),
  );
  const notas =
    nuevos.length > 0
      ? [`Muestra datos que no existían al cerrar y no están sellados: ${joinLista(nuevos)}.`]
      : [];
  if (cambios.length === 0) {
    return {
      estado: 'coincide',
      detalle: 'El reporte es, completo, el mismo que se selló al cerrar',
      ...(notas.length > 0 ? { notas } : {}),
    };
  }
  const lista = [
    ...cambios.slice(0, MAX_CAMBIOS),
    ...(cambios.length > MAX_CAMBIOS ? [`y ${cambios.length - MAX_CAMBIOS} más`] : []),
  ].join('; ');
  if (!sellado.corregidoAt) {
    return {
      estado: 'no_coincide',
      detalle: `El reporte no es el que se selló al cerrar. ${lista}`,
    };
  }
  const dia = formatDia(new Date(sellado.corregidoAt), manifiesto.zona ?? 'America/La_Paz');
  return {
    estado: 'corregido',
    detalle: `Esta versión se corrigió el ${dia}, después de sellarse. ${lista}`,
    ...(notas.length > 0 ? { notas } : {}),
  };
}
