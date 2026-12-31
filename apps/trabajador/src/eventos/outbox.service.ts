import { Logger } from '@nestjs/common';
import {
  and,
  asc,
  eq,
  gt,
  inArray,
  isNotNull,
  isNull,
  lte,
  notInArray,
  or,
  sql,
} from 'drizzle-orm';
import {
  bitacora,
  eventos,
  idempotencia,
  lockSuscripcion,
  organizaciones,
  outbox,
  suscripciones,
  type Db,
  type Tx,
} from '@pasitos/db';
import {
  CorreosService,
  listAdministradores,
  listDuenos,
  type OpcionesCupo,
} from '@pasitos/correos';
import { getMotivoSinIniciar, getSituacion, type SituacionSuscripcion } from '@pasitos/dominio';
import { AVISOS_RUTA } from '@pasitos/libro';
import { uuidv7 } from 'uuidv7';
import type { NombreTrabajoStellar, TrabajoStellar } from '../colas/colas';
import type { AlertasOperacionPort } from '../comun/alertas-operacion';
import type { Reloj } from '../comun/reloj';

/** Qué trabajo de Stellar sale de cada aviso de `outbox` (HU-205 §4). */
export const TRABAJO_POR_OUTBOX: Readonly<Record<string, NombreTrabajoStellar>> = {
  'evento.publicado': 'deploy-contrato',
  'reto.cambiado': 'sync-retos',
  'pantalla.conectada': 'register-pantallas',
  // HU-401: al cerrar, el último lote y el cierre del contrato.
  'evento.cerrado': 'close-contrato',
};

export type EncolarTrabajo = (trabajo: TrabajoStellar) => Promise<unknown>;

/**
 * Del panel a Stellar (HU-205 §4): el API escribe en `outbox` en la misma transacción que la
 * acción; aquí se encola el trabajo de Stellar y se marca `procesado_at`. Si encolar falla, la
 * fila queda sin marcar y se reintenta en la vuelta siguiente. Los tipos que no conoce (avisos en
 * vivo, fase 3) los deja para el procesador de SSE.
 */
export class OutboxService {
  private readonly logger = new Logger(OutboxService.name);

  constructor(
    private readonly db: Db,
    private readonly encolar: EncolarTrabajo,
  ) {}

  /**
   * Los avisos que son solo de los canales en vivo (no los procesa este trabajador) se borran a las
   * 24 h (T-301 §4). Los de Stellar quedan, con su `procesado_at`. Los de las rutas (T-M403) son
   * uno por reto cumplido: se borran a las 24 h, pero solo si ya se procesaron.
   */
  async purgeAvisos(): Promise<number> {
    const borrados = await this.db
      .delete(outbox)
      .where(
        and(
          or(
            and(
              isNull(outbox.procesadoAt),
              notInArray(outbox.tipo, [...Object.keys(TRABAJO_POR_OUTBOX), ...AVISOS_RUTA]),
            ),
            and(isNotNull(outbox.procesadoAt), inArray(outbox.tipo, [...AVISOS_RUTA])),
          ),
          sql`${outbox.createdAt} < now() - interval '24 hours'`,
        ),
      )
      .returning({ id: outbox.id });
    return borrados.length;
  }

  /** Las respuestas guardadas por `Idempotency-Key` se borran a las 24 h (HU-306 §1). */
  async purgeIdempotencia(): Promise<number> {
    const borradas = await this.db
      .delete(idempotencia)
      .where(sql`${idempotencia.createdAt} < now() - interval '24 hours'`)
      .returning({ clave: idempotencia.clave });
    return borradas.length;
  }

  async processOutbox(limite = 20): Promise<{ procesadas: number; fallidas: number }> {
    const resultado = { procesadas: 0, fallidas: 0 };
    for (let i = 0; i < limite; i++) {
      const hecho = await this.db.transaction(async (tx) => {
        const [fila] = await tx
          .select()
          .from(outbox)
          .where(
            and(isNull(outbox.procesadoAt), inArray(outbox.tipo, Object.keys(TRABAJO_POR_OUTBOX))),
          )
          .orderBy(asc(outbox.createdAt))
          .limit(1)
          .for('update', { skipLocked: true });
        if (!fila) {
          return null;
        }
        const trabajo = TRABAJO_POR_OUTBOX[fila.tipo];
        if (!trabajo || !fila.eventoId) {
          await tx
            .update(outbox)
            .set({ procesadoAt: sql`now()` })
            .where(eq(outbox.id, fila.id));
          return true;
        }
        try {
          await this.encolar({ trabajo, eventoId: fila.eventoId });
        } catch (error) {
          this.logger.warn(
            { outboxId: fila.id, err: error instanceof Error ? error.message : String(error) },
            'No se pudo encolar el trabajo de Stellar; se reintenta',
          );
          return false;
        }
        await tx
          .update(outbox)
          .set({ procesadoAt: sql`now()` })
          .where(eq(outbox.id, fila.id));
        return true;
      });
      if (hecho === null) {
        break;
      }
      if (hecho) {
        resultado.procesadas += 1;
      } else {
        resultado.fallidas += 1;
        // La que falló sigue primera en la fila: no insistir en esta vuelta.
        break;
      }
    }
    return resultado;
  }
}

/** Cuánto se espera el contrato a la hora de inicio antes de avisar (HU-205 §3). */
const ESPERA_CONTRATO_MS = 5 * 60 * 1000;

/**
 * Trabajo `open-eventos` (HU-205 §3), cada minuto: los publicados con `inicio_at <= ahora`, que
 * todavía no terminaron y con el contrato creado pasan a `en_curso`, con bitácora de *Pasitos
 * (automático)*. Sin contrato a los 5 minutos de la hora de inicio, alerta
 * `EVENTO_SIN_CONTRATO_A_TIEMPO`.
 *
 * Un evento real necesita además que su organización tenga hoy una suscripción activa (HU-M512). Si
 * no, se avisa una vez al dueño y a Pasitos, y se abre solo en la vuelta siguiente a que la tenga.
 */
export class AperturaEventosService {
  private readonly correos: CorreosService;

  constructor(
    private readonly db: Db,
    private readonly alertas: AlertasOperacionPort,
    private readonly reloj: Reloj,
    cupo: OpcionesCupo,
    private readonly publicUrl: string,
  ) {
    this.correos = new CorreosService(db, cupo, () => reloj.now());
  }

  async openEventos(): Promise<{
    abiertos: string[];
    sinContrato: string[];
    sinSuscripcion: string[];
  }> {
    const ahora = this.reloj.now();
    const listos = await this.db
      .select({ id: eventos.id })
      .from(eventos)
      .where(
        and(
          eq(eventos.estado, 'publicado'),
          lte(eventos.inicioAt, ahora),
          gt(eventos.finAt, ahora),
        ),
      );
    const resultado = {
      abiertos: [] as string[],
      sinContrato: [] as string[],
      sinSuscripcion: [] as string[],
    };
    for (const { id } of listos) {
      const { que, inicioAt } = await this.db.transaction((tx) => this.open(tx, id, ahora));
      if (que) resultado[que].push(id);
      if (que === 'sinContrato') {
        await this.alertas.raise({
          codigo: 'EVENTO_SIN_CONTRATO_A_TIEMPO',
          gravedad: 'aviso',
          eventoId: id,
          detalle: { inicioAt: inicioAt?.toISOString() ?? null },
        });
      }
    }
    return resultado;
  }

  private async open(
    tx: Tx,
    id: string,
    ahora: Date,
  ): Promise<{
    que: 'abiertos' | 'sinContrato' | 'sinSuscripcion' | null;
    inicioAt?: Date;
  }> {
    const [evento] = await tx
      .select()
      .from(eventos)
      .where(and(eq(eventos.id, id), eq(eventos.estado, 'publicado')))
      .for('update');
    // Mientras tanto lo abrieron, lo cerraron o cambió de hora.
    if (!evento || evento.inicioAt > ahora || evento.finAt <= ahora) return { que: null };
    if (evento.tipo === 'real') {
      await lockSuscripcion(tx, evento.organizacionId);
      const suyas = await tx
        .select()
        .from(suscripciones)
        .where(eq(suscripciones.organizacionId, evento.organizacionId));
      const { situacion } = getSituacion(suyas, ahora);
      if (situacion !== 'activa') {
        await this.notifySinIniciar(tx, evento, situacion, ahora);
        return { que: 'sinSuscripcion' };
      }
    }
    if (!evento.contratoId) {
      return ahora.getTime() - evento.inicioAt.getTime() >= ESPERA_CONTRATO_MS
        ? { que: 'sinContrato', inicioAt: evento.inicioAt }
        : { que: null };
    }
    await tx
      .update(eventos)
      .set({ estado: 'en_curso', iniciadoAt: ahora, updatedAt: ahora })
      .where(eq(eventos.id, evento.id));
    await tx.insert(bitacora).values({
      id: uuidv7(),
      organizacionId: evento.organizacionId,
      eventoId: evento.id,
      actorTipo: 'sistema',
      actorNombre: 'Pasitos (automático)',
      accion: 'evento.open',
      objetoTipo: 'evento',
      objetoId: evento.id,
      objetoNombre: evento.nombre,
      antes: { estado: 'publicado' },
      despues: { estado: 'en_curso' },
    });
    // El aviso en vivo (T-301): la app y el panel pasan a "en curso" sin recargar.
    await tx.insert(outbox).values({
      id: uuidv7(),
      tipo: 'evento.abierto',
      eventoId: evento.id,
      payload: { eventoId: evento.id },
    });
    return { que: 'abiertos' };
  }

  /** Una vez por evento y por fecha de inicio: hay gente esperando. A los asistentes, nada. */
  private async notifySinIniciar(
    tx: Tx,
    evento: typeof eventos.$inferSelect,
    situacion: SituacionSuscripcion,
    ahora: Date,
  ): Promise<void> {
    if (evento.avisoSinIniciarAt) return;
    await tx.update(eventos).set({ avisoSinIniciarAt: ahora }).where(eq(eventos.id, evento.id));
    const [organizacion] = await tx
      .select({ nombre: organizaciones.nombre })
      .from(organizaciones)
      .where(eq(organizaciones.id, evento.organizacionId));
    const comunes = { evento: evento.nombre, organizacion: organizacion?.nombre ?? '' };
    for (const { nombre, email } of await listDuenos(tx, evento.organizacionId)) {
      await this.correos.enqueue(tx, {
        tipo: 'evento_sin_iniciar',
        destinatario: email,
        refId: evento.id,
        datos: {
          ...comunes,
          nombre,
          motivo: getMotivoSinIniciar(situacion, true),
          enlace: `${this.publicUrl}/admin/plan?organizacion=${evento.organizacionId}`,
        },
      });
    }
    for (const { email } of await listAdministradores(tx)) {
      await this.correos.enqueue(tx, {
        tipo: 'evento_sin_iniciar_pasitos',
        destinatario: email,
        refId: evento.id,
        datos: {
          ...comunes,
          motivo: getMotivoSinIniciar(situacion, false),
          enlace: `${this.publicUrl}/plataforma/organizaciones/${evento.organizacionId}`,
        },
      });
    }
  }
}
