import { UMBRAL_EVENTO_PEQUENO, UMBRAL_TRAMO, type DatosReporte } from './reporte';

/**
 * Funciones puras y textos compartidos para mostrar el reporte igual en el panel, el sitio público
 * y el PDF (T-M103). Todos los textos de `TEXTOS_REPORTE` son Latin-1 (WinAnsi) para que entren
 * sin `?` en el PDF.
 */

export const UMBRAL_CUPO_VISIBLE = 0.8;

/** Una hora con menos personas activas es reservada en lo público (HU-M106). */
export const UMBRAL_FRANJA = UMBRAL_TRAMO;

export const TEXTOS_REPORTE = {
  presentes: 'Presentes',
  tasaAsistencia: 'Tasa de asistencia',
  conReto: 'Hicieron al menos un reto',
  participaciones: 'Participaciones',
  premiosEntregados: 'Premios entregados',
  personasActivasPorHora: 'Personas activas por hora',
  participacionesPorReto: 'Participaciones por reto',
  eventoDePrueba: 'Evento de prueba',
  avisoEventoPequeno: `Evento con menos de ${UMBRAL_EVENTO_PEQUENO} personas: por privacidad se muestran solo los totales.`,
  avisoTramoPequeno: `En este tramo hubo menos de ${UMBRAL_TRAMO} personas activas: por privacidad se muestran solo los totales.`,
} as const;

const FORMATO_MILES = new Intl.NumberFormat('es-BO');

/** `2.610` (es-BO). */
export function formatMiles(valor: number): string {
  return FORMATO_MILES.format(valor);
}

/** `47 %`, `<1 %` si es más de 0 y menos de 1, `—` sin base. Redondeo normal. */
export function formatPorcentaje(parte: number, total: number): string {
  if (!Number.isFinite(parte) || !Number.isFinite(total) || total <= 0) return '—';
  if (parte <= 0) return '0 %';
  const porcentaje = (parte / total) * 100;
  if (porcentaje < 1) return '<1 %';
  return `${Math.round(porcentaje)} %`;
}

/** El alcance de un reto, un sponsor o un lugar: personas distintas sobre presentes. */
export interface Alcance {
  /** `null` en un reporte v1. */
  readonly personas: number | null;
  /** 0 a 100; `null` sin presentes o sin personas. */
  readonly porcentaje: number | null;
  /** `'47 % de los presentes'` | `'67 % del grupo'` | `''` (v1 o sin base). */
  readonly texto: string;
}

/** Sobre qué se mide: todos los presentes, o los del grupo en un reto de grupo (HU-M101). */
export interface BaseAlcance {
  readonly presentes: number;
  readonly deGrupo: boolean;
}

export function getAlcance(personas: number | undefined, base: BaseAlcance | null): Alcance {
  if (personas === undefined) {
    return { personas: null, porcentaje: null, texto: '' };
  }
  if (base === null || base.presentes <= 0) {
    return { personas, porcentaje: null, texto: '' };
  }
  const limitado = Math.max(0, Math.min(personas, base.presentes));
  const porcentaje = Math.min(100, Math.round((limitado / base.presentes) * 100));
  const pctTexto = formatPorcentaje(limitado, base.presentes);
  const sufijo = base.deGrupo ? 'del grupo' : 'de los presentes';
  return { personas, porcentaje, texto: `${pctTexto} ${sufijo}` };
}

/** El sello del cupo: solo cuando pesa (HU-M101). */
export function getSelloCupo(participaciones: number, tope: number): string | null {
  if (tope <= 0) return null;
  if (participaciones >= tope) return 'Agotado';
  const proporcion = participaciones / tope;
  if (proporcion >= UMBRAL_CUPO_VISIBLE) {
    return `Cupo al ${Math.round(proporcion * 100)} %`;
  }
  return null;
}

export interface NumeroGrande {
  readonly clave: 'presentes' | 'tasa' | 'con-reto' | 'participaciones' | 'premios';
  readonly etiqueta: string;
  readonly valor: string;
}

/**
 * Los cuatro números grandes de arriba del reporte (HU-M102 §1): si no hay lista de invitados
 * (`tasa === null`), la segunda caja muestra el porcentaje de presentes que hizo al menos un reto.
 */
export function getNumerosGrandes(datos: DatosReporte): readonly NumeroGrande[] {
  const { asistencia, participacion, premios } = datos;
  const segunda: NumeroGrande =
    asistencia.tasa !== null
      ? {
          clave: 'tasa',
          etiqueta: TEXTOS_REPORTE.tasaAsistencia,
          valor: formatPorcentaje(asistencia.tasa * 100, 100),
        }
      : {
          clave: 'con-reto',
          etiqueta: TEXTOS_REPORTE.conReto,
          valor: formatPorcentaje(participacion.conReto, asistencia.presentes),
        };
  return [
    {
      clave: 'presentes',
      etiqueta: TEXTOS_REPORTE.presentes,
      valor: formatMiles(asistencia.presentes),
    },
    segunda,
    {
      clave: 'participaciones',
      etiqueta: TEXTOS_REPORTE.participaciones,
      valor: formatMiles(participacion.participaciones),
    },
    {
      clave: 'premios',
      etiqueta: TEXTOS_REPORTE.premiosEntregados,
      valor: formatMiles(premios.entregados),
    },
  ];
}
