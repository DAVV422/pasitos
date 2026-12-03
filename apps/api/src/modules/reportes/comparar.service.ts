import { inArray } from 'drizzle-orm';
import { reportes, withOrganizacion, type Db } from '@pasitos/db';
import {
  AppError,
  canDo,
  getComparativo,
  VERSION_REPORTE,
  type DatosComparativo,
  type DatosReporte,
} from '@pasitos/dominio';
import { buildDatosReporte } from '@pasitos/libro';
import type { RolesRepository } from '../../common/permisos/roles.repository';
import type { ContextoSesion } from '../auth/sesiones.service';

/**
 * Comparativo entre 2 y 4 eventos cerrados de la misma organización (HU-M111).
 * Verifica permiso `reporte.read` y ausencia de `sponsorAlcance` en cada evento antes de leer nada.
 */
export class CompararService {
  constructor(
    private readonly db: Db,
    private readonly roles: RolesRepository,
  ) {}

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
    const eventos = resueltos as NonNullable<(typeof resueltos)[number]>[];
    const organizacionId = eventos[0]!.organizacionId;
    if (eventos.some((e) => e.organizacionId !== organizacionId)) {
      throw new AppError('SIN_PERMISO');
    }

    const noCerrados = eventos.filter((e) => e.estado !== 'cerrado');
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
