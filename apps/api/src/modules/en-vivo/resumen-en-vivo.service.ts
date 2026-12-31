import { and, count, eq, gte, inArray, isNull, ne, type SQL } from 'drizzle-orm';
import {
  alertas,
  asistentes,
  enviosFoto,
  pantallas,
  premios,
  retoResponsables,
  retos,
  withOrganizacion,
  type Db,
  type Tx,
} from '@pasitos/db';
import { canDo, type ResumenEnVivo } from '@pasitos/dominio';
import { isPocosDisponibles } from '@pasitos/dominio/esquemas';
import { getParticipacionEnVivo } from '@pasitos/libro';
import type { ContextoEvento } from '../../common/permisos/marcas';

/**
 * El Resumen con el evento en marcha (HU-M306): qué necesita atención y cómo va. Solo totales; lo
 * que el rol no puede ver va en `null`.
 */
export class ResumenEnVivoService {
  constructor(private readonly db: Db) {}

  get(contexto: ContextoEvento): Promise<ResumenEnVivo> {
    const { rol, eventoId } = contexto;
    // HU-M516: Pasitos ve lo mismo que quien edita, sin poder editar.
    const veContenido = canDo(rol, 'contenido.update') || rol === 'pasitos';
    return withOrganizacion(this.db, contexto.organizacionId, async (tx) => ({
      atencion: {
        alertas: canDo(rol, 'bitacora.read') ? await this.countAlertas(tx, eventoId) : null,
        fotos: await this.countFotos(tx, contexto),
        pantallasSinConectar: canDo(rol, 'terminales.read')
          ? await this.countPantallas(tx, eventoId)
          : null,
        retosAgotados: veContenido ? await this.countRetosAgotados(tx, eventoId) : null,
        premiosConPocas: veContenido ? await this.countPremiosConPocas(tx, eventoId) : null,
      },
      asistencia:
        canDo(rol, 'invitados.read') || canDo(rol, 'reporte.read')
          ? await this.getAsistencia(tx, eventoId)
          : null,
      participacion: canDo(rol, 'reporte.read') ? await getParticipacionEnVivo(tx, eventoId) : null,
    }));
  }

  /** Las que la pantalla *Alertas* muestra como pendientes. */
  private countAlertas(tx: Tx, eventoId: string): Promise<number> {
    return tx.$count(
      alertas,
      and(
        eq(alertas.eventoId, eventoId),
        inArray(alertas.estado, ['abierta', 'atendiendo', 'derivada']),
      ),
    );
  }

  /** Todas (D y C) o las de los retos de los que es responsable. */
  private async countFotos(tx: Tx, contexto: ContextoEvento): Promise<number | null> {
    const condiciones: SQL[] = [
      eq(enviosFoto.eventoId, contexto.eventoId),
      eq(enviosFoto.estado, 'en_revision'),
    ];
    if (!canDo(contexto.rol, 'fotos.review')) {
      if (!contexto.miembroId) return null;
      const mios = await tx
        .select({ id: retos.id })
        .from(retoResponsables)
        .innerJoin(retos, eq(retos.id, retoResponsables.retoId))
        .where(
          and(
            eq(retoResponsables.miembroId, contexto.miembroId),
            eq(retos.eventoId, contexto.eventoId),
            eq(retos.tipo, 'foto'),
          ),
        );
      if (mios.length === 0) return null;
      condiciones.push(
        inArray(
          enviosFoto.retoId,
          mios.map((reto) => reto.id),
        ),
      );
    }
    return tx.$count(enviosFoto, and(...condiciones));
  }

  private countPantallas(tx: Tx, eventoId: string): Promise<number> {
    return tx.$count(
      pantallas,
      and(
        eq(pantallas.eventoId, eventoId),
        isNull(pantallas.reemplazadaPor),
        isNull(pantallas.sessionTokenHash),
      ),
    );
  }

  private countRetosAgotados(tx: Tx, eventoId: string): Promise<number> {
    return tx.$count(
      retos,
      and(
        eq(retos.eventoId, eventoId),
        eq(retos.estado, 'activo'),
        ne(retos.tipo, 'verificacion_ci'),
        gte(retos.entregados, retos.topeTotal),
      ),
    );
  }

  private async countPremiosConPocas(tx: Tx, eventoId: string): Promise<number> {
    const filas = await tx
      .select({
        total: premios.stockTotal,
        reservado: premios.stockReservado,
        entregado: premios.stockEntregado,
      })
      .from(premios)
      .where(and(eq(premios.eventoId, eventoId), eq(premios.estado, 'activo')));
    return filas.filter((p) => isPocosDisponibles(p.total - p.reservado - p.entregado, p.total))
      .length;
  }

  /** La misma cuenta que *Puerta* (HU-301): las personas anuladas o sacadas no suman. */
  private async getAsistencia(tx: Tx, eventoId: string) {
    const porEstado = await tx
      .select({ estado: asistentes.estado, total: count() })
      .from(asistentes)
      .where(and(eq(asistentes.eventoId, eventoId), ne(asistentes.estado, 'cancelado')))
      .groupBy(asistentes.estado);
    return {
      presentes: porEstado.find((fila) => fila.estado === 'presente')?.total ?? 0,
      total: porEstado.reduce((suma, fila) => suma + fila.total, 0),
    };
  }
}
