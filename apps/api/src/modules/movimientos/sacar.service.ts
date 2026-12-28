import { and, asc, desc, eq, inArray, isNull, or, sql, not } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import {
  alertas,
  asistentes,
  bitacora,
  canjes,
  movimientos,
  outbox,
  retos,
  saldos,
  usuarios,
  withOrganizacion,
  type Db,
  type Tx,
} from '@pasitos/db';
import { AppError, ESTADOS_ASISTENTE } from '@pasitos/dominio';
import { uuidv7 } from 'uuidv7';
import type { ContextoEvento } from '../../common/permisos/marcas';
import { runIdempotente } from '../acceso/idempotencia';
import type { Reloj } from '../auth/sesiones.service';
import { toActor } from '../bitacora/actores';
import { BitacoraService } from '../bitacora/bitacora.service';
import { releaseStock } from '../canjes/mesa.service';
import { revokeInvitacion } from '../invitados/invitaciones.service';
import { describeAlerta } from '../puerta/alertas-puerta';
import { getNombreCorto } from '../puerta/check-in.service';
import { RETO_RESERVADO } from '../cuestionarios/reserva';
import type { RetosCumplidosService } from './retos-cumplidos.service';

type Pedido = Parameters<typeof runIdempotente>[2];

export interface Sacada {
  readonly asistenteId: string;
  /** Los retos que se anularon en el mismo paso (*Anular también sus retos*). */
  readonly retosAnulados: number;
  readonly descontados: number;
  /** Lo que no se pudo descontar porque ya gastó los puntos (el saldo quedó en 0). */
  readonly faltaron: number;
  readonly cobrosCancelados: number;
  readonly saldo: number;
}

/** Una línea de *Lo que se hizo* (HU-M204 §6), del más nuevo al más viejo. */
export interface LoQueSeHizo {
  readonly at: string;
  readonly tipo: 'reto_anulado' | 'sacada' | 'readmitida' | 'alerta';
  readonly titulo: string;
  /** El motivo, los puntos o la frase de la alerta (esta, solo para D y C). */
  readonly detalle: string | null;
  readonly por: string | null;
}

/** Volver a admitir choca con el índice único del correo: alguien se registró con él (A12). */
function isCorreoRepetido(error: unknown): boolean {
  const causa = ((error as { cause?: unknown }).cause ?? error) as {
    code?: string;
    constraint?: string;
  };
  return causa.code === '23505' && causa.constraint === 'asistentes_email';
}

/** Cómo se cerró una alerta, en palabras del panel (HU-M202). */
function describeCierre(estado: string, resolucion: string | null): string {
  if (estado === 'descartada') return 'Falsa alarma';
  if (estado === 'resuelta') return resolucion === 'revisada' ? 'Era trampa' : 'Atendida';
  return 'Por revisar';
}

/**
 * Sacar a una persona del evento (HU-M204): `estado = 'cancelado'` y `sacado_*`. Todo lo que ya
 * revisa `cancelado` (puerta, enlace) sigue igual; la app rechaza escanear, enviar fotos y canjear
 * con `ASISTENTE_SACADO` (guard), y si vuelve a registrarse con sus datos llega una A12. **Nada se
 * borra**: los retos se anulan con `AnulacionesService` (hasta dejar el saldo en 0) y volver a
 * admitir no devuelve lo anulado.
 */
export class SacarService {
  private readonly bitacora = new BitacoraService();

  constructor(
    private readonly db: Db,
    private readonly retosCumplidos: RetosCumplidosService,
    private readonly reloj: Reloj,
  ) {}

  /** HU-M204 §2. Puede mover puntos: con `Idempotency-Key`. Solo D y C. */
  sacar(
    contexto: ContextoEvento,
    asistenteId: string,
    datos: { motivo: string; anularRetos: boolean; alertaId?: string | undefined },
    pedido: Pedido,
  ): Promise<Sacada> {
    return withOrganizacion(this.db, contexto.organizacionId, (tx) =>
      runIdempotente(
        tx,
        `usuario:${contexto.usuarioId}`,
        pedido,
        async (): Promise<Sacada> => {
          const persona = await this.lockPersona(tx, contexto, asistenteId);
          if (persona.sacadoAt) {
            throw new AppError('VALIDACION', { detail: 'Ya fue sacada del evento.' });
          }
          const ahora = this.reloj.now();
          // 1. Fuera del evento, con el motivo.
          await tx
            .update(asistentes)
            .set({
              estado: 'cancelado',
              sacadoAt: ahora,
              sacadoPor: contexto.usuarioId,
              sacadoMotivo: datos.motivo,
              updatedAt: ahora,
            })
            .where(eq(asistentes.id, asistenteId));
          await revokeInvitacion(tx, asistenteId, ahora);
          // 2. Sus cobros pendientes: el stock reservado vuelve, como cuando vence un cobro.
          const cobrosCancelados = await this.cancelCobros(tx, contexto, asistenteId, ahora);
          // 3. Sus retos, si se pidió: nunca deja el saldo negativo (HU-M203 §4).
          let retosAnulados = 0;
          let descontados = 0;
          let faltaron = 0;
          if (datos.anularRetos) {
            for (const movimientoId of await this.listRetosSinAnular(tx, contexto, asistenteId)) {
              const hecho = await this.retosCumplidos.cancelEnTx(tx, contexto, movimientoId, {
                motivo: datos.motivo,
                alertaId: datos.alertaId,
                // HU-M418 §5: la otra persona de una conexión conserva los suyos.
                soloEstaPersona: true,
              });
              retosAnulados += 1;
              descontados += hecho.descontados;
              faltaron += hecho.faltaron;
            }
          }
          // 4. Bitácora, con el estado anterior para volver a admitir.
          await this.bitacora.record(tx, {
            actor: toActor(contexto),
            accion: 'asistente.sacar',
            organizacionId: contexto.organizacionId,
            eventoId: contexto.eventoId,
            objeto: { tipo: 'asistente', id: asistenteId, nombre: persona.nombre },
            antes: { estado: persona.estado },
            despues: {
              motivo: datos.motivo,
              retosAnulados,
              descontados,
              faltaron,
              cobrosCancelados,
              ...(datos.alertaId ? { alertaId: datos.alertaId } : {}),
            },
          });
          // 5. En vivo: *Puerta* y *Alertas* se refrescan; la app muestra la franja.
          await this.notify(tx, contexto, 'asistente.sacado', asistenteId);
          return {
            asistenteId,
            retosAnulados,
            descontados,
            faltaron,
            cobrosCancelados,
            saldo: await this.getSaldo(tx, asistenteId),
          };
        },
        200,
      ),
    );
  }

  /**
   * HU-M204 §5: vuelve al estado que tenía al sacarla (de la bitácora) y limpia `sacado_*`. No
   * devuelve los retos anulados (no se anula una anulación): si corresponde, un ajuste.
   */
  readmitir(contexto: ContextoEvento, asistenteId: string, motivo: string) {
    return withOrganizacion(this.db, contexto.organizacionId, async (tx) => {
      const persona = await this.lockPersona(tx, contexto, asistenteId);
      if (!persona.sacadoAt) {
        throw new AppError('VALIDACION', { detail: 'Esta persona no fue sacada del evento.' });
      }
      const [ultima] = await tx
        .select({ antes: bitacora.antes })
        .from(bitacora)
        .where(
          and(
            eq(bitacora.eventoId, contexto.eventoId),
            eq(bitacora.accion, 'asistente.sacar'),
            eq(bitacora.objetoId, asistenteId),
          ),
        )
        .orderBy(desc(bitacora.createdAt))
        .limit(1);
      const anterior = (ultima?.antes as { estado?: unknown } | null)?.estado;
      const estado =
        typeof anterior === 'string' && (ESTADOS_ASISTENTE as readonly string[]).includes(anterior)
          ? anterior
          : 'registrado';
      const ahora = this.reloj.now();
      try {
        // En un savepoint: si el correo ya lo usa otra cuenta, la transacción sigue viva.
        await tx.transaction((sub) =>
          sub
            .update(asistentes)
            .set({
              estado,
              sacadoAt: null,
              sacadoPor: null,
              sacadoMotivo: null,
              updatedAt: ahora,
            })
            .where(eq(asistentes.id, asistenteId)),
        );
      } catch (error) {
        if (!isCorreoRepetido(error)) throw error;
        throw new AppError('ASISTENTE_YA_REGISTRADO', {
          detail:
            'Su correo ya lo usa otra cuenta del evento (se registró de nuevo). Revisa la alerta A12 y saca o corrige esa cuenta primero.',
        });
      }
      await this.bitacora.record(tx, {
        actor: toActor(contexto),
        accion: 'asistente.readmitir',
        organizacionId: contexto.organizacionId,
        eventoId: contexto.eventoId,
        objeto: { tipo: 'asistente', id: asistenteId, nombre: persona.nombre },
        antes: { estado: persona.estado, motivoSacada: persona.sacadoMotivo },
        despues: { estado, motivo },
      });
      await this.notify(tx, contexto, 'asistente.readmitido', asistenteId);
      return { asistenteId, estado };
    });
  }

  /**
   * *Lo que se hizo* (HU-M204 §6): retos anulados, sacada y vuelta a admitir, y las alertas sobre
   * ella (también las A12 de cuentas nuevas que coinciden con ella). Sin datos personales. El
   * registrador ve la línea de tiempo sin las frases de las alertas.
   */
  listLoQueSeHizo(contexto: ContextoEvento, asistenteId: string) {
    return withOrganizacion(this.db, contexto.organizacionId, async (tx) => {
      const [persona] = await tx
        .select({ id: asistentes.id })
        .from(asistentes)
        .where(and(eq(asistentes.id, asistenteId), eq(asistentes.eventoId, contexto.eventoId)));
      if (!persona) throw new AppError('NO_ENCONTRADO');
      const items: LoQueSeHizo[] = [];

      // Retos anulados, por cualquier camino (alerta, fotos, carnet): el libro lo dice.
      const original = alias(movimientos, 'original');
      const autor = alias(usuarios, 'autor');
      for (const f of await tx
        .select({
          at: movimientos.createdAt,
          puntos: movimientos.puntos,
          motivo: movimientos.motivo,
          reto: retos.nombre,
          por: autor.nombre,
        })
        .from(movimientos)
        .innerJoin(original, eq(original.id, movimientos.anulaMovimientoId))
        .innerJoin(retos, eq(retos.id, original.retoId))
        .leftJoin(autor, eq(autor.id, movimientos.autorId))
        .where(
          and(
            eq(movimientos.asistenteId, asistenteId),
            eq(movimientos.tipo, 'anulacion'),
            eq(original.tipo, 'reto'),
            not(RETO_RESERVADO),
          ),
        )) {
        items.push({
          at: f.at.toISOString(),
          tipo: 'reto_anulado',
          titulo: `Reto anulado: ${f.reto}`,
          detalle: [`-${String(Math.abs(f.puntos))} pts`, f.motivo].filter(Boolean).join(' · '),
          por: getNombreCorto(f.por),
        });
      }

      // Sacada y vuelta a admitir.
      for (const f of await tx
        .select({
          at: bitacora.createdAt,
          accion: bitacora.accion,
          por: bitacora.actorNombre,
          despues: bitacora.despues,
        })
        .from(bitacora)
        .where(
          and(
            eq(bitacora.eventoId, contexto.eventoId),
            eq(bitacora.objetoId, asistenteId),
            inArray(bitacora.accion, ['asistente.sacar', 'asistente.readmitir']),
          ),
        )) {
        const motivo = (f.despues as { motivo?: unknown } | null)?.motivo;
        items.push({
          at: f.at.toISOString(),
          tipo: f.accion === 'asistente.sacar' ? 'sacada' : 'readmitida',
          titulo: f.accion === 'asistente.sacar' ? 'Sacada del evento' : 'Volvió a ser admitida',
          detalle: typeof motivo === 'string' ? motivo : null,
          por: getNombreCorto(f.por),
        });
      }

      // Alertas sobre ella y las A12 de cuentas nuevas que coinciden con ella.
      const otra = alias(asistentes, 'otra');
      const atendio = alias(usuarios, 'atendio');
      const filas = await tx
        .select({
          tipo: alertas.tipo,
          at: alertas.createdAt,
          estado: alertas.estado,
          resolucion: alertas.resolucion,
          datos: alertas.datos,
          asistenteId: alertas.asistenteId,
          nombre: otra.nombre,
          por: atendio.nombre,
        })
        .from(alertas)
        .leftJoin(otra, eq(otra.id, alertas.asistenteId))
        .leftJoin(atendio, eq(atendio.id, alertas.atendidaPor))
        .where(
          and(
            eq(alertas.eventoId, contexto.eventoId),
            or(
              eq(alertas.asistenteId, asistenteId),
              and(
                eq(alertas.tipo, 'A12'),
                sql`${alertas.datos} ->> 'otroAsistenteId' = ${asistenteId}`,
              ),
            ),
          ),
        );
      const verFrases = contexto.rol !== 'registrador';
      const nombres = new Map<string, string>();
      if (verFrases) {
        const ids = new Set<string>();
        for (const f of filas) {
          const otro = (f.datos as { otroAsistenteId?: unknown } | null)?.otroAsistenteId;
          if (typeof otro === 'string') ids.add(otro);
        }
        if (ids.size > 0) {
          for (const p of await tx
            .select({ id: asistentes.id, nombre: asistentes.nombre })
            .from(asistentes)
            .where(inArray(asistentes.id, [...ids]))) {
            nombres.set(p.id, p.nombre);
          }
        }
      }
      for (const f of filas) {
        const deOtraCuenta = f.asistenteId !== asistenteId;
        const tipo = f.tipo === 'no_fui_yo' ? '«No fui yo»' : `Alerta ${f.tipo}`;
        items.push({
          at: f.at.toISOString(),
          tipo: 'alerta',
          titulo: `${tipo}${deOtraCuenta ? ' de una cuenta nueva' : ''} · ${describeCierre(f.estado, f.resolucion)}`,
          detalle: verFrases
            ? describeAlerta(f.tipo, {
                nombre: f.nombre,
                modelo: null,
                datos: (f.datos ?? {}) as Record<string, unknown>,
                nombres,
              })
            : null,
          por: getNombreCorto(f.por),
        });
      }
      items.sort((a, b) => b.at.localeCompare(a.at));
      return { items };
    });
  }

  private async lockPersona(tx: Tx, contexto: ContextoEvento, asistenteId: string) {
    const [persona] = await tx
      .select({
        nombre: asistentes.nombre,
        estado: asistentes.estado,
        sacadoAt: asistentes.sacadoAt,
        sacadoMotivo: asistentes.sacadoMotivo,
      })
      .from(asistentes)
      .where(and(eq(asistentes.id, asistenteId), eq(asistentes.eventoId, contexto.eventoId)))
      .for('update');
    if (!persona) throw new AppError('NO_ENCONTRADO');
    return persona;
  }

  /** Cancela sus cobros pendientes y libera el stock (el mismo orden que la mesa: canje, premios). */
  private async cancelCobros(
    tx: Tx,
    contexto: ContextoEvento,
    asistenteId: string,
    ahora: Date,
  ): Promise<number> {
    const pendientes = await tx
      .select({ id: canjes.id, mesaId: canjes.mesaId, comprobante: canjes.comprobante })
      .from(canjes)
      .where(
        and(
          eq(canjes.eventoId, contexto.eventoId),
          eq(canjes.asistenteId, asistenteId),
          eq(canjes.estado, 'pendiente'),
        ),
      )
      .orderBy(asc(canjes.id))
      .for('update');
    for (const canje of pendientes) {
      await releaseStock(tx, canje.id);
      await tx
        .update(canjes)
        .set({ estado: 'cancelado', canceladoAt: ahora })
        .where(eq(canjes.id, canje.id));
      await tx.insert(outbox).values({
        id: uuidv7(),
        tipo: 'canje.cancelado',
        eventoId: contexto.eventoId,
        payload: {
          eventoId: contexto.eventoId,
          mesaId: canje.mesaId,
          canjeId: canje.id,
          comprobante: canje.comprobante,
        },
      });
    }
    return pendientes.length;
  }

  /** Sus movimientos `reto` sin anular, del más nuevo al más viejo. */
  private async listRetosSinAnular(
    tx: Tx,
    contexto: ContextoEvento,
    asistenteId: string,
  ): Promise<string[]> {
    const anulacion = alias(movimientos, 'anulacion');
    const filas = await tx
      .select({ id: movimientos.id })
      .from(movimientos)
      .leftJoin(anulacion, eq(anulacion.anulaMovimientoId, movimientos.id))
      .where(
        and(
          eq(movimientos.eventoId, contexto.eventoId),
          eq(movimientos.asistenteId, asistenteId),
          eq(movimientos.tipo, 'reto'),
          isNull(anulacion.id),
        ),
      )
      .orderBy(desc(movimientos.id));
    return filas.map((f) => f.id);
  }

  private async getSaldo(tx: Tx, asistenteId: string): Promise<number> {
    const [fila] = await tx
      .select({ puntos: saldos.puntos })
      .from(saldos)
      .where(eq(saldos.asistenteId, asistenteId));
    return fila?.puntos ?? 0;
  }

  /** Sin datos personales: solo los ids. */
  private async notify(tx: Tx, contexto: ContextoEvento, tipo: string, asistenteId: string) {
    await tx.insert(outbox).values({
      id: uuidv7(),
      tipo,
      eventoId: contexto.eventoId,
      payload: { eventoId: contexto.eventoId, asistenteId },
    });
  }
}
