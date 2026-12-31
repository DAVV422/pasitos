import { getRelacion, hasSoloSponsors, NOMBRES_RELACION } from '../organizaciones/relaciones';
import {
  UMBRAL_EVENTO_PEQUENO,
  UMBRAL_TRAMO,
  type DatosReporte,
  type LugarReporte,
  type RetoReporte,
  type SponsorReporte,
} from './reporte';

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
  puntosGanados: 'Puntos ganados',
  premiosEntregados: 'Premios entregados',
  personasActivasPorHora: 'Personas activas por hora',
  participacionesPorReto: 'Participaciones por reto',
  eventoDePrueba: 'Evento de prueba',
  avisoEventoPequeno: `Evento con menos de ${UMBRAL_EVENTO_PEQUENO} personas: por privacidad se muestran solo los totales.`,
  avisoTramoPequeno: `En este tramo hubo menos de ${UMBRAL_TRAMO} personas activas: por privacidad se muestran solo los totales.`,
  notaFranjas:
    'Personas activas: hicieron check-in, un reto o un canje en esa hora. Una persona cuenta en cada hora en que hizo algo.',
  notaFranjaReservadaPanel:
    'Menos de 5 personas: al exportar se oculta, salvo que elijas mostrarlo.',
  usoInternoHoras: 'Uso interno: muestra horas con menos de 5 personas.',
  porSponsor: 'Por sponsor',
  porOrganizacion: 'Por organización',
  porLugar: 'Por lugar',
  embudo: 'Embudo de participación',
  hastaElFinal: 'Hasta el final',
  notaHastaElFinal:
    'Es un mínimo: cuenta a quienes hicieron un reto o canjearon un premio desde que empezó la última actividad. Quien se quedó sin usar la app no se ve.',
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
  readonly clave: 'presentes' | 'tasa' | 'con-reto' | 'puntos' | 'participaciones' | 'premios';
  readonly etiqueta: string;
  readonly valor: string;
}

/**
 * Los cuatro números grandes de arriba del reporte (HU-M102 §1): si no hay lista de invitados
 * (`tasa === null`), la segunda caja muestra el porcentaje de presentes que hizo al menos un reto, o
 * los puntos ganados en el reporte simple.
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
      : participacion.conReto !== undefined
        ? {
            clave: 'con-reto',
            etiqueta: TEXTOS_REPORTE.conReto,
            valor: formatPorcentaje(participacion.conReto, asistencia.presentes),
          }
        : {
            clave: 'puntos',
            etiqueta: TEXTOS_REPORTE.puntosGanados,
            valor: formatMiles(datos.puntos.ganados),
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

/** La base de alcance de un reto (HU-M101 §1): sobre el grupo si es de grupo (`null` sin `porGrupo`). */
export function getBaseAlcance(reto: RetoReporte, datos: DatosReporte): BaseAlcance | null {
  if (!reto.grupo) {
    return { presentes: datos.asistencia.presentes, deGrupo: false };
  }
  const grupos = datos.participacion.porGrupo;
  if (!grupos) return null;
  const grupo = grupos.find((g) => g.nombre === reto.grupo);
  if (!grupo || grupo.presentes <= 0) return null;
  return { presentes: grupo.presentes, deGrupo: true };
}

export interface ValorRetoVista {
  readonly texto: string;
  readonly sello: string | null;
  readonly alcance: Alcance;
}

/** Valor formateado de un reto (HU-M101 §2): `15 · 47 %`, `15 · 9 personas · 28 %`, `4 · 67 % del grupo`, etc. */
export function formatValorReto(reto: RetoReporte, datos: DatosReporte): ValorRetoVista {
  const sello = getSelloCupo(reto.participaciones, reto.tope);
  const base = getBaseAlcance(reto, datos);
  const alcance = getAlcance(reto.personas, base);

  if (reto.participaciones === 0) {
    return { texto: '0', sello, alcance };
  }
  if (reto.personas === undefined) {
    return { texto: formatMiles(reto.participaciones), sello, alcance };
  }

  const partes: string[] = [formatMiles(reto.participaciones)];
  if (reto.personas < reto.participaciones) {
    partes.push(`${formatMiles(reto.personas)} ${reto.personas === 1 ? 'persona' : 'personas'}`);
  }
  if (base && alcance.porcentaje !== null) {
    const limitado = Math.max(0, Math.min(reto.personas, base.presentes));
    const pct = formatPorcentaje(limitado, base.presentes);
    partes.push(base.deGrupo ? `${pct} del grupo` : pct);
  }
  return { texto: partes.join(' · '), sello, alcance };
}

/** Subtítulo explicativo de la sección de retos (HU-M101 §2). */
export function getDescripcionRetos(datos: DatosReporte): string {
  const conGrupo = datos.participacion.porReto.some((r) => Boolean(r.grupo));
  return conGrupo
    ? 'Cuántas veces se hizo cada reto y qué parte de los presentes lo hizo (en los retos de un grupo, qué parte de los presentes de ese grupo).'
    : 'Cuántas veces se hizo cada reto y qué parte de los presentes lo hizo.';
}

/** El título de la sección de puntos (HU-M104 §1). */
export function getTituloPuntos(nombrePuntos: string): { titulo: string; alias: string | null } {
  const limpio = nombrePuntos.trim();
  if (!limpio || limpio.toLowerCase() === 'puntos') {
    return { titulo: 'Puntos', alias: null };
  }
  return { titulo: 'Puntos', alias: limpio.charAt(0).toUpperCase() + limpio.slice(1) };
}

export interface BalancePuntos {
  readonly ganados: number;
  readonly ajustados: number;
  readonly repartidos: number;
  readonly canjeados: number;
  readonly vencidos: number;
  readonly tasaCanje: string;
  readonly tasaVencidos: string;
  readonly porcentajeCanje: number;
  readonly porcentajeVencidos: number;
}

/** Balance de puntos (HU-M104 §2): `null` con tramo, si no cierra o si `repartidos <= 0`. */
export function getBalancePuntos(datos: DatosReporte): BalancePuntos | null {
  if (datos.tramo !== null) return null;
  const { ganados, ajustados, canjeados, vencidos } = datos.puntos;
  const repartidos = ganados + ajustados;
  if (repartidos <= 0 || repartidos !== canjeados + vencidos) return null;
  const porcentajeCanje = Math.max(0, Math.min(100, (canjeados / repartidos) * 100));
  const porcentajeVencidos = Math.max(0, 100 - porcentajeCanje);
  return {
    ganados,
    ajustados,
    repartidos,
    canjeados,
    vencidos,
    tasaCanje: formatPorcentaje(canjeados, repartidos),
    tasaVencidos: formatPorcentaje(vencidos, repartidos),
    porcentajeCanje,
    porcentajeVencidos,
  };
}

export interface PremioVista {
  readonly nombre: string;
  readonly entregados: number;
  readonly anulados: number;
  readonly sobrante: number;
  readonly stockTotal: number | null;
  readonly agotado: boolean;
  /** Solo cantidades: `'7 de 10 entregados'`, `'5 de 5 entregados · agotado'` o `'7 entregados'`. */
  readonly cantidadTexto: string;
  /** Línea completa: `'Botella térmica: 7 de 10 entregados'`. */
  readonly texto: string;
}

/** Resumen y lista de premios con su stock (HU-M105). */
export function getPremiosVista(datos: DatosReporte): {
  resumen: string;
  premios: readonly PremioVista[];
} {
  const { canjes, gratuitos, porPremio } = datos.premios;
  let resumen: string;
  if (canjes === 0) {
    resumen = 'Nadie canjeó premios.';
  } else if (gratuitos > 0) {
    resumen = `${formatMiles(canjes)} ${canjes === 1 ? 'canje' : 'canjes'} · ${formatMiles(gratuitos)} ${gratuitos === 1 ? 'gratuito' : 'gratuitos'} (de un grupo)`;
  } else {
    resumen = `${formatMiles(canjes)} ${canjes === 1 ? 'canje' : 'canjes'}`;
  }

  const premios = porPremio.map<PremioVista>((p) => {
    const stock =
      datos.tramo === null && p.stockTotal !== undefined && p.stockTotal > 0 ? p.stockTotal : null;
    const agotado = stock !== null && p.entregados >= stock;
    const cantidadTexto =
      stock !== null
        ? `${formatMiles(p.entregados)} de ${formatMiles(stock)} entregados${agotado ? ' · agotado' : ''}`
        : `${formatMiles(p.entregados)} entregados`;
    return {
      nombre: p.nombre,
      entregados: p.entregados,
      anulados: p.anulados,
      sobrante: p.sobrante,
      stockTotal: stock,
      agotado,
      cantidadTexto,
      texto: `${p.nombre}: ${cantidadTexto}`,
    };
  });

  return { resumen, premios };
}

export interface FranjaVista {
  readonly hora: string;
  readonly rango: string;
  readonly corta: string;
  /** `null` si la franja está oculta por privacidad. */
  readonly activos: number | null;
  /** Check-ins de esa hora; `null` si la franja está oculta por privacidad. */
  readonly llegadas: number | null;
  readonly reservada: boolean;
  readonly pico: boolean;
}

export function formatLlegadas(cantidad: number): string {
  return `${formatMiles(cantidad)} ${cantidad === 1 ? 'llegada' : 'llegadas'}`;
}

const HORA_MS = 3_600_000;

/** Franjas por hora con rangos, huecos en 0, hora pico y privacidad (HU-M106). */
export function getFranjasVista(
  datos: DatosReporte,
  zona: string,
  opciones: { readonly ocultarReservadas?: boolean } = {},
): {
  franjas: readonly FranjaVista[];
  pico: string | null;
  nota: string;
} {
  const nota = TEXTOS_REPORTE.notaFranjas;
  const crudas = datos.asistencia.franjas;
  if (!crudas || crudas.length === 0) {
    return { franjas: [], pico: null, nota };
  }

  const formato = new Intl.DateTimeFormat('es-BO', {
    timeZone: zona,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });

  const porMs = new Map<number, (typeof crudas)[number]>();
  let minMs = Infinity;
  let maxMs = -Infinity;
  for (const f of crudas) {
    const ms = Date.parse(f.hora);
    if (!Number.isFinite(ms)) continue;
    porMs.set(ms, f);
    if (ms < minMs) minMs = ms;
    if (ms > maxMs) maxMs = ms;
  }
  if (!Number.isFinite(minMs)) {
    return { franjas: [], pico: null, nota };
  }

  const filas: {
    hora: string;
    rango: string;
    corta: string;
    activos: number | null;
    llegadas: number | null;
    reservada: boolean;
    activosReales: number;
  }[] = [];

  for (let ms = minMs; ms <= maxMs; ms += HORA_MS) {
    const f = porMs.get(ms);
    const inicio = formato.format(new Date(ms));
    const fin = formato.format(new Date(ms + HORA_MS));
    const activosReales = f?.activos ?? 0;
    const llegadasReales = f?.checkIns ?? 0;
    const reservada = Boolean(f?.reservada) || (activosReales > 0 && activosReales < UMBRAL_FRANJA);
    const oculta = Boolean(f?.reservada) || (Boolean(opciones.ocultarReservadas) && reservada);
    filas.push({
      hora: f?.hora ?? new Date(ms).toISOString(),
      rango: `${inicio} a ${fin}`,
      corta: inicio.slice(0, 2),
      activos: oculta ? null : activosReales,
      llegadas: oculta ? null : llegadasReales,
      reservada,
      activosReales,
    });
  }

  const maxNoReservado = filas.reduce(
    (max, f) => (!f.reservada && f.activosReales > max ? f.activosReales : max),
    0,
  );
  const franjas: FranjaVista[] = filas.map((f) => ({
    hora: f.hora,
    rango: f.rango,
    corta: f.corta,
    activos: f.activos,
    llegadas: f.llegadas,
    reservada: f.reservada,
    pico: maxNoReservado > 0 && !f.reservada && f.activosReales === maxNoReservado,
  }));

  const picos = franjas.filter((f) => f.pico).map((f) => f.rango);
  let pico: string | null = null;
  if (picos.length === 1) {
    pico = `Hora pico: ${picos[0]}, con ${formatMiles(maxNoReservado)} personas activas.`;
  } else if (picos.length > 1) {
    pico = `Hora pico: ${picos.slice(0, -1).join(', ')} y ${picos.at(-1)}, con ${formatMiles(maxNoReservado)} personas activas.`;
  }

  return { franjas, pico, nota };
}

export interface FilaAgrupadaVista {
  readonly nombre: string;
  /** `'Marca Tres · 2 retos'` o `'Marca Uno'`. */
  readonly etiqueta: string;
  readonly valor: number;
  readonly personas: number | null;
  /** `' · 12 personas · 38 %'` | `' · 50 %'` | `''` (v1 o 0). */
  readonly detalle: string;
  /** Para el PDF (omite `'N personas'`): `' · 38 %'` | `''`. */
  readonly detallePdf: string;
  readonly alcance: Alcance;
}

/**
 * Presentación compartida para *Por sponsor* y *Por lugar* (HU-M103 §6). No depende de IDs. Si no
 * todas son sponsors, es *Por organización* y cada una dice su relación (HU-M422).
 */
export function getAgrupadoVista(
  filas: readonly (SponsorReporte | LugarReporte)[],
  presentes: number,
  porReto: readonly RetoReporte[],
  tipo: 'sponsor' | 'lugar',
): {
  titulo: string;
  singular: string;
  plural: string;
  filas: readonly FilaAgrupadaVista[];
  sinAgrupar: number;
  notaSinAgrupar: string | null;
} {
  const mixtas = tipo === 'sponsor' && !hasSoloSponsors(filas as readonly SponsorReporte[]);
  const nombres =
    tipo === 'lugar'
      ? { titulo: TEXTOS_REPORTE.porLugar, singular: 'lugar', plural: 'lugares' }
      : mixtas
        ? {
            titulo: TEXTOS_REPORTE.porOrganizacion,
            singular: 'organización',
            plural: 'organizaciones',
          }
        : { titulo: TEXTOS_REPORTE.porSponsor, singular: 'sponsor', plural: 'sponsors' };
  const resultado = filas.map<FilaAgrupadaVista>((fila) => {
    const retos =
      'retos' in fila && fila.retos !== undefined
        ? fila.retos
        : porReto.filter((r) => (tipo === 'sponsor' ? r.sponsor : r.lugar) === fila.nombre).length;
    const nombre = mixtas
      ? `${fila.nombre} (${NOMBRES_RELACION[getRelacion(fila as SponsorReporte)]})`
      : fila.nombre;
    const etiqueta = retos > 1 ? `${nombre} · ${retos} retos` : nombre;
    const alcance = getAlcance(fila.personas, { presentes, deGrupo: false });

    let detalle = '';
    let detallePdf = '';
    if (fila.participaciones > 0 && fila.personas !== undefined) {
      const partes: string[] = [];
      if (fila.personas < fila.participaciones) {
        partes.push(
          `${formatMiles(fila.personas)} ${fila.personas === 1 ? 'persona' : 'personas'}`,
        );
      }
      if (alcance.porcentaje !== null && presentes > 0) {
        const pct = formatPorcentaje(Math.min(fila.personas, presentes), presentes);
        partes.push(pct);
        detallePdf = ` · ${pct}`;
      }
      if (partes.length > 0) {
        detalle = ` · ${partes.join(' · ')}`;
      }
    }

    return {
      nombre: fila.nombre,
      etiqueta,
      valor: fila.participaciones,
      personas: alcance.personas,
      detalle,
      detallePdf,
      alcance,
    };
  });

  const sinAgrupar = porReto.filter((r) => (tipo === 'sponsor' ? !r.sponsor : !r.lugar)).length;
  let notaSinAgrupar: string | null = null;
  if (sinAgrupar > 0) {
    notaSinAgrupar =
      sinAgrupar === 1
        ? `1 reto sin ${nombres.singular} no está en esta lista.`
        : `${sinAgrupar} retos sin ${nombres.singular} no están en esta lista.`;
  }

  return { ...nombres, filas: resultado, sinAgrupar, notaSinAgrupar };
}

export interface EtapaEmbudo {
  readonly clave: 'invitados' | 'vinieron' | 'con-reto' | 'con-canje';
  readonly etiqueta: string;
  readonly valor: number;
  readonly porcentaje: string | null;
  readonly texto: string;
}

export interface EmbudoVista {
  readonly etapas: readonly EtapaEmbudo[];
  readonly nota: string;
  readonly notaPuerta: string | null;
}

/** Embudo de participación (HU-M109): `null` si no hubo presentes o en el reporte simple. */
export function getEmbudo(datos: DatosReporte): EmbudoVista | null {
  const { invitados, presentes, presentesDeLista } = datos.asistencia;
  if (presentes <= 0) return null;
  const { conReto, conCanje } = datos.participacion;
  if (conReto === undefined || conCanje === undefined) return null;

  const pctReto = formatPorcentaje(conReto, presentes);
  const pctCanje = formatPorcentaje(conCanje, presentes);

  if (invitados > 0) {
    const pctVinieron = formatPorcentaje(presentesDeLista, invitados);
    const enPuerta = Math.max(0, presentes - presentesDeLista);
    const notaPuerta =
      enPuerta > 0
        ? enPuerta === 1
          ? 'y 1 más se registró en la puerta.'
          : `y ${formatMiles(enPuerta)} más se registraron en la puerta.`
        : null;
    return {
      etapas: [
        {
          clave: 'invitados',
          etiqueta: 'Invitados',
          valor: invitados,
          porcentaje: null,
          texto: formatMiles(invitados),
        },
        {
          clave: 'vinieron',
          etiqueta: 'Vinieron',
          valor: presentesDeLista,
          porcentaje: pctVinieron,
          texto: `${formatMiles(presentesDeLista)} · ${pctVinieron}`,
        },
        {
          clave: 'con-reto',
          etiqueta: 'Hicieron al menos un reto',
          valor: conReto,
          porcentaje: pctReto,
          texto: `${formatMiles(conReto)} · ${pctReto}`,
        },
        {
          clave: 'con-canje',
          etiqueta: 'Canjearon al menos un premio',
          valor: conCanje,
          porcentaje: pctCanje,
          texto: `${formatMiles(conCanje)} · ${pctCanje}`,
        },
      ],
      nota: 'Vinieron se mide sobre invitados; retos y canjes, sobre todos los presentes.',
      notaPuerta,
    };
  }

  return {
    etapas: [
      {
        clave: 'vinieron',
        etiqueta: 'Presentes',
        valor: presentes,
        porcentaje: null,
        texto: formatMiles(presentes),
      },
      {
        clave: 'con-reto',
        etiqueta: 'Hicieron al menos un reto',
        valor: conReto,
        porcentaje: pctReto,
        texto: `${formatMiles(conReto)} · ${pctReto}`,
      },
      {
        clave: 'con-canje',
        etiqueta: 'Canjearon al menos un premio',
        valor: conCanje,
        porcentaje: pctCanje,
        texto: `${formatMiles(conCanje)} · ${pctCanje}`,
      },
    ],
    nota: 'Los porcentajes son sobre los presentes.',
    notaPuerta: null,
  };
}

export interface HastaElFinalVista {
  readonly numero: string;
  readonly texto: string;
  readonly cierre: string | null;
}

/** La retención en un número (HU-M513 §1.1). `null` si el reporte no la tiene. */
export function getHastaElFinal(datos: DatosReporte): HastaElFinalVista | null {
  const { retencionFinal: final, presentes } = datos.asistencia;
  if (!final || presentes <= 0) return null;
  const personas = Math.min(final.personas, presentes);
  const cierre = final.conRetoDeCierre;
  return {
    numero: `${formatMiles(personas)} de ${formatMiles(presentes)} personas (${formatPorcentaje(personas, presentes)})`,
    texto: `${personas === 1 ? 'seguía' : 'seguían'} participando durante o después de la última actividad.`,
    cierre:
      cierre === null
        ? null
        : `${formatMiles(cierre)} ${cierre === 1 ? 'completó' : 'completaron'} el reto de cierre.`,
  };
}

export interface PuntoMapaCalor {
  readonly id: string;
  readonly nombre: string;
  readonly tipo: string;
  readonly numeroMapa: number | null;
  readonly mapaX: number;
  readonly mapaY: number;
  readonly participaciones: number;
  readonly retos: number;
  readonly sponsors: readonly string[];
  readonly radio: number;
  readonly opacidad: number;
  readonly titulo: string;
}

export interface LugarSinMarcaMapa {
  readonly id: string;
  readonly nombre: string;
  readonly participaciones: number;
  readonly retos: number;
  readonly sponsors: readonly string[];
}

export interface MapaCalorVista {
  readonly planoUrl: string;
  readonly marcados: readonly PuntoMapaCalor[];
  readonly sinMarca: readonly LugarSinMarcaMapa[];
  readonly participacionesSinLugar: number;
  readonly maximo: number;
  readonly descripcionAccesible: string;
}

const RADIO_MIN_MAPA = 10;
const RADIO_MAX_MAPA = 36;
const OPACIDAD_MIN_MAPA = 0.35;
const OPACIDAD_MAX_MAPA = 0.85;

/**
 * Mapa de calor de stands (HU-M112): solo para el panel (`evento.planoUrl` + `lugaresMapa`).
 * Un reto suma en su `lugarId`, o si no tiene, en el `lugarId` de su sponsor.
 */
export function getMapaCalor(datos: DatosReporte): MapaCalorVista | null {
  const planoUrl = datos.evento.planoUrl;
  const lugares = datos.participacion.lugaresMapa;
  if (!planoUrl || !lugares || lugares.length === 0) return null;

  const sponsorLugar = new Map<string, string>();
  for (const s of datos.participacion.porSponsor) {
    if (s.id && s.lugarId) sponsorLugar.set(s.id, s.lugarId);
  }

  const acumulados = new Map<
    string,
    { participaciones: number; retos: number; sponsors: Set<string> }
  >();
  for (const l of lugares) {
    acumulados.set(l.id, { participaciones: 0, retos: 0, sponsors: new Set() });
  }

  let participacionesSinLugar = 0;
  for (const r of datos.participacion.porReto) {
    const lugarId =
      (r.lugarId && acumulados.has(r.lugarId) ? r.lugarId : null) ??
      (r.sponsorId ? (sponsorLugar.get(r.sponsorId) ?? null) : null);
    const destino = lugarId ? acumulados.get(lugarId) : undefined;
    if (destino) {
      destino.participaciones += r.participaciones;
      destino.retos += 1;
      if (r.sponsor) destino.sponsors.add(r.sponsor);
    } else {
      participacionesSinLugar += r.participaciones;
    }
  }

  const marcadosBase: {
    id: string;
    nombre: string;
    tipo: string;
    numeroMapa: number | null;
    mapaX: number;
    mapaY: number;
    participaciones: number;
    retos: number;
    sponsors: string[];
  }[] = [];
  const sinMarca: LugarSinMarcaMapa[] = [];

  for (const l of lugares) {
    const acc = acumulados.get(l.id) ?? {
      participaciones: 0,
      retos: 0,
      sponsors: new Set<string>(),
    };
    const sponsorsOrdenados = [...acc.sponsors].sort((a, b) => a.localeCompare(b));
    if (l.mapaX !== null && l.mapaY !== null) {
      marcadosBase.push({
        id: l.id,
        nombre: l.nombre,
        tipo: l.tipo,
        numeroMapa: l.numeroMapa,
        mapaX: l.mapaX,
        mapaY: l.mapaY,
        participaciones: acc.participaciones,
        retos: acc.retos,
        sponsors: sponsorsOrdenados,
      });
    } else {
      sinMarca.push({
        id: l.id,
        nombre: l.nombre,
        participaciones: acc.participaciones,
        retos: acc.retos,
        sponsors: sponsorsOrdenados,
      });
    }
  }

  if (marcadosBase.length === 0) return null;

  const maximo = marcadosBase.reduce((m, x) => Math.max(m, x.participaciones), 0);
  const marcados: PuntoMapaCalor[] = marcadosBase
    .map((m) => {
      const proporcion = maximo > 0 && m.participaciones > 0 ? m.participaciones / maximo : 0;
      const radio =
        m.participaciones > 0
          ? Math.round(
              (RADIO_MIN_MAPA + (RADIO_MAX_MAPA - RADIO_MIN_MAPA) * Math.sqrt(proporcion)) * 10,
            ) / 10
          : 6;
      const opacidad =
        m.participaciones > 0
          ? Math.round(
              (OPACIDAD_MIN_MAPA + (OPACIDAD_MAX_MAPA - OPACIDAD_MIN_MAPA) * proporcion) * 100,
            ) / 100
          : 0;
      const partesTitulo = [m.nombre];
      if (m.sponsors.length > 0) partesTitulo.push(m.sponsors.join(', '));
      partesTitulo.push(
        `${formatMiles(m.participaciones)} ${m.participaciones === 1 ? 'participación' : 'participaciones'}${
          m.retos > 0 ? ` (${m.retos} ${m.retos === 1 ? 'reto' : 'retos'})` : ''
        }`,
      );
      return { ...m, radio, opacidad, titulo: partesTitulo.join(' · ') };
    })
    .sort((a, b) => b.participaciones - a.participaciones || a.nombre.localeCompare(b.nombre));

  sinMarca.sort(
    (a, b) => b.participaciones - a.participaciones || a.nombre.localeCompare(b.nombre),
  );

  const lider = marcados[0];
  const descripcionAccesible =
    maximo > 0 && lider
      ? `Mapa de calor: el lugar con más participaciones es ${lider.nombre}, con ${formatMiles(lider.participaciones)}.`
      : 'Mapa de calor: sin participaciones registradas en los lugares marcados.';

  return {
    planoUrl,
    marcados,
    sinMarca,
    participacionesSinLugar,
    maximo,
    descripcionAccesible,
  };
}
