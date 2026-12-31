import { and, eq, ne } from 'drizzle-orm';
import { eventos, getEstadosModulos, reportes, reportesSponsor, type Db } from '@pasitos/db';
import {
  AppError,
  formatUltimoDia,
  getUltimoDia,
  toReporteConSecciones,
  toReportePublico,
  toReporteSponsorPublico,
  type DatosReporte,
  type DatosSponsor,
  type Reporte,
  type ReporteSponsor,
  type SeccionReporte,
} from '@pasitos/dominio';
import { buildDatosReporte, buildDatosSponsor } from '@pasitos/libro';
import { getTokenReporte, hashTokenReporte } from '../reportes/reportes.service';
import { getStellarEnPantalla, type OpcionesVerificacion } from '../reportes/verificacion-reporte';

type OpcionesStellar = Pick<OpcionesVerificacion, 'red' | 'lotesPublicos'>;

/** El token es base64url de 32 bytes (43 letras). */
export const FORMATO_TOKEN_REPORTE = /^[A-Za-z0-9_-]{43}$/;

/**
 * El reporte que ve cualquiera con el enlace (HU-402 §5): sin los nombres de los registradores, y con
 * las partes que eligió el dueño (HU-M513 §4). No dice qué falta ni por qué.
 * `null` si el token no existe, si dejó de compartirse o si el evento es demo. Recibe la conexión de
 * sistema (no hay organización), como `evento-publico.ts`.
 */
export async function getReportePublico(
  sistema: Db,
  token: string,
  opciones: OpcionesStellar,
  ahora: Date,
): Promise<Reporte | null> {
  const fila = await findReporteCompartido(sistema, token, ahora);
  if (!fila) return null;
  const stellar = await getStellarEnPantalla(sistema, fila.eventoId, opciones);
  return {
    datos: fila.datos,
    // Uno de antes se selló en una sola pieza: si se oculta algo, no se compara entero (§4.1).
    stellar:
      fila.secciones === null || stellar.selladoPorPartes
        ? stellar
        : { ...stellar, reporteSellado: false },
  };
}

/**
 * De qué evento es el enlace, si todavía se comparte, y lo que muestra. `secciones` `null`: uno de
 * antes de poder elegir, que muestra todo mientras el evento tenga las estadísticas avanzadas.
 */
export async function findReporteCompartido(
  sistema: Db,
  token: string,
  ahora: Date,
): Promise<{
  eventoId: string;
  datos: DatosReporte;
  secciones: readonly SeccionReporte[] | null;
} | null> {
  if (!FORMATO_TOKEN_REPORTE.test(token)) return null;
  const [fila] = await sistema
    .select({
      eventoId: reportes.eventoId,
      datos: reportes.datos,
      secciones: reportes.seccionesPublicas,
      cerradoAt: eventos.cerradoAt,
    })
    .from(reportes)
    .innerJoin(eventos, eq(eventos.id, reportes.eventoId))
    .where(
      and(
        eq(reportes.tokenPublicoHash, hashTokenReporte(token)),
        eq(reportes.publico, true),
        ne(eventos.tipo, 'demo'),
      ),
    );
  if (!fila) return null;
  const { estadisticas_avanzadas: avanzadas } = await getEstadosModulos(
    sistema,
    { id: fila.eventoId, cerradoAt: fila.cerradoAt },
    ahora,
  );
  const secciones =
    avanzadas.estado === 'vigente' ? (fila.secciones as SeccionReporte[] | null) : [];
  const publico = toReportePublico(fila.datos as DatosReporte);
  return {
    eventoId: fila.eventoId,
    datos: secciones ? toReporteConSecciones(publico, secciones) : publico,
    secciones,
  };
}

/** El camino del reporte público de un evento (`/reporte/<token>`), si se comparte. */
export async function getCaminoReporte(
  sistema: Db,
  eventoId: string,
  llave: string,
): Promise<string | null> {
  const [fila] = await sistema
    .select({ id: reportes.id, publico: reportes.publico, version: reportes.enlaceVersion })
    .from(reportes)
    .where(eq(reportes.eventoId, eventoId));
  return fila?.publico ? `/reporte/${getTokenReporte(llave, fila.id, fila.version)}` : null;
}

/**
 * El reporte público de un sponsor (HU-M114 §3): solo sus totales, sin identificadores internos
 * y con las horas menores de 5 siempre ocultas.
 */
export async function getReporteSponsorPublico(
  sistema: Db,
  token: string,
  opciones: OpcionesStellar,
  ahora: Date,
): Promise<ReporteSponsor | null> {
  const fila = await findReporteSponsorCompartido(sistema, token, ahora);
  if (!fila) return null;
  const datosSponsor = await loadDatosSponsor(sistema, fila);
  if (!datosSponsor) return null;

  return {
    datos: toReporteSponsorPublico(datosSponsor),
    stellar: await getStellarEnPantalla(
      sistema,
      fila.eventoId,
      opciones,
      datosSponsor.porReto.map((r) => r.numero),
    ),
  };
}

/**
 * De qué evento y de qué sponsor es el enlace, si todavía se comparte. Si terminó el acceso del evento,
 * lo dice, con la fecha y sin hablar del plan (HU-M513 §7); si nunca lo tuvo, `null`.
 */
export async function findReporteSponsorCompartido(
  sistema: Db,
  token: string,
  ahora: Date,
): Promise<{ eventoId: string; sponsorId: string } | null> {
  if (!FORMATO_TOKEN_REPORTE.test(token)) return null;
  const [fila] = await sistema
    .select({
      eventoId: reportesSponsor.eventoId,
      sponsorId: reportesSponsor.sponsorId,
      cerradoAt: eventos.cerradoAt,
    })
    .from(reportesSponsor)
    .innerJoin(eventos, eq(eventos.id, reportesSponsor.eventoId))
    .where(
      and(
        eq(reportesSponsor.tokenPublicoHash, hashTokenReporte(token)),
        eq(reportesSponsor.publico, true),
        eq(eventos.estado, 'cerrado'),
        ne(eventos.tipo, 'demo'),
      ),
    );
  if (!fila) return null;
  const { reportes_sponsor: suyo } = await getEstadosModulos(
    sistema,
    { id: fila.eventoId, cerradoAt: fila.cerradoAt },
    ahora,
  );
  if (suyo.estado === 'sin_modulo') return null;
  if (suyo.estado === 'terminado' && suyo.fin) {
    throw new AppError('ACCESO_REPORTE_TERMINADO', {
      detail: `El acceso a este reporte terminó el ${formatUltimoDia(suyo.fin)}. Pídele al organizador que lo amplíe.`,
      meta: { hasta: getUltimoDia(suyo.fin) },
    });
  }
  return { eventoId: fila.eventoId, sponsorId: fila.sponsorId };
}

export async function loadDatosSponsor(
  sistema: Db,
  fila: { readonly eventoId: string; readonly sponsorId: string },
): Promise<DatosSponsor | null> {
  const [reporteEvento] = await sistema
    .select({ datos: reportes.datos })
    .from(reportes)
    .where(eq(reportes.eventoId, fila.eventoId));
  const datosEvento =
    (reporteEvento?.datos as DatosReporte | undefined) ??
    (await buildDatosReporte(sistema, fila.eventoId, null));
  if (!datosEvento) return null;

  return buildDatosSponsor(sistema, fila.eventoId, fila.sponsorId, datosEvento);
}
