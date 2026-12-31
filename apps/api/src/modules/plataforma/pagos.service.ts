import { and, eq, gte, lte, sql, type SQL } from 'drizzle-orm';
import { pagosSuscripcion, suscripcionExtras, suscripciones, type Db, type Tx } from '@pasitos/db';
import {
  AppError,
  formatMonto,
  fromCentavos,
  getDiaBolivia,
  getPagadoEn,
  getTextoExtra,
  METODOS_PAGO,
  MONEDAS_PLAN,
  NOMBRES_TIPO_PAGO,
  toCentavos,
  type AccionBitacora,
  type ExtraPlan,
} from '@pasitos/dominio';
import {
  buildCsv,
  type DatosPago,
  type esquemaFiltrosPagos,
  type esquemaListarPagos,
} from '@pasitos/dominio/esquemas';
import { uuidv7 } from 'uuidv7';
import type { z } from 'zod';
import { runIdempotente } from '../acceso/idempotencia';
import type { Reloj } from '../auth/sesiones.service';
import { BitacoraService, type ActorBitacora } from '../bitacora/bitacora.service';
import { getSaldoDe, listPagos } from '../planes/pagos.repository';
import { lockOrganizacion } from './organizacion-bloqueada';

type Actor = ActorBitacora & { tipo: 'usuario' };
type Pedido = Parameters<typeof runIdempotente>[2];
type Filtros = z.infer<typeof esquemaFiltrosPagos>;

const ACCION_POR_TIPO = {
  pago: 'pago.create',
  devolucion: 'pago.refund',
  saldado: 'pago.settle',
} as const satisfies Record<DatosPago['tipo'], AccionBitacora>;

function errorCampo(field: string, message: string): AppError {
  return new AppError('VALIDACION', { errors: [{ field, code: 'NO_VALIDO', message }] });
}

/**
 * Los pagos que se registran a mano (HU-M509). Solo se agregan filas, y **pagar no activa ni apaga
 * nada**: la suscripción vale por sus fechas.
 */
export class PagosService {
  private readonly bitacora = new BitacoraService();

  constructor(
    private readonly sistema: Db,
    private readonly reloj: Reloj,
  ) {}

  async list(filtros: z.infer<typeof esquemaListarPagos>) {
    const condicion = buildCondicion(filtros);
    const [filas, totales] = await Promise.all([
      listPagos(this.sistema, condicion, filtros),
      this.getTotales(condicion),
    ]);
    return {
      items: filas.slice(0, filtros.limit),
      totales,
      pagination: {
        nextCursor: filas.length > filtros.limit ? String(filtros.cursor + filtros.limit) : null,
      },
    };
  }

  /** Lo pagado y lo devuelto en cada moneda, sin lo anulado. Nunca se suman entre sí. */
  private async getTotales(condicion: SQL | undefined) {
    const filas = await this.sistema
      .select({
        moneda: pagosSuscripcion.moneda,
        pagado: sql<string>`coalesce(sum(${pagosSuscripcion.monto}) filter (where ${pagosSuscripcion.tipo} = 'pago'), 0)::numeric(14,2)::text`,
        devuelto: sql<string>`coalesce(sum(${pagosSuscripcion.monto}) filter (where ${pagosSuscripcion.tipo} = 'devolucion'), 0)::numeric(14,2)::text`,
      })
      .from(pagosSuscripcion)
      .where(
        and(
          condicion,
          sql`${pagosSuscripcion.tipo} in ('pago', 'devolucion')`,
          sql`not exists (select 1 from pagos_suscripcion a where a.anula_a = ${pagosSuscripcion.id})`,
        ),
      )
      .groupBy(pagosSuscripcion.moneda);
    return MONEDAS_PLAN.flatMap((moneda) => {
      const fila = filas.find((f) => f.moneda === moneda);
      if (!fila) return [];
      const neto = fromCentavos(toCentavos(fila.pagado) - toCentavos(fila.devuelto));
      return [{ ...fila, moneda, neto }];
    });
  }

  /** Sin las notas ni los motivos. La descarga queda en la bitácora. */
  async export(actor: Actor, filtros: Filtros): Promise<string> {
    return this.sistema.transaction(async (tx) => {
      const filas = await listPagos(tx, buildCondicion(filtros));
      await this.bitacora.record(tx, {
        actor,
        accion: 'pago.export',
        organizacionId: null,
        eventoId: null,
        despues: { ...filtros, filas: filas.length },
      });
      return buildCsv(
        [
          'Fecha',
          'Organización',
          'Concepto',
          'Tipo',
          'Monto',
          'Moneda',
          'Método',
          'Referencia',
          'Estado',
          'Registrado por',
        ],
        filas.map((p) => [
          p.pagadoEl.split('-').reverse().join('/'),
          p.organizacion.nombre,
          p.concepto,
          NOMBRES_TIPO_PAGO[p.tipo],
          p.monto,
          p.moneda,
          p.metodo && METODOS_PAGO[p.metodo],
          p.referencia,
          p.anulado ? 'Anulado' : 'Vigente',
          p.registradoPor,
        ]),
      );
    });
  }

  async create(
    actor: Actor,
    suscripcionId: string,
    datos: DatosPago,
    pedido: Pedido,
  ): Promise<{ id: string }> {
    return this.sistema.transaction((tx) =>
      runIdempotente(tx, `usuario:${actor.id}`, pedido, async () => {
        const [suscripcion] = await tx
          .select()
          .from(suscripciones)
          .where(eq(suscripciones.id, suscripcionId));
        if (!suscripcion) throw new AppError('NO_ENCONTRADO');
        const organizacion = await lockOrganizacion(tx, suscripcion.organizacionId);
        const extra = datos.extraId ? await this.getExtra(tx, datos.extraId, suscripcionId) : null;
        const hoy = getDiaBolivia(this.reloj.now());
        const acordado = extra ?? suscripcion;
        const previos = await listPagos(
          tx,
          extra
            ? eq(pagosSuscripcion.extraId, extra.id)
            : and(
                eq(pagosSuscripcion.suscripcionId, suscripcionId),
                sql`${pagosSuscripcion.extraId} is null`,
              ),
        );
        const saldo = getSaldoDe(acordado, previos);
        const base = {
          id: uuidv7(),
          organizacionId: organizacion.id,
          suscripcionId,
          extraId: datos.extraId,
          tipo: datos.tipo,
          nota: datos.nota,
          registradoPor: actor.id,
          createdAt: this.reloj.now(),
        };
        let fila: typeof pagosSuscripcion.$inferInsert;
        if (datos.tipo === 'saldado') {
          if (acordado.precioAcordado === null || acordado.moneda === null) {
            throw errorCampo('tipo', 'No tiene un precio acordado: no hay nada que cerrar.');
          }
          if (saldo.pendiente === '0.00') {
            throw errorCampo('tipo', 'No falta pagar nada.');
          }
          fila = { ...base, moneda: acordado.moneda, pagadoEl: hoy, motivo: datos.motivo };
        } else {
          if (datos.pagadoEl > hoy) {
            throw errorCampo('pagadoEl', 'La fecha no puede ser futura.');
          }
          if (
            datos.tipo === 'devolucion' &&
            toCentavos(datos.monto) > getPagadoEn(saldo, datos.moneda)
          ) {
            throw new AppError('DEVOLUCION_MAYOR_AL_PAGO');
          }
          if (datos.tipo === 'pago' && datos.referencia && !datos.aceptaRepetida) {
            await this.checkReferencia(tx, datos.metodo, datos.referencia);
          }
          fila = {
            ...base,
            monto: datos.monto,
            moneda: datos.moneda,
            metodo: datos.metodo,
            pagadoEl: datos.pagadoEl,
            referencia: datos.referencia || null,
            motivo: datos.tipo === 'devolucion' ? datos.motivo : null,
          };
        }
        await tx.insert(pagosSuscripcion).values(fila);
        await this.record(tx, actor, ACCION_POR_TIPO[datos.tipo], organizacion.nombre, fila, {
          concepto: extra ? getTextoExtra(extra as ExtraPlan) : 'Suscripción',
          ...(fila.monto ? { monto: formatMonto(fila.monto, fila.moneda) } : {}),
          ...(fila.motivo ? { motivo: fila.motivo } : {}),
        });
        return { id: base.id };
      }),
    );
  }

  /** Para un error de carga: agrega una fila que lo anula. Nada se edita ni se borra. */
  async annul(actor: Actor, id: string, motivo: string): Promise<void> {
    await this.sistema.transaction(async (tx) => {
      const [pago] = await tx.select().from(pagosSuscripcion).where(eq(pagosSuscripcion.id, id));
      if (!pago || pago.tipo === 'anulacion') throw new AppError('NO_ENCONTRADO');
      const organizacion = await lockOrganizacion(tx, pago.organizacionId);
      const suyos = await listPagos(
        tx,
        pago.extraId
          ? eq(pagosSuscripcion.extraId, pago.extraId)
          : and(
              eq(pagosSuscripcion.suscripcionId, pago.suscripcionId),
              sql`${pagosSuscripcion.extraId} is null`,
            ),
      );
      if (suyos.find((p) => p.id === id)?.anulado) throw new AppError('PAGO_YA_ANULADO');
      const quedaria = getSaldoDe(
        { precioAcordado: null, moneda: null },
        suyos.filter((p) => p.id !== id),
      );
      if (quedaria.pagado.some((p) => p.monto.startsWith('-'))) {
        throw new AppError('DEVOLUCION_MAYOR_AL_PAGO', {
          detail: 'Ese pago tiene una devolución. Anúlala primero.',
        });
      }
      const fila = {
        id: uuidv7(),
        organizacionId: pago.organizacionId,
        suscripcionId: pago.suscripcionId,
        extraId: pago.extraId,
        tipo: 'anulacion',
        anulaA: id,
        monto: pago.monto,
        moneda: pago.moneda,
        pagadoEl: getDiaBolivia(this.reloj.now()),
        motivo,
        registradoPor: actor.id,
        createdAt: this.reloj.now(),
      };
      await tx.insert(pagosSuscripcion).values(fila);
      await this.record(tx, actor, 'pago.annul', organizacion.nombre, pago, {
        tipo: pago.tipo,
        ...(pago.monto ? { monto: formatMonto(pago.monto, pago.moneda) } : {}),
        motivo,
      });
    });
  }

  private async getExtra(tx: Tx, id: string, suscripcionId: string) {
    const [extra] = await tx
      .select()
      .from(suscripcionExtras)
      .where(and(eq(suscripcionExtras.id, id), eq(suscripcionExtras.suscripcionId, suscripcionId)));
    if (!extra) throw new AppError('NO_ENCONTRADO');
    return extra;
  }

  /** Avisa antes de guardar: quien registra puede confirmarlo. */
  private async checkReferencia(tx: Tx, metodo: string, referencia: string): Promise<void> {
    const [otro] = await listPagos(
      tx,
      and(
        eq(pagosSuscripcion.tipo, 'pago'),
        eq(pagosSuscripcion.metodo, metodo),
        sql`lower(${pagosSuscripcion.referencia}) = lower(${referencia})`,
        sql`not exists (select 1 from pagos_suscripcion a where a.anula_a = ${pagosSuscripcion.id})`,
      ),
      { cursor: 0, limit: 1 },
    );
    if (!otro) return;
    throw new AppError('REFERENCIA_REPETIDA', {
      detail: `Ya hay un pago con esa referencia: ${otro.organizacion.nombre}, el ${otro.pagadoEl.split('-').reverse().join('/')}.`,
    });
  }

  private record(
    tx: Tx,
    actor: Actor,
    accion: AccionBitacora,
    organizacion: string,
    pago: { readonly id: string; readonly suscripcionId: string },
    despues: Record<string, unknown>,
  ) {
    return this.bitacora.record(tx, {
      actor,
      accion,
      organizacionId: null,
      eventoId: null,
      objeto: { tipo: 'pago', id: pago.id, nombre: organizacion },
      despues: { suscripcion: pago.suscripcionId, ...despues },
    });
  }
}

function buildCondicion(filtros: Filtros): SQL | undefined {
  return and(
    filtros.desde ? gte(pagosSuscripcion.pagadoEl, filtros.desde) : undefined,
    filtros.hasta ? lte(pagosSuscripcion.pagadoEl, filtros.hasta) : undefined,
    filtros.organizacionId
      ? eq(pagosSuscripcion.organizacionId, filtros.organizacionId)
      : undefined,
    filtros.moneda ? eq(pagosSuscripcion.moneda, filtros.moneda) : undefined,
    filtros.metodo ? eq(pagosSuscripcion.metodo, filtros.metodo) : undefined,
  );
}
