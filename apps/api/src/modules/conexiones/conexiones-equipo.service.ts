import { and, desc, eq, or, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import {
  alertas,
  asistentes,
  conexiones,
  retos,
  solicitudesConexion,
  withOrganizacion,
  type Db,
  type Tx,
} from '@pasitos/db';
import { AppError } from '@pasitos/dominio';
import { getResumenConexiones, type ResumenConexiones } from '@pasitos/libro';
import type { ContextoEvento } from '../../common/permisos/marcas';
import { runIdempotente } from '../acceso/idempotencia';
import { RetosCumplidosService } from '../movimientos/retos-cumplidos.service';
import { getNombreCorto } from '../puerta/check-in.service';

type Pedido = Parameters<typeof runIdempotente>[2];

export interface ConexionDeAlerta {
  readonly id: string;
  readonly reto: string;
  readonly con: string | null;
  readonly at: string;
  readonly anulada: boolean;
}

/**
 * Lo que ve el equipo de las conexiones: **solo totales**. Quién se conectó con quién, solo D y C y
 * solo desde una alerta A17 (HU-M418 §5).
 */
export class ConexionesEquipoService {
  constructor(
    private readonly db: Db,
    private readonly retosCumplidos: RetosCumplidosService,
  ) {}

  getResumen(contexto: ContextoEvento, retoId: string): Promise<ResumenConexiones> {
    return withOrganizacion(this.db, contexto.organizacionId, async (tx) => {
      const [reto] = await tx
        .select({ tipo: retos.tipo })
        .from(retos)
        .where(and(eq(retos.id, retoId), eq(retos.eventoId, contexto.eventoId)));
      if (!reto) throw new AppError('NO_ENCONTRADO');
      if (reto.tipo !== 'conexion') {
        throw new AppError('VALIDACION', { detail: 'Este reto no es de conexiones.' });
      }
      return getResumenConexiones(tx, retoId);
    });
  }

  /** Las conexiones de la persona de una alerta A17, y cómo le fue con las solicitudes. */
  listDeAlerta(contexto: ContextoEvento, alertaId: string) {
    return withOrganizacion(this.db, contexto.organizacionId, async (tx) => {
      const persona = await this.getPersonaDeAlerta(tx, contexto, alertaId);
      const a = alias(asistentes, 'a');
      const b = alias(asistentes, 'b');
      const filas = await tx
        .select({
          id: conexiones.id,
          reto: retos.nombre,
          at: conexiones.createdAt,
          aId: conexiones.asistenteAId,
          aNombre: a.nombre,
          bNombre: b.nombre,
          anuladaAt: conexiones.anuladaAt,
        })
        .from(conexiones)
        .innerJoin(retos, eq(retos.id, conexiones.retoId))
        .innerJoin(a, eq(a.id, conexiones.asistenteAId))
        // Las que se borraron a pedido no están: ya no dicen con quién fue.
        .innerJoin(b, eq(b.id, conexiones.asistenteBId))
        .where(or(eq(conexiones.asistenteAId, persona), eq(conexiones.asistenteBId, persona)))
        .orderBy(desc(conexiones.createdAt), desc(conexiones.id))
        .limit(200);
      const s = solicitudesConexion;
      const [solicitudes] = await tx
        .select({
          recibidas: sql<number>`count(*) filter (where ${s.solicitadoId} = ${persona})::int`,
          enviadas: sql<number>`count(*) filter (where ${s.solicitanteId} = ${persona})::int`,
          sinAceptar: sql<number>`count(*) filter (where ${s.solicitanteId} = ${persona} and ${s.estado} in ('rechazada', 'vencida'))::int`,
        })
        .from(s)
        .where(or(eq(s.solicitadoId, persona), eq(s.solicitanteId, persona)));
      return {
        items: filas.map((f): ConexionDeAlerta => ({
          id: f.id,
          reto: f.reto,
          con: getNombreCorto(f.aId === persona ? f.bNombre : f.aNombre),
          at: f.at.toISOString(),
          anulada: f.anuladaAt !== null,
        })),
        solicitudes: solicitudes ?? { recibidas: 0, enviadas: 0, sinAceptar: 0 },
        pagination: { nextCursor: null },
      };
    });
  }

  /** Anular una conexión: les quita los puntos a las dos y libera los cupos. */
  cancel(
    contexto: ContextoEvento,
    conexionId: string,
    datos: { motivo: string; alertaId: string },
    pedido: Pedido,
  ) {
    return withOrganizacion(this.db, contexto.organizacionId, (tx) =>
      runIdempotente(
        tx,
        `usuario:${contexto.usuarioId}`,
        pedido,
        async () => {
          const persona = await this.getPersonaDeAlerta(tx, contexto, datos.alertaId);
          const [suya] = await tx
            .select({ id: conexiones.id })
            .from(conexiones)
            .where(
              and(
                eq(conexiones.id, conexionId),
                eq(conexiones.eventoId, contexto.eventoId),
                or(eq(conexiones.asistenteAId, persona), eq(conexiones.asistenteBId, persona)),
              ),
            );
          if (!suya) throw new AppError('NO_ENCONTRADO');
          return this.retosCumplidos.cancelConexion(tx, contexto, conexionId, datos);
        },
        200,
      ),
    );
  }

  private async getPersonaDeAlerta(
    tx: Tx,
    contexto: ContextoEvento,
    alertaId: string,
  ): Promise<string> {
    const [alerta] = await tx
      .select({ asistenteId: alertas.asistenteId, tipo: alertas.tipo })
      .from(alertas)
      .where(and(eq(alertas.id, alertaId), eq(alertas.eventoId, contexto.eventoId)));
    if (!alerta) throw new AppError('NO_ENCONTRADO');
    if (alerta.tipo !== 'A17' || !alerta.asistenteId) {
      const message = 'Las conexiones se ven solo desde una alerta A17.';
      throw new AppError('VALIDACION', {
        detail: message,
        errors: [{ field: 'alertaId', code: 'NO_VALIDO', message }],
      });
    }
    return alerta.asistenteId;
  }
}
