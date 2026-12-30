import { and, count, eq, gt, isNull, lte, ne } from 'drizzle-orm';
import {
  eventoCondiciones,
  eventos,
  planVersiones,
  suscripcionExtras,
  suscripciones,
  type Tx,
} from '@pasitos/db';
import {
  applyAjustes,
  applyExtras,
  completeCondiciones,
  getPeriodo,
  type AjustesCondiciones,
  type Condiciones,
  type ExtraPlan,
  type PeriodoSuscripcion,
} from '@pasitos/dominio';

type Evento = Pick<
  typeof eventos.$inferSelect,
  'id' | 'organizacionId' | 'tipo' | 'inicioAt' | 'estado'
>;

interface Consumo {
  readonly suscripcionId: string;
  readonly periodo: PeriodoSuscripcion;
  readonly conExtra: boolean;
  readonly condiciones: Condiciones;
}

/**
 * Las condiciones de un evento y de qué período se descuenta (T-M501 §6). Recibe la transacción de
 * quien lo llama, con la organización puesta. **Todavía no frena nada:** T-M503 convierte estos
 * mismos pasos en límites.
 */
export class CondicionesService {
  /** Al publicar: copia las condiciones y descuenta el evento de su período. */
  async consumeEvento(tx: Tx, evento: Evento, ahora: Date): Promise<void> {
    if (evento.tipo !== 'real') return;
    // Publicado con el inicio ya pasado (por ejemplo, el mismo día en que se contrató): vale ahora.
    const consumo =
      (await this.findConsumo(tx, evento, evento.inicioAt)) ??
      (evento.inicioAt < ahora ? await this.findConsumo(tx, evento, ahora) : null);
    if (!consumo) return;
    await tx.insert(eventoCondiciones).values({
      eventoId: evento.id,
      organizacionId: evento.organizacionId,
      suscripcionId: consumo.suscripcionId,
      periodoInicio: consumo.periodo.desde,
      conExtra: consumo.conExtra,
      condiciones: consumo.condiciones,
    });
  }

  /**
   * Al mover el inicio de un evento publicado, el cupo va con él. Sus condiciones no cambian, y con
   * el evento ya iniciado no se mueve.
   */
  async moveConsumo(tx: Tx, evento: Evento, inicioAt: Date): Promise<void> {
    if (evento.tipo !== 'real' || evento.estado !== 'publicado') return;
    const consumo = await this.findConsumo(tx, evento, inicioAt);
    if (!consumo) return;
    await tx
      .update(eventoCondiciones)
      .set({
        suscripcionId: consumo.suscripcionId,
        periodoInicio: consumo.periodo.desde,
        conExtra: consumo.conExtra,
      })
      .where(eq(eventoCondiciones.eventoId, evento.id));
  }

  /** La suscripción que cubre esa fecha: la actual o una renovación ya cargada. */
  private async findConsumo(tx: Tx, evento: Evento, fecha: Date): Promise<Consumo | null> {
    const [fila] = await tx
      .select({ suscripcion: suscripciones, condiciones: planVersiones.condiciones })
      .from(suscripciones)
      .innerJoin(planVersiones, eq(planVersiones.id, suscripciones.planVersionId))
      .where(
        and(
          eq(suscripciones.organizacionId, evento.organizacionId),
          ne(suscripciones.estado, 'cancelada'),
          lte(suscripciones.inicioAt, fecha),
          gt(suscripciones.finAt, fecha),
        ),
      );
    if (!fila) return null;
    const { suscripcion } = fila;
    const extras = await tx
      .select({
        tipo: suscripcionExtras.tipo,
        condicion: suscripcionExtras.condicion,
        cantidad: suscripcionExtras.cantidad,
      })
      .from(suscripcionExtras)
      .where(
        and(
          eq(suscripcionExtras.suscripcionId, suscripcion.id),
          isNull(suscripcionExtras.eventoId),
          isNull(suscripcionExtras.anuladoAt),
        ),
      );
    const condiciones = applyExtras(
      applyAjustes(
        completeCondiciones(fila.condiciones as AjustesCondiciones),
        suscripcion.ajustes as AjustesCondiciones,
      ),
      extras as ExtraPlan[],
    );
    const periodo = getPeriodo(suscripcion, condiciones.eventos.ventana, fecha);
    if (!periodo) return null;
    // Sin contar este mismo evento: al moverlo dentro de su período no se cuenta dos veces.
    const usados = await tx
      .select({
        periodoInicio: eventoCondiciones.periodoInicio,
        conExtra: eventoCondiciones.conExtra,
        total: count(),
      })
      .from(eventoCondiciones)
      .where(
        and(
          eq(eventoCondiciones.suscripcionId, suscripcion.id),
          ne(eventoCondiciones.eventoId, evento.id),
        ),
      )
      .groupBy(eventoCondiciones.periodoInicio, eventoCondiciones.conExtra);
    const sumar = (filas: typeof usados) => filas.reduce((suma, u) => suma + u.total, 0);
    const delPeriodo = sumar(
      usados.filter((u) => !u.conExtra && u.periodoInicio.getTime() === periodo.desde.getTime()),
    );
    const extrasDeEventos = extras.reduce(
      (suma, e) => suma + (e.tipo === 'eventos' ? (e.cantidad ?? 0) : 0),
      0,
    );
    const { cantidad } = condiciones.eventos;
    return {
      suscripcionId: suscripcion.id,
      periodo,
      // El cupo del período se usa antes que los extras.
      conExtra:
        cantidad !== null &&
        delPeriodo >= cantidad &&
        extrasDeEventos > sumar(usados.filter((u) => u.conExtra)),
      condiciones,
    };
  }
}
