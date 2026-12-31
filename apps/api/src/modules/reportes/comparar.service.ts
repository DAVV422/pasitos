import { and, eq, inArray } from 'drizzle-orm';
import {
  eventos,
  getEstadosModulos,
  reportes,
  withOrganizacion,
  type Db,
  type Tx,
} from '@pasitos/db';
import {
  AppError,
  canDo,
  getComparativo,
  VERSION_REPORTE,
  type DatosComparativo,
  type DatosReporte,
} from '@pasitos/dominio';
import { buildDatosReporte } from '@pasitos/libro';
import type { MisEventosService, RolesRepository } from '../../common/permisos/roles.repository';
import type { ContextoSesion, Reloj } from '../auth/sesiones.service';

/**
 * Comparativo entre 2 y 4 eventos cerrados de la misma organización (HU-M111).
 * Pide el módulo `comparar_eventos` en cada uno (HU-M513 §2).
 * Verifica permiso `reporte.read` y ausencia de `sponsorAlcance` en cada evento antes de leer nada.
 */
export class CompararService {
  constructor(
    private readonly db: Db,
    private readonly roles: RolesRepository,
    private readonly misEventos: MisEventosService,
    private readonly reloj: Reloj,
  ) {}

  /** De los eventos cerrados que puede ver, los que no se pueden comparar. */
  async listSinModulo(sesion: ContextoSesion): Promise<{ eventoIds: string[] }> {
    const mios = (await this.misEventos.listEventos(sesion.usuario.id)).filter(
      (e) => e.estado === 'cerrado',
    );
    const eventoIds: string[] = [];
    for (const organizacionId of new Set(mios.map((e) => e.organizacion_id))) {
      const suyos = mios.filter((e) => e.organizacion_id === organizacionId).map((e) => e.id);
      eventoIds.push(
        ...(await withOrganizacion(this.db, organizacionId, (tx) => this.findSinModulo(tx, suyos))),
      );
    }
    return { eventoIds };
  }

  private async findSinModulo(tx: Tx, eventoIds: readonly string[]): Promise<string[]> {
    const filas = await tx
      .select({ id: eventos.id, cerradoAt: eventos.cerradoAt })
      .from(eventos)
      .where(and(inArray(eventos.id, [...eventoIds]), eq(eventos.estado, 'cerrado')));
    const ahora = this.reloj.now();
    const sinModulo: string[] = [];
    for (const evento of filas) {
      const { comparar_eventos: comparar } = await getEstadosModulos(tx, evento, ahora);
      if (comparar.estado !== 'vigente') sinModulo.push(evento.id);
    }
    return sinModulo;
  }

  async compare(sesion: ContextoSesion, eventoIds: readonly string[]): Promise<DatosComparativo> {
    const resueltos = await Promise.all(
      eventoIds.map(async (id) => {
        const evento = await this.roles.findEvento(id);
        if (!evento) return null;
        const rol = await this.roles.findRol(sesion.usuario.id, evento);
        if (!rol || !canDo(rol.rol, 'reporte.read') || rol.sponsorAlcance !== null) {
          return null;
        }
        return evento;
      }),
    );

    if (resueltos.some((e) => e === null)) {
      throw new AppError('SIN_PERMISO');
    }
    const elegidos = resueltos as NonNullable<(typeof resueltos)[number]>[];
    const organizacionId = elegidos[0]!.organizacionId;
    if (elegidos.some((e) => e.organizacionId !== organizacionId)) {
      throw new AppError('SIN_PERMISO');
    }

    const noCerrados = elegidos.filter((e) => e.estado !== 'cerrado');
    if (noCerrados.length > 0) {
      throw new AppError('REPORTE_NO_DISPONIBLE', {
        errors: noCerrados.map((e) => ({
          field: 'eventos',
          code: 'REPORTE_NO_DISPONIBLE',
          message: e.id,
        })),
      });
    }

    return withOrganizacion(this.db, organizacionId, async (tx) => {
      const sinModulo = await this.findSinModulo(tx, eventoIds);
      if (sinModulo.length > 0) {
        throw new AppError('MODULO_NO_INCLUIDO', {
          detail: 'Alguno de los eventos elegidos no incluye la comparación. Quítalo de la lista.',
          errors: sinModulo.map((id) => ({
            field: 'eventos',
            code: 'MODULO_NO_INCLUIDO',
            message: id,
          })),
        });
      }
      const guardados = await tx
        .select({
          eventoId: reportes.eventoId,
          datos: reportes.datos,
          version: reportes.version,
        })
        .from(reportes)
        .where(inArray(reportes.eventoId, [...eventoIds]));
      const mapaGuardados = new Map(
        guardados
          .filter((g) => g.version === VERSION_REPORTE)
          .map((g) => [g.eventoId, g.datos as DatosReporte]),
      );

      const datosPorEvento: { readonly id: string; readonly datos: DatosReporte }[] = [];
      for (const id of eventoIds) {
        const datos = mapaGuardados.get(id) ?? (await buildDatosReporte(tx, id, null));
        if (!datos) throw new AppError('NO_ENCONTRADO');
        datosPorEvento.push({ id, datos });
      }
      return getComparativo(datosPorEvento);
    });
  }
}
