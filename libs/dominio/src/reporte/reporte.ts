import type { ModuloPlan } from '../planes/condiciones';
import { getRelacion, hasSoloSponsors, NOMBRES_RELACION } from '../organizaciones/relaciones';
import type { ConexionesReporte } from './conexiones';
import { toCuestionarioPublico, type CuestionarioReporte } from './cuestionario';
import type { SeccionReporte } from './secciones';

/**
 * El reporte del evento (HU-402). Los indicadores se arman en `libs/libro/src/reporte.ts`; aquí van
 * su forma, las reglas de privacidad y el CSV, que no dependen de la base.
 */

/** Versión del formato de `reportes.datos`. Si cambia, *Regenerar* lo vuelve a armar. */
export const VERSION_REPORTE = 2;

/** Con menos presentes, el evento es *pequeño*: solo totales (§6, igual que los lotes públicos). */
export const UMBRAL_EVENTO_PEQUENO = 30;

/** Un tramo con menos personas activas muestra solo totales (§3.1). */
export const UMBRAL_TRAMO = 5;

/** El selector del tramo va de a 15 minutos. */
export const PASO_TRAMO_MIN = 15;

/** Cómo entraron, agrupado como lo dice el reporte (los `metodo` de `check_ins`). */
export const FORMAS_DE_ENTRAR = {
  escaneo: 'Escaneando Mi entrada',
  busqueda: 'Búsqueda manual',
  puerta: 'Registro en la puerta',
  autorregistro: 'Autorregistro con QR',
  carnet: 'Verificación de carnet',
} as const;
export type FormaDeEntrar = keyof typeof FORMAS_DE_ENTRAR;

export function getFormaDeEntrar(metodo: string): FormaDeEntrar {
  if (metodo === 'escaneo_entrada') return 'escaneo';
  if (metodo === 'busqueda') return 'busqueda';
  if (metodo === 'registro_puerta' || metodo === 'vinculacion_puerta') return 'puerta';
  if (metodo === 'verificacion_ci') return 'carnet';
  return 'autorregistro';
}

export interface TramoReporte {
  /** ISO, incluido. */
  readonly desde: string;
  /** ISO, no incluido: un movimiento justo en *Hasta* no cuenta. */
  readonly hasta: string;
}

export interface FranjaReporte {
  /** El inicio de la hora (ISO). */
  readonly hora: string;
  readonly checkIns: number;
  readonly activos: number;
  /** `true` en el reporte público cuando había 1 a 4 personas activas (HU-M106 §2). */
  readonly reservada?: boolean;
}

/** Cómo exportar las horas con menos de 5 personas activas (HU-M106 §2.1). */
export type ModoHorasExportar = 'ocultar' | 'mostrar';

export interface RetoReporte {
  readonly numero: number;
  readonly nombre: string;
  readonly tipo: string;
  readonly participaciones: number;
  readonly tope: number;
  readonly lugar: string | null;
  readonly sponsor: string | null;
  /** Personas distintas con un movimiento `reto` no anulado (v2). */
  readonly personas?: number;
  /** Nombre del grupo si el reto es solo para un grupo (v2). */
  readonly grupo?: string | null;
  /** Solo en el panel (v2); `toReportePublico` lo quita. */
  readonly sponsorId?: string | null;
  /** Solo en el panel (v2); `toReportePublico` lo quita. */
  readonly lugarId?: string | null;
  /**
   * HU-M410: sus resultados, solo para el panel y el reporte de su sponsor. Falta en los de antes,
   * en un evento pequeño y en un tramo.
   */
  readonly cuestionario?: CuestionarioReporte;
  /** HU-M419: igual que `cuestionario`, solo en el panel y en el reporte de su sponsor. */
  readonly conexiones?: ConexionesReporte;
}

/** Un reto en el reporte de su sponsor: sin identificadores y con los cuestionarios de pocas respuestas ocultos. */
export function toRetoPublico(reto: RetoReporte): RetoReporte {
  const publico = omitKeys(reto, ['sponsorId', 'lugarId']);
  return publico.cuestionario
    ? { ...publico, cuestionario: toCuestionarioPublico(publico.cuestionario) }
    : publico;
}

export interface LugarMapaReporte {
  readonly id: string;
  readonly nombre: string;
  readonly tipo: string;
  readonly numeroMapa: number | null;
  readonly mapaX: number | null;
  readonly mapaY: number | null;
}

export interface LugarReporte {
  /** Solo en el panel (v2); `toReportePublico` lo quita. */
  readonly id?: string;
  readonly nombre: string;
  readonly participaciones: number;
  readonly personas?: number;
  readonly tipo?: string;
  /** Solo en el panel (v2); `toReportePublico` lo quita. */
  readonly numeroMapa?: number | null;
  /** Solo en el panel (v2); `toReportePublico` lo quita. */
  readonly mapaX?: number | null;
  /** Solo en el panel (v2); `toReportePublico` lo quita. */
  readonly mapaY?: number | null;
}

export interface SponsorReporte {
  /** Solo en el panel (v2); `toReportePublico` lo quita. */
  readonly id?: string;
  readonly nombre: string;
  readonly participaciones: number;
  readonly personas?: number;
  readonly retos?: number;
  /** HU-M422: falta en los reportes de antes, que son todos de sponsors. */
  readonly relacion?: string;
  /** Stand del sponsor (`sponsors.lugar_id`), solo en el panel (v2); `toReportePublico` lo quita. */
  readonly lugarId?: string | null;
}

export interface DatosReporte {
  readonly version: number;
  readonly generadoAt: string;
  readonly evento: {
    readonly nombre: string;
    readonly organizacion: string;
    readonly tipo: string;
    readonly zonaHoraria: string;
    readonly inicioAt: string;
    readonly finAt: string;
    readonly cerradoAt: string | null;
    readonly lugar: string | null;
    readonly logo: string | null;
    /** `/api/v1/archivos/<plano_archivo_id>/1200`, solo en el panel (v2). */
    readonly planoUrl?: string | null;
    /** Slug del evento (v2). */
    readonly slug?: string;
    readonly nombrePuntos: string;
    /** Para los atajos del tramo: una por actividad de la agenda. */
    readonly agenda: readonly {
      readonly titulo: string;
      readonly inicioAt: string;
      /** `null`: sin hora de fin. */
      readonly finAt: string | null;
    }[];
  };
  /** Del primer al último movimiento (de a 15 min): dentro de esto se elige el tramo. */
  readonly limites: TramoReporte;
  /** `null`: el evento completo. */
  readonly tramo: TramoReporte | null;
  /** Menos de 30 presentes en el evento (§6). */
  readonly pequeno: boolean;
  /** Sin desgloses: evento pequeño o tramo con menos de 5 personas activas. */
  readonly soloTotales: boolean;
  readonly asistencia: {
    readonly invitados: number;
    readonly presentes: number;
    readonly presentesDeLista: number;
    /** Presentes de la lista ÷ invitados (0 a 1). `null` sin invitados. */
    readonly tasa: number | null;
    /** Personas distintas con algún movimiento (en el tramo, si hay). */
    readonly activos: number;
    readonly porForma: readonly { readonly forma: FormaDeEntrar; readonly total: number }[];
    readonly porRegistrador: readonly { readonly nombre: string; readonly total: number }[] | null;
    readonly franjas: readonly FranjaReporte[] | null;
    readonly retencion: {
      readonly primeraHora: number;
      readonly ultimaHora: number;
      /** Qué extremos tenían 1 a 4 personas activas y quedaron ocultos en lo público (HU-M106 §2). */
      readonly reservados?: readonly ('primeraHora' | 'ultimaHora')[];
      readonly apertura: { readonly titulo: string; readonly participantes: number } | null;
      readonly cierre: { readonly titulo: string; readonly participantes: number } | null;
    } | null;
    /**
     * HU-M513 §1.1: quiénes seguían participando en la última actividad de la agenda o después. Es un
     * mínimo. Falta sin agenda, en un evento pequeño, en un tramo y en los reportes de antes.
     */
    readonly retencionFinal?: {
      readonly actividad: string;
      readonly personas: number;
      /** Cuántas completaron el reto de esa actividad, si tiene. */
      readonly conRetoDeCierre: number | null;
    };
  };
  readonly participacion: {
    readonly participaciones: number;
    /** Falta, como `conCanje`, en el reporte simple (HU-M513). */
    readonly conReto?: number;
    readonly conCanje?: number;
    readonly porReto: readonly RetoReporte[];
    readonly porLugar: readonly LugarReporte[];
    readonly porSponsor: readonly SponsorReporte[];
    /** Todos los lugares con su marca en el plano, solo en el panel (v2). */
    readonly lugaresMapa?: readonly LugarMapaReporte[];
    readonly fotos: {
      readonly enviadas: number;
      readonly aprobadas: number;
      readonly rechazadas: number;
      readonly conAutorizacion: number;
    };
    readonly porGrupo:
      | readonly {
          readonly nombre: string;
          readonly presentes: number;
          readonly participaciones: number;
        }[]
      | null;
  };
  readonly puntos: {
    readonly ganados: number;
    readonly canjeados: number;
    readonly ajustados: number;
    readonly vencidos: number;
    readonly ajustes: readonly { readonly categoria: string; readonly total: number }[];
    readonly anulaciones: number;
  };
  readonly premios: {
    readonly entregados: number;
    readonly canjes: number;
    readonly gratuitos: number;
    readonly porPremio: readonly {
      readonly nombre: string;
      readonly entregados: number;
      readonly anulados: number;
      readonly sobrante: number;
      readonly stockTotal?: number;
    }[];
  };
}

/** La tarjeta de Stellar: se lee en el momento, porque el cierre en la red puede llegar después. */
export interface StellarReporte {
  readonly red: 'local' | 'testnet';
  readonly contratoId: string | null;
  /** T-M417: el reporte entero se selló al cerrar. Los eventos piloto no lo tienen. */
  readonly reporteSellado?: boolean;
  /** HU-M513 §4.1: se selló por partes, y se comprueba justo lo que se muestra. */
  readonly selladoPorPartes?: boolean;
  /** HU-M518: los datos sellados se pueden descargar, y la página hace la revisión completa. */
  readonly detallePublicado?: boolean;
  readonly enlaceContrato: string | null;
  readonly estado: 'registrado' | 'pendiente';
  readonly lotes: readonly {
    readonly numero: number;
    readonly txHash: string | null;
    readonly enlace: string | null;
    readonly confirmadoAt: string | null;
  }[];
  readonly huellaFinal: string | null;
  readonly cerradoAt: string | null;
  readonly enRedHasta: string | null;
  readonly evidenciaSha256: string | null;
  /** HU-M428: la transacción que creó el contrato. Faltan en las respuestas de un API anterior. */
  readonly creacion?: SelloContrato | null;
  /** T-M411: la que lo cerró. De ahí se leen los totales si la red ya archivó el contrato (D59). */
  readonly cierre?: SelloContrato | null;
  /**
   * T-M411: participaciones anuladas por reto. El contrato las cuenta y el reporte no. En el reporte
   * de un sponsor, solo las de sus retos.
   */
  readonly anuladas?: readonly { readonly numero: number; readonly total: number }[];
}

export interface SelloContrato {
  readonly txHash: string;
  readonly enlace: string | null;
  readonly fecha: string | null;
}

export interface Reporte {
  readonly datos: DatosReporte;
  readonly stellar: StellarReporte;
}

/** `GET /eventos/:eventoId/reporte`: el reporte y cómo se comparte. */
export interface ReportePanel extends Reporte {
  readonly publico: boolean;
  /** El enlace solo se conoce al crearlo o cambiarlo: después no se puede volver a mostrar. */
  readonly enlacePublico: string | null;
  readonly compartible: boolean;
  /** Lo que el evento no tiene, o cuyo plazo terminó: esos datos no llegan (HU-M513 §3). */
  readonly modulosFaltantes: readonly ModuloPlan[];
  /** Los que tienen un plazo, vigente o cumplido. */
  readonly plazos: readonly PlazoModulo[];
  /** Qué suma el enlace público a lo simple. `null`: un reporte de antes, que muestra todo. */
  readonly seccionesPublicas: readonly SeccionReporte[] | null;
  /** Pasitos ve el reporte completo aunque al evento le falten módulos. */
  readonly vistaPasitos: boolean;
  /** Para desbloquear el evento (HU-M514). `null` si no es el dueño o no le falta nada. */
  readonly desbloqueo: DesbloqueoEvento | null;
}

export interface PlazoModulo {
  readonly modulo: ModuloPlan;
  /** Último día incluido, `AAAA-MM-DD`. */
  readonly hasta: string;
  readonly vigente: boolean;
}

export interface DesbloqueoEvento {
  /** Cuántas cortesías le quedan en su suscripción activa. */
  readonly cortesias: number;
  /** Hasta cuándo valdría si la usa hoy; `null`, sin límite. */
  readonly hasta: string | null;
}

export function omitKeys<T extends object, K extends keyof T>(
  objeto: T,
  claves: readonly K[],
): Omit<T, K> {
  const copia = { ...objeto };
  for (const clave of claves) delete copia[clave];
  return copia;
}

function isFranjaReservada(franja: FranjaReporte): boolean {
  return Boolean(franja.reservada) || (franja.activos > 0 && franja.activos < UMBRAL_TRAMO);
}

/**
 * Lo que ve cualquiera con el enlace (§5, T-M102 §3, HU-M106 §2): sin los nombres de los
 * registradores, sin identificadores internos (`id`, `sponsorId`, `lugarId`), sin el plano ni las
 * marcas del mapa, y ocultando las franjas y extremos de retención con menos de 5 personas activas.
 * Tampoco van los resultados de los cuestionarios ni las conexiones: un sponsor vería los de otro (HU-M410).
 */
export function toReportePublico(datos: DatosReporte): DatosReporte {
  const registradores = datos.asistencia.porRegistrador;
  const franjas = datos.asistencia.franjas;
  const retencion = datos.asistencia.retencion;
  const participacionBase = omitKeys(datos.participacion, ['lugaresMapa']);

  let retencionPublica = retencion;
  if (retencion) {
    const previos = new Set(retencion.reservados ?? []);
    const reservados: ('primeraHora' | 'ultimaHora')[] = [];
    const primeraReservada =
      previos.has('primeraHora') ||
      (retencion.primeraHora > 0 && retencion.primeraHora < UMBRAL_TRAMO);
    const ultimaReservada =
      previos.has('ultimaHora') ||
      (retencion.ultimaHora > 0 && retencion.ultimaHora < UMBRAL_TRAMO);
    if (primeraReservada) reservados.push('primeraHora');
    if (ultimaReservada) reservados.push('ultimaHora');
    retencionPublica = {
      primeraHora: primeraReservada ? 0 : retencion.primeraHora,
      ultimaHora: ultimaReservada ? 0 : retencion.ultimaHora,
      ...(reservados.length > 0 ? { reservados } : {}),
      apertura: retencion.apertura,
      cierre: retencion.cierre,
    };
  }

  // Con menos de 5, el número de quienes se quedaron tampoco es público (HU-M513 §1.1).
  const { retencionFinal: final, ...asistencia } = datos.asistencia;
  const deCierre = final?.conRetoDeCierre ?? null;
  const retencionFinal =
    final && final.personas >= UMBRAL_TRAMO
      ? { ...final, conRetoDeCierre: (deCierre ?? 0) >= UMBRAL_TRAMO ? deCierre : null }
      : null;

  return {
    ...datos,
    evento: {
      ...datos.evento,
      planoUrl: null,
    },
    asistencia: {
      ...asistencia,
      ...(retencionFinal ? { retencionFinal } : {}),
      porRegistrador: registradores
        ? registradores.map((r, i) => ({ nombre: `Registrador ${i + 1}`, total: r.total }))
        : null,
      franjas: franjas
        ? franjas.map((f) =>
            isFranjaReservada(f)
              ? { hora: f.hora, checkIns: 0, activos: 0, reservada: true }
              : { hora: f.hora, checkIns: f.checkIns, activos: f.activos },
          )
        : null,
      retencion: retencionPublica,
    },
    participacion: {
      ...participacionBase,
      porReto: datos.participacion.porReto.map((r) =>
        omitKeys(r, ['sponsorId', 'lugarId', 'cuestionario', 'conexiones']),
      ),
      porLugar: datos.participacion.porLugar.map((l) =>
        omitKeys(l, ['id', 'numeroMapa', 'mapaX', 'mapaY']),
      ),
      porSponsor: datos.participacion.porSponsor.map((s) => omitKeys(s, ['id', 'lugarId'])),
    },
  };
}

/** Si el tramo no sirve, el código del error (`null` si sirve). */
export function validateTramo(tramo: TramoReporte, limites: TramoReporte): 'VALIDACION' | null {
  const desde = Date.parse(tramo.desde);
  const hasta = Date.parse(tramo.hasta);
  if (!Number.isFinite(desde) || !Number.isFinite(hasta) || hasta <= desde) return 'VALIDACION';
  const paso = PASO_TRAMO_MIN * 60_000;
  if (desde % paso !== 0 || hasta % paso !== 0) return 'VALIDACION';
  if (desde < Date.parse(limites.desde) || hasta > Date.parse(limites.hasta)) return 'VALIDACION';
  return null;
}

/** Redondea hacia abajo (o arriba) a los 15 minutos. */
export function roundTramo(fecha: Date, hacia: 'abajo' | 'arriba'): Date {
  const paso = PASO_TRAMO_MIN * 60_000;
  const t = fecha.getTime();
  return new Date(hacia === 'abajo' ? Math.floor(t / paso) * paso : Math.ceil(t / paso) * paso);
}

function toCeldaCsv(valor: string | number): string {
  const texto = String(valor);
  // Una celda que empieza con = + - @ se abre como fórmula en Excel: va con un apóstrofo.
  const seguro = /^[=+\-@]/.test(texto) && typeof valor === 'string' ? `'${texto}` : texto;
  return /[",\n\r]/.test(seguro) ? `"${seguro.replace(/"/g, '""')}"` : seguro;
}

/**
 * El CSV del reporte (§8, HU-M106 §2.1): UTF-8 con BOM, formato largo
 * `seccion,indicador,detalle,valor`. Por defecto oculta las franjas y extremos de retención con
 * menos de 5 personas activas (`horas = 'ocultar'`).
 */
export function buildCsvReporte(
  datos: DatosReporte,
  stellar: StellarReporte | null,
  opciones: { readonly horas?: ModoHorasExportar } = {},
): string {
  const ocultarHoras = (opciones.horas ?? 'ocultar') === 'ocultar';
  const filas: (string | number)[][] = [['seccion', 'indicador', 'detalle', 'valor']];
  const fila = (seccion: string, indicador: string, detalle: string, valor: string | number) =>
    filas.push([seccion, indicador, detalle, valor]);
  fila('evento', 'nombre', '', datos.evento.nombre);
  fila('evento', 'organizacion', '', datos.evento.organizacion);
  fila('evento', 'inicio', '', datos.evento.inicioAt);
  fila('evento', 'fin', '', datos.evento.finAt);
  fila(
    'evento',
    'tramo',
    '',
    datos.tramo ? `${datos.tramo.desde} a ${datos.tramo.hasta}` : 'completo',
  );
  if (datos.soloTotales) fila('evento', 'solo_totales', '', 'si');
  const a = datos.asistencia;
  fila('asistencia', 'invitados', '', a.invitados);
  fila('asistencia', 'presentes', '', a.presentes);
  fila('asistencia', 'presentes_de_lista', '', a.presentesDeLista);
  fila('asistencia', 'tasa', '', a.tasa === null ? '' : a.tasa.toFixed(4));
  fila('asistencia', 'activos', '', a.activos);
  for (const f of a.porForma) fila('asistencia', 'por_forma', FORMAS_DE_ENTRAR[f.forma], f.total);
  for (const r of a.porRegistrador ?? []) fila('asistencia', 'por_registrador', r.nombre, r.total);
  for (const f of a.franjas ?? []) {
    const reservada = ocultarHoras && isFranjaReservada(f);
    fila('franjas', 'check_ins', f.hora, reservada ? 'menos de 5' : f.checkIns);
    fila('franjas', 'activos', f.hora, reservada ? 'menos de 5' : f.activos);
  }
  if (a.retencion) {
    const reservados = new Set(a.retencion.reservados ?? []);
    const primeraOculta =
      ocultarHoras &&
      (reservados.has('primeraHora') ||
        (a.retencion.primeraHora > 0 && a.retencion.primeraHora < UMBRAL_TRAMO));
    const ultimaOculta =
      ocultarHoras &&
      (reservados.has('ultimaHora') ||
        (a.retencion.ultimaHora > 0 && a.retencion.ultimaHora < UMBRAL_TRAMO));
    fila(
      'retencion',
      'activos_primera_hora',
      '',
      primeraOculta ? 'menos de 5' : a.retencion.primeraHora,
    );
    fila(
      'retencion',
      'activos_ultima_hora',
      '',
      ultimaOculta ? 'menos de 5' : a.retencion.ultimaHora,
    );
    if (a.retencion.apertura) {
      fila(
        'retencion',
        'apertura',
        a.retencion.apertura.titulo,
        a.retencion.apertura.participantes,
      );
    }
    if (a.retencion.cierre) {
      fila('retencion', 'cierre', a.retencion.cierre.titulo, a.retencion.cierre.participantes);
    }
  }
  if (a.retencionFinal) {
    const { actividad, personas, conRetoDeCierre } = a.retencionFinal;
    fila('retencion', 'hasta_el_final', actividad, personas);
    if (conRetoDeCierre !== null) {
      fila('retencion', 'reto_de_cierre', actividad, conRetoDeCierre);
    }
  }
  const p = datos.participacion;
  fila('participacion', 'participaciones', '', p.participaciones);
  if (p.conReto !== undefined) fila('participacion', 'con_reto', '', p.conReto);
  if (p.conCanje !== undefined) fila('participacion', 'con_canje', '', p.conCanje);
  for (const r of p.porReto) {
    fila('retos', 'participaciones', r.nombre, r.participaciones);
    fila('retos', 'tope', r.nombre, r.tope);
    if (r.personas !== undefined) fila('retos', 'personas', r.nombre, r.personas);
    if (r.grupo) fila('retos', 'grupo', r.nombre, r.grupo);
  }
  for (const l of p.porLugar) {
    fila('lugares', 'participaciones', l.nombre, l.participaciones);
    if (l.personas !== undefined) fila('lugares', 'personas', l.nombre, l.personas);
  }
  const soloSponsors = hasSoloSponsors(p.porSponsor);
  const seccion = soloSponsors ? 'sponsors' : 'organizaciones';
  for (const s of p.porSponsor) {
    if (!soloSponsors) fila(seccion, 'relacion', s.nombre, NOMBRES_RELACION[getRelacion(s)]);
    fila(seccion, 'participaciones', s.nombre, s.participaciones);
    if (s.personas !== undefined) fila(seccion, 'personas', s.nombre, s.personas);
    if (s.retos !== undefined) fila(seccion, 'retos', s.nombre, s.retos);
  }
  fila('fotos', 'enviadas', '', p.fotos.enviadas);
  fila('fotos', 'aprobadas', '', p.fotos.aprobadas);
  fila('fotos', 'rechazadas', '', p.fotos.rechazadas);
  fila('fotos', 'con_autorizacion', '', p.fotos.conAutorizacion);
  for (const g of p.porGrupo ?? []) {
    fila('grupos', 'presentes', g.nombre, g.presentes);
    fila('grupos', 'participaciones', g.nombre, g.participaciones);
  }
  const pt = datos.puntos;
  fila('puntos', 'ganados', '', pt.ganados);
  fila('puntos', 'canjeados', '', pt.canjeados);
  fila('puntos', 'ajustados', '', pt.ajustados);
  fila('puntos', 'vencidos', '', pt.vencidos);
  for (const aj of pt.ajustes) fila('puntos', 'ajustes', aj.categoria, aj.total);
  fila('puntos', 'anulaciones', '', pt.anulaciones);
  const pr = datos.premios;
  fila('premios', 'canjes', '', pr.canjes);
  fila('premios', 'gratuitos', '', pr.gratuitos);
  fila('premios', 'entregados', '', pr.entregados);
  for (const x of pr.porPremio) {
    fila('premios', 'entregados', x.nombre, x.entregados);
    fila('premios', 'anulados', x.nombre, x.anulados);
    fila('premios', 'sobrante', x.nombre, x.sobrante);
    if (x.stockTotal !== undefined) fila('premios', 'stock_total', x.nombre, x.stockTotal);
  }
  if (stellar) {
    fila('stellar', 'red', '', stellar.red);
    fila('stellar', 'estado', '', stellar.estado);
    fila('stellar', 'contrato', '', stellar.contratoId ?? '');
    fila('stellar', 'huella_final', '', stellar.huellaFinal ?? '');
    fila('stellar', 'evidencia_sha256', '', stellar.evidenciaSha256 ?? '');
    for (const l of stellar.lotes) fila('stellar', 'lote', String(l.numero), l.txHash ?? '');
  }
  return '﻿' + filas.map((f) => f.map(toCeldaCsv).join(',')).join('\r\n') + '\r\n';
}
