import { fromHex } from '@pasitos/firmas';
import type { ReporteAComparar } from './comparar';
import type {
  ArchivoLote,
  EvidenciaMinima,
  FuenteArchivos,
  ManifiestoVerificacion,
} from './formato';
import { createFuenteRed, type FuenteContrato, type RegistrosContrato } from './fuente-contrato';
import type { CierreSellado, FichaSellada, LecturaCierre } from './leer-cierre';
import {
  checkAncla,
  checkCadena,
  checkFirmas,
  checkLote,
  checkPersonas,
  checkSumas,
  checkTopes,
  formatNumero,
  getVigentes,
  type ResultadoFirmas,
} from './pasos';
import { checkFicha, checkReporteSellado, type ResultadoSellado } from './pasos-sellado';
import { mapDeA } from './pedidos';

/**
 * Solo `no_coincide` es una falla. `no_disponible`: no se publica, para proteger a las personas.
 * `corregido`: lo sellado está bien y este reporte es una versión posterior, que lo dice.
 */
export type EstadoPaso =
  'coincide' | 'corregido' | 'no_coincide' | 'no_disponible' | 'sin_respuesta';

/** El 8 y el 9 solo están si el reporte se selló al cerrar (HU-M431). */
export type NumeroPaso = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9;

export interface PasoVerificado {
  readonly numero: NumeroPaso;
  readonly estado: EstadoPaso;
  /** Qué se comprobó, o qué no coincide. */
  readonly detalle: string;
  /** Lo que conviene saber sin ser una falla: un reto que se corrigió durante el evento. */
  readonly notas?: readonly string[];
}

export interface ResumenReto {
  readonly numero: number;
  readonly participaciones: number;
  readonly conFirma: number;
}

export interface ResultadoVerificacion {
  /** `parcial`: algo no se pudo leer, o se comparó con la copia de Pasitos. */
  readonly estado: 'coincide' | 'corregido' | 'parcial' | 'no_coincide';
  /** Evento de menos de 30 personas: sin el detalle, a propósito (D60). */
  readonly pequeno: boolean;
  /** `copia`: con la evidencia que guardó Pasitos. No es una comprobación independiente. */
  readonly fuente: 'contrato' | 'historial' | 'copia' | null;
  readonly contrato: string;
  /** El código del contrato. `null` si la red ya no lo tiene. */
  readonly wasmHash: string | null;
  readonly lotes: number;
  readonly pasos: readonly PasoVerificado[];
  /** De los retos del reporte. Vacío en un evento pequeño. */
  readonly retos: readonly ResumenReto[];
}

export interface Avance {
  readonly fase: 'lotes' | 'sellos' | 'firmas';
  readonly hechos: number;
  readonly total: number;
}

export interface OpcionesVerificacion {
  readonly archivos: FuenteArchivos;
  readonly contrato?: FuenteContrato;
  /** Los números que muestra la página. Sin ellos, los del manifiesto. */
  readonly reporte?: ReporteAComparar;
  /** Todo lo que muestra la página, en su versión pública (T-M417). Sin ellos, los de `archivos`. */
  readonly datos?: unknown;
  readonly onAvance?: (avance: Avance) => void;
}

/** Los lotes de este reporte todavía no están publicados: no hay detalle que comprobar. */
export class SinDetalle extends Error {}

const A_LA_VEZ = 4;

export function toReporteAComparar(manifiesto: ManifiestoVerificacion): ReporteAComparar {
  const { reporte } = manifiesto;
  return { ...reporte, anuladas: new Map(reporte.anuladas.map((a) => [a.numero, a.total])) };
}

/**
 * *Verificar este reporte* (HU-403 §3): con los lotes públicos y lo que guarda Stellar, sin la base.
 * Lanza `SinDetalle` si no hay lotes publicados, o `SinRespuesta` si no se pudo leer el manifiesto.
 */
export async function verifyReporte(
  opciones: OpcionesVerificacion,
): Promise<ResultadoVerificacion> {
  const { archivos, contrato = createFuenteRed(), onAvance } = opciones;
  const manifiesto = await archivos.getManifiesto();
  if (!manifiesto.detalle) throw new SinDetalle('Los lotes todavía no están publicados');
  const pequeno = manifiesto.detalle === 'hojas';
  const reporte = opciones.reporte ?? toReporteAComparar(manifiesto);
  const pasos: PasoVerificado[] = [];
  const add = (numero: NumeroPaso, estado: EstadoPaso, detalle: string) =>
    pasos.push({ numero, estado, detalle });
  /** Con el problema, no coincide; sin él, coincide. */
  const addResultado = (numero: NumeroPaso, problema: string | null, detalle: string) =>
    add(numero, problema ? 'no_coincide' : 'coincide', problema ?? detalle);

  // La copia de Pasitos se descarga solo si hace falta.
  let copia: Promise<EvidenciaMinima | null> | undefined;
  const readCopia = () =>
    (copia ??= manifiesto.conEvidencia
      ? archivos.getEvidencia().then(
          (e) => (e?.contrato === manifiesto.contrato ? e : null),
          () => null,
        )
      : Promise.resolve(null));

  // 1. El contrato.
  const lectura = await contrato.readCierre(manifiesto.contrato, manifiesto.txCierre);
  const { cierre, fuente, usaCopia } = await resolveCierre(lectura, readCopia);
  if (lectura.estado === 'sin_cerrar') {
    add(1, 'no_coincide', 'El contrato no está cerrado');
  } else if (lectura.estado === 'leido' && lectura.codigoConocido === false) {
    add(1, 'no_coincide', 'El código del contrato no es el que publica Pasitos');
  } else if (lectura.estado === 'leido') {
    add(1, 'coincide', 'El contrato del evento está cerrado: ya no acepta cambios');
  } else {
    add(
      1,
      'sin_respuesta',
      cierre
        ? 'Stellar no respondió: se usó la copia que Pasitos guardó al cerrar'
        : 'La red de Stellar no respondió',
    );
  }

  // 2. Cada lote por separado.
  const total = manifiesto.lotes;
  let bajados = 0;
  const leidos = await mapDeA(
    Array.from({ length: total }, (_, i) => i + 1),
    A_LA_VEZ,
    async (numero) => {
      const lote = await archivos.getLote(numero).catch(() => null);
      const problema = lote ? await checkLote(lote, numero, manifiesto) : null;
      onAvance?.({ fase: 'lotes', hechos: ++bajados, total });
      return { lote, problema };
    },
  );
  const lotes = leidos.flatMap((l) => (l.lote ? [l.lote] : []));
  const modificado = leidos.find((l) => l.problema)?.problema ?? null;
  const falta = leidos.findIndex((l) => !l.lote) + 1;
  if (modificado) add(2, 'no_coincide', modificado);
  else if (falta) add(2, 'sin_respuesta', `No se pudieron descargar los datos del sello ${falta}`);
  else
    add(
      2,
      'coincide',
      total === 1
        ? 'Los datos publicados son los del sello'
        : `Los datos publicados son los de los ${total} sellos`,
    );

  // Sin todos los lotes, o con uno roto, lo que sigue no se puede calcular.
  const completos = !falta && lotes.every(hasForma);
  const sinDatos = (numero: NumeroPaso) =>
    add(numero, 'sin_respuesta', 'No se pudo comprobar: falta un paso anterior');

  // 3. La cadena.
  if (completos && cierre) {
    const problema = await checkCadena(lotes, manifiesto.idHash, cierre);
    addResultado(3, problema, 'Los sellos están todos y en orden, hasta el último');
  } else sinDatos(3);

  // 4. Lo que recibió Stellar, lote por lote.
  if (completos) {
    add(
      4,
      ...(await checkSellos(lotes, manifiesto, usaCopia ? null : contrato, readCopia, onAvance)),
    );
  } else sinDatos(4);

  // 5 y 6. Los registros del contrato: topes y llaves de las pantallas.
  const registros = completos
    ? await readRegistros(lotes, manifiesto, usaCopia ? null : contrato, readCopia)
    : null;
  let firmas: ResultadoFirmas | null = null;
  if (pequeno) {
    add(5, 'no_disponible', 'No se publica el detalle: participaron menos de 30 personas');
  } else if (registros) {
    onAvance?.({ fase: 'firmas', hechos: 0, total: 1 });
    firmas = await checkFirmas(lotes, registros.datos.pantallas);
    addResultado(5, firmas.problema, formatFirmas(firmas));
  } else sinDatos(5);
  const movimientos = completos ? lotes.flatMap((l) => l.movimientos ?? []) : [];
  if (registros) {
    const problema =
      checkTopes(lotes, registros.datos.retos, manifiesto) ??
      checkPersonas(movimientos, manifiesto);
    addResultado(
      6,
      problema,
      pequeno ? 'Ningún reto pasó su tope' : 'Ningún reto pasó su tope ni sus veces por persona',
    );
  } else sinDatos(6);

  // 7. Las sumas.
  if (completos && cierre) {
    const problema = checkSumas(lotes, cierre, reporte, manifiesto);
    addResultado(7, problema, 'Los números del reporte salen de los datos sellados');
  } else sinDatos(7);

  // 8 y 9. Solo si el contrato guardó esos sellos: en los pilotos no se preguntan.
  if (cierre?.reporte !== undefined || (!cierre && manifiesto.sellado)) {
    const datos =
      opciones.datos ?? (await archivos.getDatosReporte?.().catch(() => null)) ?? undefined;
    const deRed = usaCopia ? null : contrato;
    const ficha = await resolveFicha(
      lectura,
      manifiesto,
      deRed,
      usaCopia ? await readCopia() : null,
    );
    const marca = getMarca(datos);
    const resultados: [NumeroPaso, ResultadoSellado | null][] = [
      [
        8,
        manifiesto.ficha && ficha
          ? await checkFicha(
              manifiesto,
              manifiesto.ficha,
              ficha,
              { retos: reporte.retos, ...(marca === undefined ? {} : { marca }) },
              deRed,
            )
          : null,
      ],
      [
        9,
        manifiesto.sellado && cierre?.reporte
          ? await checkReporteSellado(manifiesto, manifiesto.sellado, cierre.reporte, datos)
          : manifiesto.selladoEnUnaPieza
            ? {
                estado: 'no_disponible',
                detalle:
                  'El reporte completo se selló en una sola pieza y aquí se muestra solo una parte: se comprobaron los totales y los sellos',
              }
            : null,
      ],
    ];
    for (const [numero, resultado] of resultados) {
      if (resultado) pasos.push({ numero, ...resultado });
      else sinDatos(numero);
    }
  }

  const conCopia = usaCopia || (registros?.deCopia ?? false);
  const estado = pasos.some((p) => p.estado === 'no_coincide')
    ? 'no_coincide'
    : conCopia || pasos.some((p) => p.estado === 'sin_respuesta')
      ? 'parcial'
      : pasos.some((p) => p.estado === 'corregido')
        ? 'corregido'
        : 'coincide';
  return {
    estado,
    pequeno,
    fuente: conCopia ? 'copia' : fuente,
    contrato: manifiesto.contrato,
    wasmHash: lectura.estado === 'leido' ? (lectura.wasmHash ?? null) : null,
    lotes: total,
    pasos,
    retos: movimientos.length > 0 ? getResumenRetos(movimientos, reporte) : [],
  };
}

/** Que se pueda recorrer sin sorpresas. Si no, el paso 2 ya lo marcó. */
function hasForma(lote: ArchivoLote): boolean {
  const hex = /^[0-9a-f]{64}$/;
  return (
    [lote.raiz, lote.huella, lote.huellaAnterior].every((h) => hex.test(h)) &&
    Array.isArray(lote.conteos) &&
    (Array.isArray(lote.movimientos) || Array.isArray(lote.hojas))
  );
}

async function resolveCierre(
  lectura: LecturaCierre,
  readCopia: () => Promise<EvidenciaMinima | null>,
): Promise<{
  cierre: CierreSellado | null;
  fuente: ResultadoVerificacion['fuente'];
  usaCopia: boolean;
}> {
  if (lectura.estado === 'leido') {
    return { cierre: lectura.cierre, fuente: lectura.fuente, usaCopia: false };
  }
  const copiado = lectura.estado === 'sin_cerrar' ? null : (await readCopia())?.estado.cierre;
  if (!copiado) return { cierre: null, fuente: null, usaCopia: false };
  const { totales } = copiado;
  return {
    fuente: 'copia',
    usaCopia: true,
    cierre: {
      cerradoAt: new Date(copiado.cerradoAt * 1000).toISOString(),
      lotes: copiado.nFinal,
      huellaFinal: copiado.huellaFinal,
      ...(copiado.reporte ? { reporte: copiado.reporte } : {}),
      participaciones: new Map(
        Object.entries(totales.participaciones).map(([n, total]) => [Number(n), total]),
      ),
      puntos: {
        ganados: Number(totales.ganados),
        canjeados: Number(totales.canjeados),
        ajustados: Number(totales.ajustados),
        vencidos: Number(totales.vencidos),
      },
    },
  };
}

/** En el reporte de un sponsor, su nombre: todos sus retos tienen que ser de esa marca. */
function getMarca(datos: unknown): string | undefined {
  const sponsor = (datos as { sponsor?: { nombre?: unknown } } | undefined)?.sponsor;
  return typeof sponsor?.nombre === 'string' ? sponsor.nombre : undefined;
}

/** La ficha del contrato. Si la red ya lo archivó, la de la última transacción que la selló. */
async function resolveFicha(
  lectura: LecturaCierre,
  { contrato: contratoId, ficha }: ManifiestoVerificacion,
  contrato: FuenteContrato | null,
  copia: EvidenciaMinima | null,
): Promise<FichaSellada | null> {
  if (lectura.estado === 'leido' && lectura.ficha) return lectura.ficha;
  if (copia?.estado.ficha) {
    const { raiz, version, selladaAt } = copia.estado.ficha;
    const inicio = copia.estado.evento?.inicio;
    return {
      raiz,
      version,
      selladaAt: new Date(selladaAt * 1000).toISOString(),
      ...(inicio === undefined ? {} : { inicioAt: new Date(inicio * 1000) }),
    };
  }
  if (!contrato || !ficha?.tx) return null;
  const leida = await contrato.readFicha(contratoId, ficha.tx).catch(() => null);
  return leida && { ...leida, version: ficha.versiones };
}

async function checkSellos(
  lotes: readonly ArchivoLote[],
  manifiesto: ManifiestoVerificacion,
  contrato: FuenteContrato | null,
  readCopia: () => Promise<EvidenciaMinima | null>,
  onAvance: OpcionesVerificacion['onAvance'],
): Promise<[EstadoPaso, string]> {
  const sinRespuesta: [EstadoPaso, string] = [
    'sin_respuesta',
    'La red no respondió por todas las transacciones de los sellos',
  ];
  if (!contrato) {
    // Con la copia solo se sabe qué transacción selló cada lote, no lo que recibió.
    const copia = await readCopia();
    const enCopia = new Map(copia?.transacciones.map((t) => [t.txHash, t.lote]));
    const mala = lotes.find((l) => l.tx !== null && (enCopia.get(l.tx) ?? l.lote) !== l.lote);
    return mala
      ? ['no_coincide', `Los datos del sello ${mala.lote} no son los que se sellaron`]
      : sinRespuesta;
  }
  let hechos = 0;
  const problemas = await mapDeA(lotes, A_LA_VEZ, async (lote) => {
    try {
      if (!lote.tx) return 'sin_respuesta' as const;
      const problema = checkAncla(lote, await contrato.readAncla(manifiesto.contrato, lote.tx));
      return problema ? { problema } : null;
    } catch {
      return 'sin_respuesta' as const;
    } finally {
      onAvance?.({ fase: 'sellos', hechos: ++hechos, total: lotes.length });
    }
  });
  for (const p of problemas) {
    if (p && p !== 'sin_respuesta') return ['no_coincide', p.problema];
  }
  return problemas.includes('sin_respuesta')
    ? sinRespuesta
    : ['coincide', 'Cada sello es el que recibió Stellar en su transacción'];
}

async function readRegistros(
  lotes: readonly ArchivoLote[],
  manifiesto: ManifiestoVerificacion,
  contrato: FuenteContrato | null,
  readCopia: () => Promise<EvidenciaMinima | null>,
): Promise<{ datos: RegistrosContrato; deCopia: boolean } | null> {
  const retos = [
    ...new Set([
      ...manifiesto.retos.map((r) => r.numero),
      ...lotes.flatMap((l) => l.conteos.map(([reto]) => reto)),
    ]),
  ];
  const pantallas = [
    ...new Set(
      lotes.flatMap((l) =>
        (l.movimientos ?? []).flatMap((m) => (m.qr && m.pantalla ? [m.pantalla] : [])),
      ),
    ),
  ];
  const datos = await contrato
    ?.readRegistros(manifiesto.contrato, retos, pantallas)
    .catch(() => null);
  if (datos) return { datos, deCopia: false };
  const copia = await readCopia();
  if (!copia) return null;
  return {
    deCopia: true,
    datos: {
      retos: new Map(Object.entries(copia.estado.retos).map(([n, r]) => [Number(n), r])),
      pantallas: new Map(
        Object.entries(copia.estado.pantallas).map(([n, p]) => [
          Number(n),
          { llave: fromHex(p.llavePublica), registradaAt: new Date(p.registradaAt * 1000) },
        ]),
      ),
    },
  };
}

function formatFirmas({ conFirma, sinQr, antesDelRegistro }: ResultadoFirmas): string {
  const partes = [
    conFirma === 1
      ? '1 participación tiene la firma de una pantalla del evento'
      : `${formatNumero(conFirma)} participaciones tienen la firma de una pantalla del evento`,
    ...(sinQr > 0
      ? [
          `${formatNumero(sinQr)} no ${sinQr === 1 ? 'lleva' : 'llevan'} QR (a mano, con foto, clave o código)`,
        ]
      : []),
    ...(antesDelRegistro > 0
      ? [
          `${formatNumero(antesDelRegistro)} son de una pantalla que se registró en Stellar un poco después`,
        ]
      : []),
  ];
  return partes.join('; ');
}

function getResumenRetos(
  movimientos: Parameters<typeof getVigentes>[0],
  reporte: ReporteAComparar,
): ResumenReto[] {
  const vigentes = getVigentes(movimientos);
  return reporte.retos.map(({ numero }) => {
    const suyos = vigentes.filter((m) => m.reto === numero);
    return {
      numero,
      participaciones: suyos.length,
      conFirma: suyos.filter((m) => m.qr).length,
    };
  });
}
