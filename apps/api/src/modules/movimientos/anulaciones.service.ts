import { eq, sql } from 'drizzle-orm';
import { eventos, movimientos, outbox, retos, type Tx } from '@pasitos/db';
import { AppError } from '@pasitos/dominio';
import { notifyRutaCambiada, type LibroService, type MovimientoCreado } from '@pasitos/libro';
import { uuidv7 } from 'uuidv7';
import { BitacoraService, type ActorBitacora } from '../bitacora/bitacora.service';

/** Con el evento en estos estados, el tope del reto ya está en el contrato. */
const ESTADOS_PUBLICADOS = new Set(['publicado', 'en_curso', 'pausado']);

export interface AnulacionCreada extends MovimientoCreado {
  /** Los puntos que se descontaron (positivo). Menos que el original si el saldo no alcanzó. */
  readonly descontados: number;
  /** Lo que no se pudo descontar porque la persona ya los gastó (HU-M203 §4). */
  readonly faltaron: number;
}

/**
 * **La única forma de anular un movimiento** (HU-317 §1): crea la `anulacion` que lo compensa.
 * La usan anular un canje (HU-317), deshacer el check-in (HU-301), la verificación del carnet
 * (HU-321), las fotos (HU-323) y anular un reto desde una alerta (HU-M203). Un movimiento se anula
 * una sola vez (índice único): la segunda responde `YA_ANULADO`.
 *
 * Anular un movimiento `reto` **libera su cupo** (T-M201): el tope del reto sube 1, en la base y
 * en el contrato. `entregados` nunca baja, porque el contrato tampoco resta las anulaciones.
 */
export class AnulacionesService {
  private readonly bitacora = new BitacoraService();

  constructor(private readonly libro: LibroService) {}

  /** Los saldos de varias personas, siempre por id ascendente (HU-M418: anular una conexión). */
  async lockSaldos(tx: Tx, asistenteIds: readonly string[]): Promise<void> {
    for (const id of [...new Set(asistenteIds)].sort()) await this.libro.lockSaldo(tx, id);
  }

  async cancelMovimiento(
    tx: Tx,
    datos: {
      movimientoId: string;
      autorId: string;
      /** Quién, para la bitácora del tope liberado (T-M201). */
      actor: ActorBitacora;
      motivo: string;
      /**
       * HU-M203 §4: si el saldo no alcanza, descontar hasta dejarlo en 0 (y no fallar con
       * `SALDO_INSUFICIENTE`). Solo para anular retos por trampa; los demás caminos exigen el monto
       * completo.
       */
      hastaSaldo?: boolean;
      /** Para la bitácora del tope: de dónde vino la anulación (HU-M203). */
      alertaId?: string | undefined;
    },
  ): Promise<AnulacionCreada> {
    const [original] = await tx
      .select({
        id: movimientos.id,
        organizacionId: movimientos.organizacionId,
        eventoId: movimientos.eventoId,
        asistenteId: movimientos.asistenteId,
        tipo: movimientos.tipo,
        puntos: movimientos.puntos,
        retoId: movimientos.retoId,
      })
      .from(movimientos)
      .where(eq(movimientos.id, datos.movimientoId));
    if (!original) throw new AppError('NO_ENCONTRADO');
    if (original.tipo === 'anulacion') {
      throw new AppError('VALIDACION', { detail: 'Una anulación no se anula.' });
    }
    const [yaAnulado] = await tx
      .select({ id: movimientos.id })
      .from(movimientos)
      .where(eq(movimientos.anulaMovimientoId, original.id));
    if (yaAnulado) throw new AppError('YA_ANULADO');

    // Lo que se descuenta: todo, salvo que se pida dejar el saldo en 0 y no alcance. Solo una
    // ganancia (puntos > 0) puede quedar corta; anular un canje devuelve puntos.
    let descontar = original.puntos;
    let motivo = datos.motivo;
    if (datos.hastaSaldo && original.puntos > 0) {
      const saldo = await this.libro.lockSaldo(tx, original.asistenteId);
      descontar = Math.min(original.puntos, Math.max(saldo, 0));
      if (descontar < original.puntos) {
        motivo = `${datos.motivo} · Parcial: se descontaron ${String(descontar)} de ${String(original.puntos)} pts (saldo insuficiente).`;
      }
    }
    const creada = await this.libro.addMovimiento(tx, {
      eventoId: original.eventoId,
      asistenteId: original.asistenteId,
      tipo: 'anulacion',
      origen: 'equipo',
      puntos: -descontar,
      anulaMovimientoId: original.id,
      autorId: datos.autorId,
      motivo,
    });
    if (original.tipo === 'reto' && original.retoId) {
      await this.releaseCupo(
        tx,
        { ...original, retoId: original.retoId },
        datos.actor,
        datos.alertaId,
      );
    }
    const descontados = Math.abs(descontar);
    return {
      ...creada,
      descontados,
      faltaron: original.puntos > 0 ? original.puntos - descontar : 0,
    };
  }

  /**
   * T-M201: el tope del reto sube 1 para que otra persona pueda ganar ese cupo. Si el evento está
   * publicado, el reto vuelve a esperar al contrato (`registrado_en_stellar_at` nulo) y el aviso
   * `reto.cambiado` pone en marcha `sync-retos`, que llama a `raise_tope` con el tope final (varias
   * anulaciones seguidas, una sola llamada). El mismo aviso refresca la app.
   */
  private async releaseCupo(
    tx: Tx,
    original: { id: string; organizacionId: string; eventoId: string; retoId: string },
    actor: ActorBitacora,
    alertaId: string | undefined,
  ): Promise<void> {
    const { retoId, eventoId } = original;
    const [evento] = await tx
      .select({ estado: eventos.estado })
      .from(eventos)
      .where(eq(eventos.id, eventoId));
    const publicado = ESTADOS_PUBLICADOS.has(evento?.estado ?? '');
    // El saldo ya quedó bloqueado por `addMovimiento`: se toma el reto después, el mismo orden
    // de bloqueo del libro (Modelo §12).
    const [reto] = await tx
      .update(retos)
      .set({
        topeTotal: sql`${retos.topeTotal} + 1`,
        updatedAt: sql`now()`,
        ...(publicado ? { registradoEnStellarAt: null } : {}),
      })
      .where(eq(retos.id, retoId))
      .returning({ nombre: retos.nombre, topeTotal: retos.topeTotal, tipo: retos.tipo });
    if (!reto) return;
    // T-M403 §5: el cupo de una ruta agotada es para quien ya la había completado.
    if (reto.tipo === 'ruta') await notifyRutaCambiada(tx, eventoId, { rutaId: retoId });
    if (publicado) {
      await tx.insert(outbox).values({
        id: uuidv7(),
        tipo: 'reto.cambiado',
        eventoId,
        payload: { eventoId, retoId },
      });
    }
    await this.bitacora.record(tx, {
      actor,
      accion: 'reto.update',
      organizacionId: original.organizacionId,
      eventoId,
      objeto: { tipo: 'reto', id: retoId, nombre: reto.nombre },
      antes: { topeTotal: reto.topeTotal - 1 },
      despues: {
        topeTotal: reto.topeTotal,
        motivo: 'anulacion',
        movimientoId: original.id,
        ...(alertaId ? { alertaId } : {}),
      },
    });
  }
}
