/**
 * Listas para sorteos (HU-M210): las filas de cada hoja del Excel, a partir de datos ya leídos.
 * No toca la base ni arma el archivo: el API junta los datos y el `.xlsx` lo arma
 * `common/archivos/xlsx.ts`. Así las reglas se prueban sin base y sin ZIP.
 */

/** Cómo armar las filas: una por persona, o una por cada vez que cumplió o canjeó (un boleto). */
export const FILAS_LISTA_SORTEO = ['persona', 'vez'] as const;
export type FilasListaSorteo = (typeof FILAS_LISTA_SORTEO)[number];

/** Una celda: texto, número, fecha o vacía. */
export type CeldaSorteo = string | number | Date | null;

export interface ColumnaSorteo {
  readonly titulo: string;
  /** En caracteres, como lo mide Excel. */
  readonly ancho: number;
}

export interface HojaSorteo {
  readonly nombre: string;
  readonly columnas: readonly ColumnaSorteo[];
  readonly filas: readonly (readonly CeldaSorteo[])[];
  /** Encabezado fijo y con filtros (todas menos *Acerca de*). */
  readonly tabla: boolean;
}

/** Los datos de la persona que van en todas las hojas. */
export interface PersonaSorteo {
  readonly codigo: string;
  readonly nombre: string;
  readonly email: string | null;
  /** El carnet descifrado; `null` si no lo registró o ya se borró (HU-409). */
  readonly ci: string | null;
  readonly ciVerificado: boolean;
  readonly celular: string | null;
}

/** Por qué la celda *Carnet* está como está (decidido el 11/12: la celda vacía, el motivo aparte). */
export type EstadoCarnet =
  'Verificado' | 'Sin verificar' | 'Verificado, número borrado' | 'No lo registró';

export function getEstadoCarnet(persona: Pick<PersonaSorteo, 'ci' | 'ciVerificado'>): EstadoCarnet {
  if (persona.ci) return persona.ciVerificado ? 'Verificado' : 'Sin verificar';
  return persona.ciVerificado ? 'Verificado, número borrado' : 'No lo registró';
}

const COLUMNAS_PERSONA: readonly ColumnaSorteo[] = [
  { titulo: 'Código', ancho: 10 },
  { titulo: 'Nombre', ancho: 32 },
  { titulo: 'Correo', ancho: 32 },
  { titulo: 'Carnet', ancho: 16 },
  { titulo: 'Estado del carnet', ancho: 26 },
  { titulo: 'Celular', ancho: 16 },
];

const COLUMNA_NUMERO: ColumnaSorteo = { titulo: 'N.º', ancho: 7 };
const ANCHO_FECHA = 18;

function toCeldasPersona(persona: PersonaSorteo): CeldaSorteo[] {
  return [
    persona.codigo,
    persona.nombre,
    persona.email,
    persona.ci,
    getEstadoCarnet(persona),
    persona.celular,
  ];
}

/** Por fecha y, si empatan, por código: el mismo orden en cada descarga. */
function compareFechaCodigo(
  a: { readonly fecha: Date; readonly codigo: string },
  b: { readonly fecha: Date; readonly codigo: string },
): number {
  return a.fecha.getTime() - b.fecha.getTime() || a.codigo.localeCompare(b.codigo);
}

function getMinimo(fechas: readonly Date[]): Date {
  return fechas.reduce((min, f) => (f < min ? f : min));
}

function getMaximo(fechas: readonly Date[]): Date {
  return fechas.reduce((max, f) => (f > max ? f : max));
}

// ── Cumplieron (desde un reto) ───────────────────────────────────────────────

/** Una persona y cada vez que cumplió el reto (sus movimientos `reto` sin anular). */
export interface CumplimientoSorteo {
  readonly persona: PersonaSorteo;
  readonly fechas: readonly Date[];
}

/** HU-M210 §2 y §3: la hoja *Cumplieron*. Las personas sin fechas no entran. */
export function buildHojaCumplieron(
  cumplimientos: readonly CumplimientoSorteo[],
  filas: FilasListaSorteo,
): HojaSorteo {
  const conFechas = cumplimientos.filter((c) => c.fechas.length > 0);
  if (filas === 'vez') {
    const veces = conFechas
      .flatMap((c) =>
        c.fechas.map((fecha) => ({ persona: c.persona, fecha, codigo: c.persona.codigo })),
      )
      .sort(compareFechaCodigo);
    return {
      nombre: 'Cumplieron',
      tabla: true,
      columnas: [COLUMNA_NUMERO, ...COLUMNAS_PERSONA, { titulo: 'Cumplió el', ancho: ANCHO_FECHA }],
      filas: veces.map((v, i) => [i + 1, ...toCeldasPersona(v.persona), v.fecha]),
    };
  }
  const personas = conFechas
    .map((c) => ({
      persona: c.persona,
      codigo: c.persona.codigo,
      fecha: getMinimo(c.fechas),
      ultima: getMaximo(c.fechas),
      veces: c.fechas.length,
    }))
    .sort(compareFechaCodigo);
  return {
    nombre: 'Cumplieron',
    tabla: true,
    columnas: [
      ...COLUMNAS_PERSONA,
      { titulo: 'Veces', ancho: 8 },
      { titulo: 'Primera vez', ancho: ANCHO_FECHA },
      { titulo: 'Última vez', ancho: ANCHO_FECHA },
    ],
    filas: personas.map((p) => [...toCeldasPersona(p.persona), p.veces, p.fecha, p.ultima]),
  };
}

// ── Canjearon (desde un premio) ──────────────────────────────────────────────

/** Un canje confirmado que tiene el premio. */
export interface CanjePremioSorteo {
  readonly comprobante: string;
  readonly fecha: Date;
  /** Cuántas unidades del premio en ese canje (1 a 20). */
  readonly cantidad: number;
}

export interface CanjesPersonaSorteo {
  readonly persona: PersonaSorteo;
  readonly canjes: readonly CanjePremioSorteo[];
}

/**
 * HU-M210 §2 y §3: la hoja *Canjearon*. Con `vez`, una fila por **unidad** (un canje de 2
 * son 2 boletos, con el mismo comprobante).
 */
export function buildHojaCanjearon(
  personas: readonly CanjesPersonaSorteo[],
  filas: FilasListaSorteo,
): HojaSorteo {
  const conCanjes = personas.filter((p) => p.canjes.length > 0);
  if (filas === 'vez') {
    const unidades = conCanjes
      .flatMap((p) =>
        p.canjes.flatMap((canje) =>
          Array.from({ length: Math.max(canje.cantidad, 1) }, () => ({
            persona: p.persona,
            codigo: p.persona.codigo,
            fecha: canje.fecha,
            comprobante: canje.comprobante,
          })),
        ),
      )
      .sort((a, b) => compareFechaCodigo(a, b) || a.comprobante.localeCompare(b.comprobante));
    return {
      nombre: 'Canjearon',
      tabla: true,
      columnas: [
        COLUMNA_NUMERO,
        ...COLUMNAS_PERSONA,
        { titulo: 'Comprobante', ancho: 12 },
        { titulo: 'Fecha del canje', ancho: ANCHO_FECHA },
      ],
      filas: unidades.map((u, i) => [i + 1, ...toCeldasPersona(u.persona), u.comprobante, u.fecha]),
    };
  }
  const resumen = conCanjes
    .map((p) => {
      const ordenados = [...p.canjes].sort((a, b) => a.fecha.getTime() - b.fecha.getTime());
      return {
        persona: p.persona,
        codigo: p.persona.codigo,
        fecha: ordenados[0]?.fecha ?? new Date(0),
        ultima: ordenados[ordenados.length - 1]?.fecha ?? new Date(0),
        cantidad: ordenados.reduce((suma, c) => suma + c.cantidad, 0),
        comprobantes: ordenados.map((c) => c.comprobante).join(', '),
      };
    })
    .sort(compareFechaCodigo);
  return {
    nombre: 'Canjearon',
    tabla: true,
    columnas: [
      ...COLUMNAS_PERSONA,
      { titulo: 'Cantidad', ancho: 10 },
      { titulo: 'Comprobantes', ancho: 22 },
      { titulo: 'Fecha del canje', ancho: ANCHO_FECHA },
    ],
    filas: resumen.map((r) => [
      ...toCeldasPersona(r.persona),
      r.cantidad,
      r.comprobantes,
      r.ultima,
    ]),
  };
}

// ── Cumplen el requisito (premio con requisito) ──────────────────────────────

/**
 * HU-M210 §3: la hoja *Cumplen el requisito*, siempre una fila por persona, por código. Quien
 * cumple y no canjeó sale con *No*: es el caso que esta hoja resuelve.
 */
export function buildHojaCumplenRequisito(
  personas: readonly PersonaSorteo[],
  canjearon: ReadonlySet<string>,
): HojaSorteo {
  return {
    nombre: 'Cumplen el requisito',
    tabla: true,
    columnas: [...COLUMNAS_PERSONA, { titulo: 'Canjeó el premio', ancho: 16 }],
    filas: [...personas]
      .sort((a, b) => a.codigo.localeCompare(b.codigo))
      .map((p) => [...toCeldasPersona(p), canjearon.has(p.codigo) ? 'Sí' : 'No']),
  };
}

// ── Acerca de ────────────────────────────────────────────────────────────────

export const AVISO_LISTA_SORTEO =
  'Tiene datos personales. Úsala solo para este sorteo, no la compartas y bórrala al terminar.';

export interface AcercaDeSorteo {
  readonly evento: string;
  readonly objeto:
    | { readonly tipo: 'reto'; readonly numero: number; readonly nombre: string }
    | { readonly tipo: 'premio'; readonly nombre: string };
  /** *"Pide: Trivia Marca Uno"* (solo premios con requisito). */
  readonly requisito: string | null;
  readonly filas: FilasListaSorteo;
  readonly descargadaEl: Date;
  readonly zonaHoraria: string;
  readonly descargadaPor: string;
  /** Las filas de cada hoja de datos, en orden. */
  readonly hojas: readonly { readonly nombre: string; readonly filas: number }[];
}

function formatFechaHora(fecha: Date, zonaHoraria: string): string {
  return new Intl.DateTimeFormat('es-BO', {
    timeZone: zonaHoraria,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })
    .format(fecha)
    .replace(',', '');
}

/** HU-M210 §3: la hoja *Acerca de*, sin datos de asistentes. */
export function buildHojaAcercaDe(datos: AcercaDeSorteo): HojaSorteo {
  const lista =
    datos.objeto.tipo === 'reto'
      ? `Reto ${String(datos.objeto.numero)} · ${datos.objeto.nombre}`
      : `Premio · ${datos.objeto.nombre}`;
  const unidad = datos.objeto.tipo === 'reto' ? 'vez que lo cumplió' : 'unidad canjeada';
  const filas: [string, string][] = [
    ['Evento', datos.evento],
    ['Lista de', lista],
    ...(datos.requisito ? [['Requisito del premio', datos.requisito] as [string, string]] : []),
    [
      'Filas',
      datos.filas === 'persona'
        ? 'Una por persona'
        : `Una por cada ${unidad} (cada una es un boleto)`,
    ],
    [
      'Descargada el',
      `${formatFechaHora(datos.descargadaEl, datos.zonaHoraria)} (${datos.zonaHoraria})`,
    ],
    ['Descargada por', datos.descargadaPor],
    ...datos.hojas.map((h) => [`Filas en «${h.nombre}»`, String(h.filas)] as [string, string]),
    [
      'Criterios',
      datos.objeto.tipo === 'reto'
        ? 'Sin retos anulados ni personas sacadas del evento.'
        : 'Solo canjes confirmados (sin pendientes, vencidos, cancelados ni anulados). Sin retos anulados ni personas sacadas del evento.',
    ],
    ['Aviso', AVISO_LISTA_SORTEO],
  ];
  return {
    nombre: 'Acerca de',
    tabla: false,
    columnas: [
      { titulo: 'Dato', ancho: 26 },
      { titulo: 'Valor', ancho: 90 },
    ],
    filas,
  };
}

// ── Nombre del archivo ───────────────────────────────────────────────────────

function toSlug(texto: string, porDefecto: string): string {
  const limpio = texto
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/, '');
  return limpio || porDefecto;
}

/** `sorteo-feria-2026-reto-12.xlsx` o `sorteo-feria-2026-premio-boleto-al-sorteo.xlsx`. */
export function buildNombreArchivoSorteo(
  eventoSlug: string,
  objeto: AcercaDeSorteo['objeto'],
): string {
  const evento = toSlug(eventoSlug, 'evento');
  const que =
    objeto.tipo === 'reto'
      ? `reto-${String(objeto.numero)}`
      : `premio-${toSlug(objeto.nombre, 'premio')}`;
  return `sorteo-${evento}-${que}.xlsx`;
}

// ── Textos del panel ─────────────────────────────────────────────────────────

/** El diálogo de *Descargar lista para sorteo* (HU-M210 §7). */
export const TEXTOS_LISTA_SORTEO = {
  accion: 'Descargar lista para sorteo',
  sinCumplir: 'Nadie lo cumplió todavía',
  sinCanjear: 'Nadie lo canjeó todavía',
  pregunta: '¿Cómo armar la lista?',
  persona: {
    titulo: 'Una fila por persona',
    reto: 'Cada persona aparece una vez, con cuántas veces lo cumplió.',
    premio: 'Cada persona aparece una vez, con cuántas unidades canjeó.',
  },
  vez: {
    titulo: 'Una fila por cada vez',
    reto: 'Cada vez que lo cumplió es un boleto: quien lo cumplió 3 veces aparece 3 veces.',
    premio: 'Cada unidad canjeada es un boleto: quien canjeó 2 aparece 2 veces.',
  },
  requisito: 'Incluye una hoja con quienes cumplen el requisito, lo hayan canjeado o no.',
  aviso:
    'Este archivo tiene datos personales: nombre, correo, carnet completo y celular. Úsalo solo para este sorteo, no lo compartas y bórralo al terminar. La descarga queda registrada.',
  descargar: 'Descargar',
} as const;
