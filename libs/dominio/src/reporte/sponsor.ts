import { formatMiles } from './presentacion';
import {
  toRetoPublico,
  UMBRAL_TRAMO,
  type DatosReporte,
  type FranjaReporte,
  type RetoReporte,
  type StellarReporte,
} from './reporte';

/** Máximo de sponsors para armar el ZIP en memoria (HU-M113 §4). */
export const MAX_SPONSORS_ZIP = 50;

export interface PremioSponsorReporte {
  readonly nombre: string;
  readonly entregados: number;
  readonly stockTotal: number;
}

export interface FotosSponsorReporte {
  readonly enviadas: number;
  readonly aprobadas: number;
  readonly conAutorizacion: number;
}

/**
 * El reporte de un sponsor (HU-M113 §2): se calcula al pedirlo desde `reportes.datos` y consultas
 * de solo lectura. No contiene nombres ni datos de otros sponsors ni de asistentes.
 */
export interface DatosSponsor {
  readonly sponsor: {
    /** Solo en el panel; `toReporteSponsorPublico` lo quita (HU-M114 §3). */
    readonly id?: string;
    readonly nombre: string;
    /** HU-M422: qué es para el evento, y cómo lo precisa el organizador. */
    readonly relacion?: string;
    readonly etiqueta?: string | null;
    readonly logo: string | null;
    readonly stand: {
      readonly nombre: string;
      readonly numeroMapa: number | null;
    } | null;
  };
  readonly evento: {
    readonly nombre: string;
    readonly organizacion: string;
    readonly tipo: string;
    readonly zonaHoraria: string;
    readonly inicioAt: string;
    readonly finAt: string;
    readonly lugar: string | null;
    readonly presentes: number;
    readonly pequeno: boolean;
    readonly generadoAt: string;
  };
  readonly resumen: {
    readonly personas: number | null;
    readonly alcancePorcentaje: number | null;
    readonly participaciones: number;
    readonly retos: number;
  };
  readonly porReto: readonly RetoReporte[];
  /** Personas distintas por hora en los retos de este sponsor (`null` si evento pequeño). */
  readonly franjas: readonly FranjaReporte[] | null;
  /** Solo si tiene retos de foto; solo cantidades, sin imágenes ni enlaces. */
  readonly fotos: FotosSponsorReporte | null;
  /** Solo premios con `sponsor_id = sponsor.id` (T-M105). */
  readonly premios: readonly PremioSponsorReporte[];
  /**
   * Presentes de los grupos de **sus** retos, para el alcance de los retos de grupo (HU-M101).
   * Nada más del evento: ni los otros grupos ni sus participaciones (`toGruposSponsor`).
   */
  readonly porGrupo: readonly GrupoSponsorReporte[] | null;
  /**
   * HU-M406 §1: cuántas personas completaron cada ruta de este sponsor. Falta en los reportes de
   * antes y en un evento pequeño.
   */
  readonly rutas?: readonly RutaSponsorReporte[];
}

export interface RutaSponsorReporte {
  readonly nombre: string;
  readonly completaron: number;
}

/** *"62 personas completaron «Ruta de Marca Uno»."* */
export function formatRutaSponsor({ nombre, completaron }: RutaSponsorReporte): string {
  if (completaron === 0) return `Nadie completó «${nombre}» todavía.`;
  return completaron === 1
    ? `1 persona completó «${nombre}».`
    : `${formatMiles(completaron)} personas completaron «${nombre}».`;
}

export interface GrupoSponsorReporte {
  readonly nombre: string;
  readonly presentes: number;
}

/**
 * Los grupos que el reporte de un sponsor necesita: solo los de sus retos y solo sus presentes.
 * El reporte de un sponsor no lleva datos generales del evento (HU-M113 §2, HU-M115).
 */
export function toGruposSponsor(
  porGrupo: readonly GrupoSponsorReporte[] | null,
  porReto: readonly RetoReporte[],
): readonly GrupoSponsorReporte[] | null {
  if (!porGrupo) return null;
  const usados = new Set(porReto.flatMap((r) => (r.grupo ? [r.grupo] : [])));
  return porGrupo
    .filter((g) => usados.has(g.nombre))
    .map((g) => ({ nombre: g.nombre, presentes: g.presentes }));
}

export interface ReporteSponsor {
  readonly datos: DatosSponsor;
  readonly stellar: StellarReporte;
}

export interface ReporteSponsorPanel extends ReporteSponsor {
  readonly publico: boolean;
  readonly enlacePublico: string | null;
  readonly compartible: boolean;
}

export interface ResumenSponsorLista {
  readonly id: string;
  readonly nombre: string;
  readonly logo: string | null;
  readonly retos: number;
  readonly participaciones: number;
  readonly personas: number | null;
  readonly alcancePorcentaje: number | null;
  readonly publico: boolean;
  readonly enlacePublico: string | null;
}

/** Nombre seguro para el archivo del sponsor dentro del ZIP (`reporte-<slug>-<sponsor>.pdf`). */
export function toSlugArchivoSponsor(nombre: string): string {
  const limpio = nombre
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  return limpio || 'sponsor';
}

function omitKeysSponsor<T extends object, K extends keyof T>(
  objeto: T,
  claves: readonly K[],
): Omit<T, K> {
  const copia = { ...objeto };
  for (const clave of claves) delete copia[clave];
  return copia;
}

/**
 * Versión pública del reporte de un sponsor (HU-M114 §3): quita identificadores internos (`id`,
 * `sponsorId`, `lugarId`) y enmascara las horas con menos de 5 personas activas.
 */
export function toReporteSponsorPublico(datos: DatosSponsor): DatosSponsor {
  return {
    ...datos,
    sponsor: omitKeysSponsor(datos.sponsor, ['id']),
    porReto: datos.porReto.map(toRetoPublico),
    porGrupo: toGruposSponsor(datos.porGrupo, datos.porReto),
    franjas: datos.franjas
      ? datos.franjas.map((f) => {
          const reservada = Boolean(f.reservada) || (f.activos > 0 && f.activos < UMBRAL_TRAMO);
          return reservada
            ? { hora: f.hora, checkIns: 0, activos: 0, reservada: true }
            : { hora: f.hora, checkIns: f.checkIns, activos: f.activos };
        })
      : null,
  };
}
