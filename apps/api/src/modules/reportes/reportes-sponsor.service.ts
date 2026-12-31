import { createHmac } from 'node:crypto';
import { and, asc, eq } from 'drizzle-orm';
import {
  eventos,
  reportes,
  reportesSponsor,
  sponsors,
  withOrganizacion,
  type Db,
  type Tx,
} from '@pasitos/db';
import {
  AppError,
  canDo,
  MAX_SPONSORS_ZIP,
  toReporteSponsorPublico,
  toSlugArchivoSponsor,
  VERSION_REPORTE,
  type DatosReporte,
  type ModoHorasExportar,
  type ReporteSponsorPanel,
  type ResumenSponsorLista,
} from '@pasitos/dominio';
import type { DatosCompartirReporte } from '@pasitos/dominio/esquemas';
import { buildDatosReporte, buildDatosSponsor, getStellarReporte } from '@pasitos/libro';
import { uuidv7 } from 'uuidv7';
import type { ContextoEvento } from '../../common/permisos/marcas';
import type { Reloj } from '../auth/sesiones.service';
import { toActor } from '../bitacora/actores';
import { BitacoraService } from '../bitacora/bitacora.service';
import { renderPdfSponsor, type EnlacePdfSponsor } from './pdf/sponsor-pdf';
import { checkModulo, getModulosReporte } from './modulos-reporte';
import { getTokenReporte, hashTokenReporte, type OpcionesReportes } from './reportes.service';
import { getStellarEnPantalla } from './verificacion-reporte';
import { buildZip, type EntradaZip } from '../../common/archivos/zip';

type FilaReporteSponsor = typeof reportesSponsor.$inferSelect;

/** Token del enlace público de un sponsor (HU-M114 §2): prefijo propio para nunca cruzar con el del evento. */
export function getTokenReporteSponsor(llave: string, filaId: string, version: number): string {
  return createHmac('sha256', llave)
    .update(`reporte-sponsor:${filaId}:${version}`)
    .digest('base64url');
}

/**
 * Reporte por sponsor (HU-M113) y su enlace público (HU-M114). No modifica `ReportesService`. Todo pide
 * el módulo `reportes_sponsor` en el evento, y va completo aunque no tenga las estadísticas avanzadas
 * (HU-M513).
 */
export class ReportesSponsorService {
  private readonly bitacora = new BitacoraService();

  constructor(
    private readonly db: Db,
    private readonly reloj: Reloj,
    private readonly opciones: OpcionesReportes,
  ) {}

  list(contexto: ContextoEvento): Promise<ResumenSponsorLista[]> {
    const puedeCompartir = canDo(contexto.rol, 'reporte.share');
    return withOrganizacion(this.db, contexto.organizacionId, async (tx) => {
      const { evento, datosEvento } = await this.loadEventoYDatos(tx, contexto);
      const filtroSponsor = contexto.sponsorAlcance
        ? and(eq(sponsors.eventoId, evento.id), eq(sponsors.id, contexto.sponsorAlcance))
        : eq(sponsors.eventoId, evento.id);
      const lista = await tx
        .select({
          id: sponsors.id,
          nombre: sponsors.nombre,
          logoArchivoId: sponsors.logoArchivoId,
        })
        .from(sponsors)
        .where(filtroSponsor)
        .orderBy(asc(sponsors.orden), asc(sponsors.nombre));

      const compartidos = await tx
        .select()
        .from(reportesSponsor)
        .where(eq(reportesSponsor.eventoId, evento.id));
      const mapaCompartidos = new Map(compartidos.map((c) => [c.sponsorId, c]));
      const presentes = datosEvento.asistencia.presentes;

      return lista.map<ResumenSponsorLista>((s) => {
        const filaSponsor = datosEvento.participacion.porSponsor.find((x) =>
          x.id !== undefined ? x.id === s.id : x.nombre === s.nombre,
        );
        const retos =
          filaSponsor?.retos ??
          datosEvento.participacion.porReto.filter((r) =>
            r.sponsorId !== undefined ? r.sponsorId === s.id : r.sponsor === s.nombre,
          ).length;
        const participaciones = filaSponsor?.participaciones ?? 0;
        const personas =
          filaSponsor?.personas !== undefined ? filaSponsor.personas : retos === 0 ? 0 : null;
        const alcancePorcentaje =
          personas !== null && presentes > 0
            ? Math.min(100, Math.round((personas / presentes) * 100))
            : null;
        const enlaceFila = mapaCompartidos.get(s.id) ?? null;
        return {
          id: s.id,
          nombre: s.nombre,
          logo: s.logoArchivoId ? `/api/v1/archivos/${s.logoArchivoId}/400` : null,
          retos,
          participaciones,
          personas,
          alcancePorcentaje,
          publico: Boolean(enlaceFila?.publico),
          enlacePublico:
            puedeCompartir && enlaceFila?.publico ? this.getEnlaceSponsor(enlaceFila) : null,
        };
      });
    });
  }

  get(contexto: ContextoEvento, sponsorId: string): Promise<ReporteSponsorPanel> {
    const puedeCompartir = canDo(contexto.rol, 'reporte.share');
    return withOrganizacion(this.db, contexto.organizacionId, async (tx) => {
      const { evento, datosEvento } = await this.loadEventoYDatos(tx, contexto);
      const datos = await buildDatosSponsor(tx, evento.id, sponsorId, datosEvento);
      if (!datos) throw new AppError('NO_ENCONTRADO');
      const stellar = await getStellarEnPantalla(
        tx,
        evento.id,
        this.opciones,
        datos.porReto.map((r) => r.numero),
      );
      const [enlaceFila] = await tx
        .select()
        .from(reportesSponsor)
        .where(
          and(eq(reportesSponsor.eventoId, evento.id), eq(reportesSponsor.sponsorId, sponsorId)),
        );
      return {
        // En la pantalla del sponsor las horas <5 ya se muestran como "menos de 5" (HU-M113 §5).
        datos: toReporteSponsorPublico(datos),
        stellar,
        publico: Boolean(enlaceFila?.publico),
        enlacePublico:
          puedeCompartir && enlaceFila?.publico ? this.getEnlaceSponsor(enlaceFila) : null,
        compartible: evento.tipo !== 'demo',
      };
    });
  }

  getPdf(
    contexto: ContextoEvento,
    sponsorId: string,
    horas: ModoHorasExportar = 'ocultar',
  ): Promise<{ contenido: Buffer; archivo: string }> {
    const modoHoras = this.resolveModoHoras(contexto, horas);
    return withOrganizacion(this.db, contexto.organizacionId, async (tx) => {
      const { evento, filaReporte, datosEvento } = await this.loadEventoYDatos(tx, contexto);
      const datosBase = await buildDatosSponsor(tx, evento.id, sponsorId, datosEvento);
      if (!datosBase) throw new AppError('NO_ENCONTRADO');
      const stellar = await getStellarReporte(tx, evento.id, this.opciones.red);
      const datosPdf = modoHoras === 'ocultar' ? toReporteSponsorPublico(datosBase) : datosBase;
      const enlaces = await this.getEnlacesPdf(tx, evento.id, filaReporte);
      const contenido = renderPdfSponsor(datosPdf, stellar, enlaces(sponsorId), {
        horas: modoHoras,
      });

      await this.bitacora.record(tx, {
        actor: toActor(contexto),
        accion: 'reporte.descargar',
        organizacionId: contexto.organizacionId,
        eventoId: evento.id,
        objeto: { tipo: 'sponsor', id: sponsorId, nombre: datosBase.sponsor.nombre },
        despues: { formato: 'pdf_sponsor', sponsorId, horas: modoHoras },
      });

      const slugSponsor = toSlugArchivoSponsor(datosBase.sponsor.nombre);
      return { contenido, archivo: `reporte-${evento.slug}-${slugSponsor}.pdf` };
    });
  }

  getZip(
    contexto: ContextoEvento,
    horas: ModoHorasExportar = 'ocultar',
  ): Promise<{ contenido: Buffer; archivo: string }> {
    const modoHoras = this.resolveModoHoras(contexto, horas);
    return withOrganizacion(this.db, contexto.organizacionId, async (tx) => {
      const { evento, filaReporte, datosEvento } = await this.loadEventoYDatos(tx, contexto);
      const lista = await tx
        .select({ id: sponsors.id, nombre: sponsors.nombre })
        .from(sponsors)
        .where(eq(sponsors.eventoId, evento.id))
        .orderBy(asc(sponsors.orden), asc(sponsors.nombre));

      if (lista.length > MAX_SPONSORS_ZIP) {
        throw new AppError('DEMASIADOS_SPONSORS');
      }

      const stellar = await getStellarReporte(tx, evento.id, this.opciones.red);
      const enlaces = await this.getEnlacesPdf(tx, evento.id, filaReporte);
      const usados = new Map<string, number>();
      const entradas: EntradaZip[] = [];

      for (const s of lista) {
        const datosBase = await buildDatosSponsor(tx, evento.id, s.id, datosEvento);
        if (!datosBase) continue;
        const datosPdf = modoHoras === 'ocultar' ? toReporteSponsorPublico(datosBase) : datosBase;
        const pdf = renderPdfSponsor(datosPdf, stellar, enlaces(s.id), { horas: modoHoras });
        const base = toSlugArchivoSponsor(s.nombre);
        const cuenta = (usados.get(base) ?? 0) + 1;
        usados.set(base, cuenta);
        const sufijo = cuenta > 1 ? `-${cuenta}` : '';
        entradas.push({
          nombre: `reporte-${evento.slug}-${base}${sufijo}.pdf`,
          datos: pdf,
        });
      }

      await this.bitacora.record(tx, {
        actor: toActor(contexto),
        accion: 'reporte.descargar',
        organizacionId: contexto.organizacionId,
        eventoId: evento.id,
        objeto: { tipo: 'reporte', id: filaReporte.id, nombre: evento.nombre },
        despues: { formato: 'zip_sponsors', horas: modoHoras, sponsors: entradas.length },
      });

      return {
        contenido: buildZip(entradas, this.reloj.now()),
        archivo: `reportes-organizaciones-${evento.slug}.zip`,
      };
    });
  }

  /** Compartir, dejar de compartir o cambiar el enlace público de un sponsor (HU-M114 §3). */
  share(
    contexto: ContextoEvento,
    sponsorId: string,
    datos: DatosCompartirReporte,
  ): Promise<{ publico: boolean; enlacePublico: string | null }> {
    return withOrganizacion(this.db, contexto.organizacionId, async (tx) => {
      const { evento } = await this.loadEventoYDatos(tx, contexto);
      if (datos.publico && evento.tipo === 'demo') throw new AppError('REPORTE_NO_COMPARTIBLE');
      const [sponsor] = await tx
        .select({ id: sponsors.id, nombre: sponsors.nombre })
        .from(sponsors)
        .where(and(eq(sponsors.id, sponsorId), eq(sponsors.eventoId, evento.id)));
      if (!sponsor) throw new AppError('NO_ENCONTRADO');

      const [actual] = await tx
        .select()
        .from(reportesSponsor)
        .where(
          and(eq(reportesSponsor.eventoId, evento.id), eq(reportesSponsor.sponsorId, sponsorId)),
        );

      const ahora = this.reloj.now();
      const filaId = actual?.id ?? uuidv7();
      const cambiar =
        datos.publico &&
        ((actual?.tokenPublicoHash ?? null) === null || Boolean(datos.cambiarEnlace));
      const versionPrevia = actual?.enlaceVersion ?? 0;
      const version =
        cambiar && actual?.tokenPublicoHash !== null && actual !== undefined
          ? versionPrevia + 1
          : versionPrevia;
      const hash = datos.publico
        ? hashTokenReporte(getTokenReporteSponsor(this.opciones.llaveDatos, filaId, version))
        : (actual?.tokenPublicoHash ?? null);

      const [guardada] = actual
        ? await tx
            .update(reportesSponsor)
            .set({
              publico: datos.publico,
              tokenPublicoHash: hash,
              enlaceVersion: version,
              ...(datos.publico && !actual.publico
                ? { publicadoAt: ahora, publicadoPor: contexto.usuarioId }
                : {}),
              updatedAt: ahora,
            })
            .where(eq(reportesSponsor.id, actual.id))
            .returning()
        : await tx
            .insert(reportesSponsor)
            .values({
              id: filaId,
              organizacionId: contexto.organizacionId,
              eventoId: evento.id,
              sponsorId: sponsor.id,
              publico: datos.publico,
              tokenPublicoHash: hash,
              enlaceVersion: version,
              publicadoAt: datos.publico ? ahora : null,
              publicadoPor: datos.publico ? contexto.usuarioId : null,
              updatedAt: ahora,
            })
            .returning();

      const eraPublico = Boolean(actual?.publico);
      const accion = !datos.publico
        ? 'reporte_sponsor.despublicar'
        : eraPublico && version !== versionPrevia
          ? 'reporte_sponsor.cambiar_enlace'
          : 'reporte_sponsor.publicar';

      if (datos.publico !== eraPublico || version !== versionPrevia) {
        await this.bitacora.record(tx, {
          actor: toActor(contexto),
          accion,
          organizacionId: contexto.organizacionId,
          eventoId: evento.id,
          objeto: { tipo: 'sponsor', id: sponsor.id, nombre: sponsor.nombre },
          antes: { publico: eraPublico },
          despues: { publico: datos.publico },
        });
      }

      const filaFinal = guardada ?? actual;
      return {
        publico: Boolean(filaFinal?.publico),
        enlacePublico: filaFinal?.publico ? this.getEnlaceSponsor(filaFinal) : null,
      };
    });
  }

  private resolveModoHoras(contexto: ContextoEvento, horas: ModoHorasExportar): ModoHorasExportar {
    return horas === 'mostrar' && canDo(contexto.rol, 'reporte.regenerate') ? 'mostrar' : 'ocultar';
  }

  private getEnlaceSponsor(fila: FilaReporteSponsor): string {
    const token = getTokenReporteSponsor(this.opciones.llaveDatos, fila.id, fila.enlaceVersion);
    return `${this.opciones.publicUrl}/reporte/sponsor/${token}`;
  }

  /**
   * El enlace y el QR del PDF de cada sponsor (HU-M427 §1): su propio reporte si está compartido,
   * donde puede comprobar sus números; si no, el del evento.
   */
  private async getEnlacesPdf(
    tx: Tx,
    eventoId: string,
    filaReporte: typeof reportes.$inferSelect,
  ): Promise<(sponsorId: string) => EnlacePdfSponsor | null> {
    const compartidos = await tx
      .select()
      .from(reportesSponsor)
      .where(and(eq(reportesSponsor.eventoId, eventoId), eq(reportesSponsor.publico, true)));
    const propios = new Map(compartidos.map((f) => [f.sponsorId, this.getEnlaceSponsor(f)]));
    const delEvento = this.getEnlaceEvento(filaReporte);
    return (sponsorId) => {
      const propio = propios.get(sponsorId);
      if (propio) return { de: 'sponsor', url: propio };
      return delEvento ? { de: 'evento', url: delEvento } : null;
    };
  }

  private getEnlaceEvento(fila: typeof reportes.$inferSelect): string | null {
    if (!fila.publico) return null;
    const token = getTokenReporte(this.opciones.llaveDatos, fila.id, fila.enlaceVersion);
    return `${this.opciones.publicUrl}/reporte/${token}`;
  }

  private async loadEventoYDatos(tx: Tx, contexto: ContextoEvento) {
    const [evento] = await tx
      .select({
        id: eventos.id,
        nombre: eventos.nombre,
        slug: eventos.slug,
        tipo: eventos.tipo,
        estado: eventos.estado,
        cerradoAt: eventos.cerradoAt,
      })
      .from(eventos)
      .where(eq(eventos.id, contexto.eventoId));
    if (!evento) throw new AppError('NO_ENCONTRADO');
    if (evento.estado !== 'cerrado') throw new AppError('REPORTE_NO_DISPONIBLE');
    checkModulo(
      await getModulosReporte(tx, evento, contexto.rol, this.reloj.now()),
      'reportes_sponsor',
    );

    const [guardado] = await tx.select().from(reportes).where(eq(reportes.eventoId, evento.id));
    if (guardado && guardado.version === VERSION_REPORTE) {
      return { evento, filaReporte: guardado, datosEvento: guardado.datos as DatosReporte };
    }
    const ahora = this.reloj.now();
    const datos = await buildDatosReporte(tx, evento.id, null, ahora);
    if (!datos) throw new AppError('NO_ENCONTRADO');
    const [fila] = await tx
      .insert(reportes)
      .values({
        id: uuidv7(),
        organizacionId: contexto.organizacionId,
        eventoId: evento.id,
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
    return { evento, filaReporte: fila, datosEvento: datos };
  }
}
