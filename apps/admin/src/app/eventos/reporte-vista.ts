import {
  FORMAS_DE_ENTRAR,
  formatLlegadas,
  formatMiles,
  formatValorReto,
  getBaseAlcance,
  getFinActividad,
  type getAgrupadoVista,
  type getFranjasVista,
  PASO_TRAMO_MIN,
  TEXTOS_REPORTE,
  type DatosReporte,
  type TramoReporte,
} from '@pasitos/dominio';
import type { Barra } from './barras-reporte.component';

/** Las reglas de vista del reporte (T-M309): funciones puras, sin Angular ni API. */

export interface OpcionHora {
  readonly iso: string;
  readonly etiqueta: string;
}

export type VistaReporte = 'reporte' | 'operacion';
export type TipoDescarga = 'general' | 'sponsor' | 'todos';

export interface Atajo {
  readonly texto: string;
  readonly tramo: TramoReporte | null;
}

export function formatHoraReporte(iso: string, zona: string): string {
  return new Intl.DateTimeFormat('es-BO', {
    timeZone: zona,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(new Date(iso));
}

export function formatDiaReporte(iso: string, zona: string): string {
  return new Intl.DateTimeFormat('es-BO', {
    timeZone: zona,
    day: 'numeric',
    month: 'numeric',
  }).format(new Date(iso));
}

/** De a 15 minutos, del primer al último movimiento, en la hora del evento. */
export function getOpcionesHora({ limites, evento }: DatosReporte): readonly OpcionHora[] {
  const hora = (iso: string) => formatHoraReporte(iso, evento.zonaHoraria);
  const dia = (iso: string) => formatDiaReporte(iso, evento.zonaHoraria);
  const opciones: OpcionHora[] = [];
  const paso = PASO_TRAMO_MIN * 60_000;
  const dias = dia(limites.desde) !== dia(limites.hasta);
  for (let t = Date.parse(limites.desde); t <= Date.parse(limites.hasta); t += paso) {
    const iso = new Date(t).toISOString();
    opciones.push({
      iso,
      etiqueta: dias ? `${hora(iso)} · ${dia(iso)}` : hora(iso),
    });
  }
  return opciones;
}

/** Los tramos que se eligen con un toque: el evento, media jornada y cada actividad de la agenda. */
export function getAtajosTramo(datos: DatosReporte): readonly Atajo[] {
  const { limites } = datos;
  const hora = (iso: string) => formatHoraReporte(iso, datos.evento.zonaHoraria);
  const atajos: Atajo[] = [{ texto: 'Evento completo', tramo: null }];
  const mediodia = getOpcionesHora(datos).find((h) => hora(h.iso) === '12:00')?.iso;
  if (mediodia && mediodia > limites.desde && mediodia < limites.hasta) {
    atajos.push({ texto: 'Hasta el mediodía', tramo: { desde: limites.desde, hasta: mediodia } });
    atajos.push({ texto: 'Por la tarde', tramo: { desde: mediodia, hasta: limites.hasta } });
  }
  const paso = PASO_TRAMO_MIN * 60_000;
  for (const actividad of datos.evento.agenda) {
    const desde = Math.max(
      Math.floor(Date.parse(actividad.inicioAt) / paso) * paso,
      Date.parse(limites.desde),
    );
    const hasta = Math.min(
      Math.ceil(getFinActividad(actividad, datos.evento.agenda) / paso) * paso,
      Date.parse(limites.hasta),
    );
    if (hasta <= desde) continue;
    const tramo = { desde: new Date(desde).toISOString(), hasta: new Date(hasta).toISOString() };
    atajos.push({
      texto: `${actividad.titulo} · ${hora(tramo.desde)} a ${hora(tramo.hasta)}`,
      tramo,
    });
  }
  return atajos;
}

export function isMismoTramo(tramo: TramoReporte | null, actual: TramoReporte | null): boolean {
  if (!tramo || !actual) return tramo === actual;
  return tramo.desde === actual.desde && tramo.hasta === actual.hasta;
}

export function toBarras<T extends { nombre: string }>(
  filas: readonly T[],
  clave: keyof T,
): Barra[] {
  return filas.map((f) => ({ nombre: f.nombre, valor: Number(f[clave]) }));
}

export function getBarrasForma(datos: DatosReporte): readonly Barra[] {
  return datos.asistencia.porForma.map((f) => ({
    nombre: FORMAS_DE_ENTRAR[f.forma],
    valor: f.total,
  }));
}

export function getBarrasHora({ franjas }: ReturnType<typeof getFranjasVista>): readonly Barra[] {
  return franjas.map((f) => {
    const activos = f.activos ?? 0;
    const detalleLlegadas =
      f.llegadas !== null && f.llegadas > 0 ? ` · ${formatLlegadas(f.llegadas)}` : '';
    return {
      nombre: f.rango,
      valor: activos,
      valorTexto: f.activos === null ? 'menos de 5' : `${formatMiles(activos)}${detalleLlegadas}`,
      destacada: f.pico,
      atenuada: f.reservada,
      ...(f.reservada ? { subtitulo: TEXTOS_REPORTE.notaFranjaReservadaPanel } : {}),
      ...(f.activos === null ? { sinBarra: true } : {}),
    };
  });
}

export function getBarrasReto(d: DatosReporte): readonly Barra[] {
  return d.participacion.porReto.map((r) => {
    const v = formatValorReto(r, d);
    const base = getBaseAlcance(r, d);
    const subtitulo = [r.sponsor, r.lugar].filter(Boolean).join(' · ');
    const partesTitulo: string[] = [
      r.personas !== undefined
        ? `${formatMiles(r.participaciones)} participaciones de ${formatMiles(r.personas)} personas`
        : `${formatMiles(r.participaciones)} participaciones`,
    ];
    if (r.grupo && base?.deGrupo) {
      partesTitulo.push(`${formatMiles(base.presentes)} presentes del grupo ${r.grupo}`);
    }
    if (r.tope > 0) partesTitulo.push(`tope ${formatMiles(r.tope)}`);
    return {
      nombre: r.grupo ? `${r.nombre} · Solo ${r.grupo}` : r.nombre,
      valor: r.participaciones,
      valorTexto: v.texto,
      titulo: partesTitulo.join(' · '),
      ...(subtitulo ? { subtitulo } : {}),
      ...(v.sello ? { sello: v.sello } : {}),
    };
  });
}

/** Las barras de *Por lugar* y de *Por sponsor*. */
export function getBarrasAgrupado({
  filas,
}: ReturnType<typeof getAgrupadoVista>): readonly Barra[] {
  return filas.map((f) => ({
    nombre: f.etiqueta,
    valor: f.valor,
    valorTexto: `${formatMiles(f.valor)}${f.detalle}`,
  }));
}

export function formatAjuste(valor: number): string {
  const abs = formatMiles(Math.abs(valor));
  return valor > 0 ? `+${abs}` : `-${abs}`;
}

export function formatPorcentaje(parte: number, total: number): string {
  return total > 0 ? `${Math.round((parte / total) * 100)} %` : '0 %';
}

export function formatHashCorto(hash: string | null): string {
  return hash ? `${hash.slice(0, 8)}…${hash.slice(-6)}` : 'sin transacción';
}
