import { createHash, createHmac } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { normalize, resolve, sep } from 'node:path';
import { Logger } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import { archivos, eventos, reportes, withOrganizacion, type Db, type Tx } from '@pasitos/db';
import {
  AppError,
  buildCsvReporte,
  canDo,
  toReportePublico,
  validateTramo,
  VERSION_REPORTE,
  type DatosReporte,
  type ModoHorasExportar,
  type ReportePanel,
  type SeccionReporte,
  type TramoReporte,
} from '@pasitos/dominio';
import type { DatosCompartirReporte } from '@pasitos/dominio/esquemas';
import { buildDatosReporte, getLimitesReporte, getStellarReporte } from '@pasitos/libro';
import { uuidv7 } from 'uuidv7';
import type { ContextoEvento } from '../../common/permisos/marcas';
import type { Reloj } from '../auth/sesiones.service';
import { toActor } from '../bitacora/actores';
import { BitacoraService } from '../bitacora/bitacora.service';
import { toImagenPdf } from './pdf/imagen';
import type { ImagenPdf } from '../registro/imprimible';
import { getDesbloqueo } from '../planes/desbloqueo';
import {
  checkModulo,
  getModulosReporte,
  hasModulo,
  toReporteDelPanel,
  type EventoConModulos,
  type ModulosReporte,
} from './modulos-reporte';
import { renderPdfReporte } from './reporte-pdf';
import { getStellarEnPantalla } from './verificacion-reporte';

export interface OpcionesReportes {
  readonly red: 'local' | 'testnet';
  /** `LOTES_PUBLICOS`: la pantalla dice si se puede hacer la revisión completa (HU-M518). */
  readonly lotesPublicos: boolean;
  readonly publicUrl: string;
  /** Para calcular el token del enlace público (HMAC): así se puede volver a mostrar. */
  readonly llaveDatos: string;
  /** Directorio base del volumen de archivos (para embeber el logo en el PDF, HU-M107 §1.1). */
  readonly archivosDir?: string;
}

type FilaReporte = typeof reportes.$inferSelect;

/** El token del enlace público: un HMAC del reporte y la versión del enlace (32 bytes). */
export function getTokenReporte(llave: string, reporteId: string, version: number): string {
  return createHmac('sha256', llave).update(`reporte:${reporteId}:${version}`).digest('base64url');
}

export function hashTokenReporte(token: string): Buffer {
  return createHash('sha256').update(token).digest();
}

/**
 * El reporte del evento (HU-402). Se arma la primera vez que se pide, con el evento ya cerrado, y
 * queda guardado: el evento cerrado ya no cambia. El tramo, el PDF y el CSV se calculan en el
 * momento.
 */
export class ReportesService {
  private readonly logger = new Logger(ReportesService.name);
  private readonly bitacora = new BitacoraService();

  constructor(
    private readonly db: Db,
    private readonly reloj: Reloj,
    private readonly opciones: OpcionesReportes,
  ) {}

  get(contexto: ContextoEvento): Promise<ReportePanel> {
    return withOrganizacion(this.db, contexto.organizacionId, async (tx) => {
      const { evento, fila } = await this.load(tx, contexto);
      return this.toPanel(tx, contexto, evento, fila);
    });
  }

  /**
   * El reporte de un tramo (§3.1): se calcula con lo que pasó dentro del tramo. Es parte de las
   * estadísticas avanzadas (HU-M513).
   */
  getTramo(contexto: ContextoEvento, tramo: TramoReporte): Promise<DatosReporte> {
    return withOrganizacion(this.db, contexto.organizacionId, async (tx) => {
      const evento = await this.getEventoCerrado(tx, contexto.eventoId);
      checkModulo(await this.getModulos(tx, contexto, evento), 'estadisticas_avanzadas');
      return this.buildTramo(tx, contexto.eventoId, tramo);
    });
  }

  regenerate(contexto: ContextoEvento): Promise<ReportePanel> {
    return withOrganizacion(this.db, contexto.organizacionId, async (tx) => {
      const evento = await this.getEventoCerrado(tx, contexto.eventoId);
      const fila = await this.save(tx, contexto, evento.id);
      await this.bitacora.record(tx, {
        actor: toActor(contexto),
        accion: 'reporte.regenerar',
        organizacionId: contexto.organizacionId,
        eventoId: evento.id,
        objeto: { tipo: 'reporte', id: fila.id, nombre: evento.nombre },
      });
      return this.toPanel(tx, contexto, evento, fila);
    });
  }

  /**
   * Compartir, dejar de compartir, cambiar el enlace (§5) y elegir qué muestra (HU-M513 §4). Solo el
   * dueño. La primera vez muestra solo lo simple, salvo lo que se elija.
   */
  share(contexto: ContextoEvento, datos: DatosCompartirReporte): Promise<ReportePanel> {
    return withOrganizacion(this.db, contexto.organizacionId, async (tx) => {
      const { evento, fila } = await this.load(tx, contexto);
      if (datos.publico && evento.tipo === 'demo') throw new AppError('REPORTE_NO_COMPARTIBLE');
      const cambiar = datos.publico && (fila.tokenPublicoHash === null || datos.cambiarEnlace);
      const version =
        cambiar && fila.tokenPublicoHash !== null ? fila.enlaceVersion + 1 : fila.enlaceVersion;
      const hash = datos.publico
        ? hashTokenReporte(getTokenReporte(this.opciones.llaveDatos, fila.id, version))
        : fila.tokenPublicoHash;
      const ahora = this.reloj.now();
      const antes = fila.seccionesPublicas as SeccionReporte[] | null;
      const secciones =
        datos.secciones ?? (datos.publico && fila.tokenPublicoHash === null ? [] : antes);
      if (datos.secciones?.length) {
        checkModulo(await this.getModulos(tx, contexto, evento), 'estadisticas_avanzadas');
      }
      const [nueva] = await tx
        .update(reportes)
        .set({
          publico: datos.publico,
          tokenPublicoHash: hash,
          enlaceVersion: version,
          seccionesPublicas: secciones,
          ...(datos.publico && !fila.publico
            ? { publicadoAt: ahora, publicadoPor: contexto.usuarioId }
            : {}),
          updatedAt: ahora,
        })
        .where(eq(reportes.id, fila.id))
        .returning();
      const accion = !datos.publico
        ? 'reporte.despublicar'
        : fila.publico && version !== fila.enlaceVersion
          ? 'reporte.cambiar_enlace'
          : 'reporte.publicar';
      if (datos.publico !== fila.publico || version !== fila.enlaceVersion) {
        await this.bitacora.record(tx, {
          actor: toActor(contexto),
          accion,
          organizacionId: contexto.organizacionId,
          eventoId: evento.id,
          objeto: { tipo: 'reporte', id: fila.id, nombre: evento.nombre },
          antes: { publico: fila.publico, secciones: antes },
          despues: { publico: datos.publico, secciones },
        });
      } else if (String(antes) !== String(secciones)) {
        await this.bitacora.record(tx, {
          actor: toActor(contexto),
          accion: 'reporte.elegir_secciones',
          organizacionId: contexto.organizacionId,
          eventoId: evento.id,
          objeto: { tipo: 'reporte', id: fila.id, nombre: evento.nombre },
          antes: { secciones: antes },
          despues: { secciones },
        });
      }
      return this.toPanel(tx, contexto, evento, nueva ?? fila);
    });
  }

  /** El PDF de 1 a 3 páginas, siempre del evento completo (§8, HU-M106 §2.1, HU-M107). */
  getPdf(
    contexto: ContextoEvento,
    horas: ModoHorasExportar = 'ocultar',
  ): Promise<{ contenido: Buffer; archivo: string }> {
    const modoHoras = this.resolveModoHoras(contexto, horas);
    return withOrganizacion(this.db, contexto.organizacionId, async (tx) => {
      const { evento, fila } = await this.load(tx, contexto);
      const stellar = await getStellarReporte(tx, evento.id, this.opciones.red);
      const logo = await this.loadLogoPdf(tx, evento.logoArchivoId);
      const datosBase = toReporteDelPanel(
        fila.datos as DatosReporte,
        await this.getModulos(tx, contexto, evento),
      );
      const datosPdf = modoHoras === 'ocultar' ? toReportePublico(datosBase) : datosBase;
      const contenido = renderPdfReporte(datosPdf, stellar, this.getEnlace(fila), {
        horas: modoHoras,
        logo,
      });
      await this.recordDescarga(tx, contexto, fila, evento.nombre, 'pdf', null, modoHoras);
      return { contenido, archivo: `reporte-${evento.slug}.pdf` };
    });
  }

  /** Carga la variante `400` del logo del evento para el PDF; si falla, solo registra un aviso. */
  private async loadLogoPdf(tx: Tx, archivoId: string | null): Promise<ImagenPdf | null> {
    if (!archivoId || !this.opciones.archivosDir) return null;
    try {
      const [archivo] = await tx
        .select({ estado: archivos.estado, variantes: archivos.variantes })
        .from(archivos)
        .where(eq(archivos.id, archivoId));
      const relativa = (archivo?.variantes as Record<string, string> | null)?.['400'];
      if (!archivo || archivo.estado !== 'aprobado' || !relativa) return null;
      const carpeta = resolve(this.opciones.archivosDir, 'eventos');
      const ruta = normalize(resolve(this.opciones.archivosDir, relativa));
      if (!ruta.startsWith(carpeta + sep)) return null;
      const buffer = await readFile(ruta);
      return await toImagenPdf(buffer);
    } catch {
      this.logger.warn({ archivoId }, 'No se pudo cargar el logo del evento para el PDF');
      return null;
    }
  }

  /** El CSV, del evento completo o del tramo elegido (§3.1, HU-M106 §2.1). */
  getCsv(
    contexto: ContextoEvento,
    tramo: TramoReporte | null,
    horas: ModoHorasExportar = 'ocultar',
  ): Promise<{ contenido: string; archivo: string }> {
    const modoHoras = this.resolveModoHoras(contexto, horas);
    return withOrganizacion(this.db, contexto.organizacionId, async (tx) => {
      const { evento, fila } = await this.load(tx, contexto);
      checkModulo(await this.getModulos(tx, contexto, evento), 'estadisticas_avanzadas');
      const datos = tramo
        ? await this.buildTramo(tx, evento.id, tramo)
        : (fila.datos as DatosReporte);
      const stellar = tramo ? null : await getStellarReporte(tx, evento.id, this.opciones.red);
      await this.recordDescarga(tx, contexto, fila, evento.nombre, 'csv', tramo, modoHoras);
      return {
        contenido: buildCsvReporte(datos, stellar, { horas: modoHoras }),
        archivo: `reporte-${evento.slug}.csv`,
      };
    });
  }

  /** Solo D y C (`reporte.regenerate`) pueden exportar las horas con menos de 5 personas. */
  private resolveModoHoras(contexto: ContextoEvento, horas: ModoHorasExportar): ModoHorasExportar {
    return horas === 'mostrar' && canDo(contexto.rol, 'reporte.regenerate') ? 'mostrar' : 'ocultar';
  }

  private async buildTramo(tx: Tx, eventoId: string, tramo: TramoReporte) {
    const limites = await getLimitesReporte(tx, eventoId);
    if (!limites || validateTramo(tramo, limites)) {
      throw new AppError('VALIDACION', {
        errors: [
          {
            field: 'desde',
            code: 'FUERA_DEL_EVENTO',
            message: 'El tramo tiene que estar dentro del evento, de a 15 minutos.',
          },
        ],
      });
    }
    const normalizado = {
      desde: new Date(tramo.desde).toISOString(),
      hasta: new Date(tramo.hasta).toISOString(),
    };
    const datos = await buildDatosReporte(tx, eventoId, normalizado, this.reloj.now());
    if (!datos) throw new AppError('NO_ENCONTRADO');
    return datos;
  }

  private async recordDescarga(
    tx: Tx,
    contexto: ContextoEvento,
    fila: FilaReporte,
    nombre: string,
    formato: 'pdf' | 'csv',
    tramo: TramoReporte | null,
    horas: ModoHorasExportar,
  ) {
    await this.bitacora.record(tx, {
      actor: toActor(contexto),
      accion: 'reporte.descargar',
      organizacionId: contexto.organizacionId,
      eventoId: contexto.eventoId,
      objeto: { tipo: 'reporte', id: fila.id, nombre },
      despues: { formato, tramo, horas },
    });
  }

  private async getEventoCerrado(tx: Tx, eventoId: string) {
    const [evento] = await tx
      .select({
        id: eventos.id,
        nombre: eventos.nombre,
        slug: eventos.slug,
        tipo: eventos.tipo,
        estado: eventos.estado,
        cerradoAt: eventos.cerradoAt,
        organizacionId: eventos.organizacionId,
        logoArchivoId: eventos.logoArchivoId,
      })
      .from(eventos)
      .where(eq(eventos.id, eventoId));
    if (!evento) throw new AppError('NO_ENCONTRADO');
    if (evento.estado !== 'cerrado') throw new AppError('REPORTE_NO_DISPONIBLE');
    return evento;
  }

  /** El reporte guardado; si no está (o es de un formato viejo), se arma ahora. */
  private async load(tx: Tx, contexto: ContextoEvento) {
    const evento = await this.getEventoCerrado(tx, contexto.eventoId);
    const [guardado] = await tx.select().from(reportes).where(eq(reportes.eventoId, evento.id));
    const fila =
      guardado && guardado.version === VERSION_REPORTE
        ? guardado
        : await this.save(tx, contexto, evento.id);
    return { evento, fila };
  }

  private async save(tx: Tx, contexto: ContextoEvento, eventoId: string): Promise<FilaReporte> {
    const ahora = this.reloj.now();
    const datos = await buildDatosReporte(tx, eventoId, null, ahora);
    if (!datos) throw new AppError('NO_ENCONTRADO');
    const [fila] = await tx
      .insert(reportes)
      .values({
        id: uuidv7(),
        organizacionId: contexto.organizacionId,
        eventoId,
        version: VERSION_REPORTE,
        datos,
        generadoAt: ahora,
      })
      .onConflictDoUpdate({
        target: reportes.eventoId,
        set: { version: VERSION_REPORTE, datos, generadoAt: ahora, updatedAt: ahora },
      })
      .returning();
    if (!fila) throw new AppError('ERROR_INTERNO');
    return fila;
  }

  private getEnlace(fila: FilaReporte): string | null {
    if (!fila.publico) return null;
    const token = getTokenReporte(this.opciones.llaveDatos, fila.id, fila.enlaceVersion);
    return `${this.opciones.publicUrl}/reporte/${token}`;
  }

  getModulos(tx: Tx, contexto: ContextoEvento, evento: EventoConModulos): Promise<ModulosReporte> {
    return getModulosReporte(tx, evento, contexto.rol, this.reloj.now());
  }

  private async toPanel(
    tx: Tx,
    contexto: ContextoEvento,
    evento: Awaited<ReturnType<ReportesService['getEventoCerrado']>>,
    fila: FilaReporte,
  ): Promise<ReportePanel> {
    const modulos = await this.getModulos(tx, contexto, evento);
    const stellar = await getStellarEnPantalla(tx, fila.eventoId, this.opciones);
    const completo = hasModulo(modulos, 'estadisticas_avanzadas');
    return {
      datos: toReporteDelPanel(fila.datos as DatosReporte, modulos),
      // Uno de antes se selló en una sola pieza: el simple no se compara entero (HU-M513 §4.1).
      stellar:
        completo || stellar.selladoPorPartes ? stellar : { ...stellar, reporteSellado: false },
      publico: fila.publico,
      enlacePublico: this.getEnlace(fila),
      compartible: evento.tipo !== 'demo',
      modulosFaltantes: modulos.faltantes,
      plazos: modulos.plazos,
      seccionesPublicas: fila.seccionesPublicas as SeccionReporte[] | null,
      vistaPasitos: modulos.vistaPasitos,
      desbloqueo:
        contexto.rol === 'dueno' ? await getDesbloqueo(tx, evento, modulos, this.reloj) : null,
    };
  }
}
