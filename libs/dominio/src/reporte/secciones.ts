import type { ModuloPlan } from '../planes/condiciones';
import { omitKeys, type DatosReporte } from './reporte';

/**
 * Las partes avanzadas que el dueño puede sumar al enlace público (HU-M513 §4). El mapa de calor, los
 * registradores, los cuestionarios y las conexiones no están: nunca son públicos.
 */
export const SECCIONES_REPORTE = ['horas', 'embudo', 'lugares', 'grupos'] as const;
export type SeccionReporte = (typeof SECCIONES_REPORTE)[number];

export const NOMBRES_SECCION: Readonly<Record<SeccionReporte, string>> = {
  horas: 'Actividad por hora y retención detallada',
  embudo: 'Embudo de participación',
  lugares: 'Totales por lugar',
  grupos: 'Detalle por grupo',
};

export function isSeccionReporte(valor: unknown): valor is SeccionReporte {
  return SECCIONES_REPORTE.some((s) => s === valor);
}

/** Lo que una sección suma al reporte simple, y lo que se sella de ella. */
export function getParteSeccion(datos: DatosReporte, seccion: SeccionReporte) {
  const { asistencia: a, participacion: p } = datos;
  switch (seccion) {
    case 'horas':
      return { asistencia: { franjas: a.franjas, retencion: a.retencion } };
    case 'embudo':
      return {
        participacion: {
          ...(p.conReto === undefined ? {} : { conReto: p.conReto }),
          ...(p.conCanje === undefined ? {} : { conCanje: p.conCanje }),
        },
      };
    case 'lugares':
      return { participacion: { porLugar: p.porLugar } };
    case 'grupos':
      return { participacion: { porGrupo: p.porGrupo } };
  }
}

/**
 * El reporte simple, el de todos los planes, con las secciones pedidas (HU-M513 §1). Quita lo demás
 * de los datos: no alcanza con ocultarlo en la pantalla.
 */
export function toReporteConSecciones(
  datos: DatosReporte,
  secciones: readonly SeccionReporte[],
): DatosReporte {
  const participacion = omitKeys(datos.participacion, ['conReto', 'conCanje', 'lugaresMapa']);
  const simple: DatosReporte = {
    ...datos,
    evento: { ...datos.evento, planoUrl: null },
    asistencia: { ...datos.asistencia, porRegistrador: null, franjas: null, retencion: null },
    participacion: {
      ...participacion,
      porReto: participacion.porReto.map((reto) => omitKeys(reto, ['cuestionario', 'conexiones'])),
      porLugar: [],
      porGrupo: null,
    },
  };
  return secciones.reduce<DatosReporte>((actual, seccion) => {
    const parte = getParteSeccion(datos, seccion);
    return {
      ...actual,
      asistencia: { ...actual.asistencia, ...('asistencia' in parte ? parte.asistencia : {}) },
      participacion: {
        ...actual.participacion,
        ...('participacion' in parte ? parte.participacion : {}),
      },
    };
  }, simple);
}

export interface TextoBloqueado {
  readonly modulo: ModuloPlan;
  readonly titulo: string;
  /** Qué responde esa parte del reporte. */
  readonly pregunta: string;
  /** Un ejemplo **inventado**: nunca sale de los datos del evento. */
  readonly ejemplo: readonly { readonly nombre: string; readonly valor: number }[];
}

/** Lo que el organizador ve bloqueado en su panel (HU-M513 §5). */
export const SECCIONES_BLOQUEADAS: readonly TextoBloqueado[] = [
  {
    modulo: 'estadisticas_avanzadas',
    titulo: 'Actividad por hora',
    pregunta: '¿A qué hora se fue la gente?',
    ejemplo: [
      { nombre: '18:00', valor: 40 },
      { nombre: '19:00', valor: 85 },
      { nombre: '20:00', valor: 62 },
    ],
  },
  {
    modulo: 'estadisticas_avanzadas',
    titulo: 'Embudo de participación',
    pregunta: '¿Cuántos de los invitados llegaron a canjear un premio?',
    ejemplo: [
      { nombre: 'Invitados', valor: 100 },
      { nombre: 'Vinieron', valor: 70 },
      { nombre: 'Canjearon un premio', valor: 35 },
    ],
  },
  {
    modulo: 'estadisticas_avanzadas',
    titulo: 'Por lugar y mapa de calor',
    pregunta: '¿Qué zona del evento funcionó mejor?',
    ejemplo: [
      { nombre: 'Auditorio', valor: 90 },
      { nombre: 'Zona de stands', valor: 65 },
      { nombre: 'Patio', valor: 20 },
    ],
  },
  {
    modulo: 'estadisticas_avanzadas',
    titulo: 'Detalle por grupo y por registrador',
    pregunta: '¿Participaron más los VIP o el público general?',
    ejemplo: [
      { nombre: 'VIP', valor: 30 },
      { nombre: 'Público general', valor: 75 },
    ],
  },
  {
    modulo: 'estadisticas_avanzadas',
    titulo: 'Resultados de cuestionarios y conexiones',
    pregunta: '¿Qué respondieron en cada charla?',
    ejemplo: [
      { nombre: 'Muy útil', valor: 60 },
      { nombre: 'Útil', valor: 25 },
    ],
  },
  {
    modulo: 'reportes_sponsor',
    titulo: 'Reporte por sponsor',
    pregunta: '¿Qué le entrego a cada sponsor para mostrarle su resultado?',
    ejemplo: [
      { nombre: 'Visitas al stand', valor: 80 },
      { nombre: 'Personas distintas', valor: 55 },
    ],
  },
];
