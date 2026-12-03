import { eq } from 'drizzle-orm';
import { eventos, reportes, withOrganizacion, type Db, type Tx } from '@pasitos/db';
import {
  AppError,
  buildCsvOperacion,
  VERSION_REPORTE,
  type DatosOperacion,
  type DatosReporte,
} from '@pasitos/dominio';
import { buildDatosOperacion, buildDatosReporte } from '@pasitos/libro';
import type { ContextoEvento } from '../../common/permisos/marcas';
import { toActor } from '../bitacora/actores';
import { BitacoraService } from '../bitacora/bitacora.service';

/**
 * Reporte interno de operación (HU-M110): solo D y C (`reporte.operacion.read`).
 * Se calcula al pedirlo porque lo consulta un número pequeño de personas del equipo.
 */
export class OperacionService {
  private readonly bitacora = new BitacoraService();

  constructor(private readonly db: Db) {}

  get(contexto: ContextoEvento): Promise<DatosOperacion> {
    return withOrganizacion(this.db, contexto.organizacionId, async (tx) => {
      const { evento, datosEvento } = await this.loadEventoYDatos(tx, contexto.eventoId);
      return buildDatosOperacion(tx, evento.id, datosEvento);
    });
  }

  getCsv(
    contexto: ContextoEvento,
  ): Promise<{ readonly contenido: string; readonly archivo: string }> {
    return withOrganizacion(this.db, contexto.organizacionId, async (tx) => {
      const { evento, datosEvento } = await this.loadEventoYDatos(tx, contexto.eventoId);
      const datos = await buildDatosOperacion(tx, evento.id, datosEvento);
      await this.bitacora.record(tx, {
        actor: toActor(contexto),
        accion: 'reporte.descargar',
        organizacionId: contexto.organizacionId,
        eventoId: evento.id,
        objeto: { tipo: 'reporte', id: evento.id, nombre: evento.nombre },
        despues: { formato: 'csv_operacion' },
      });
      return {
        contenido: buildCsvOperacion(datos),
        archivo: `operacion-${evento.slug}.csv`,
      };
    });
  }

  private async loadEventoYDatos(tx: Tx, eventoId: string) {
    const [evento] = await tx
      .select({
        id: eventos.id,
        nombre: eventos.nombre,
        slug: eventos.slug,
        estado: eventos.estado,
      })
      .from(eventos)
      .where(eq(eventos.id, eventoId));
    if (!evento) throw new AppError('NO_ENCONTRADO');
    if (evento.estado !== 'cerrado') throw new AppError('REPORTE_NO_DISPONIBLE');

    const [guardado] = await tx
      .select({ datos: reportes.datos, version: reportes.version })
      .from(reportes)
      .where(eq(reportes.eventoId, evento.id));
    const datosEvento =
      guardado && guardado.version === VERSION_REPORTE
        ? (guardado.datos as DatosReporte)
        : await buildDatosReporte(tx, evento.id, null);
    if (!datosEvento) throw new AppError('NO_ENCONTRADO');
    return { evento, datosEvento };
  }
}
