import { and, eq, ne } from 'drizzle-orm';
import { listDuenos, type CorreosService } from '@pasitos/correos';
import {
  ajustesPlataforma,
  eventos,
  getDiasAviso,
  getDiasAvisoModulos,
  getMaximoAprobacionesMes,
  suscripciones,
  type Db,
  type Tx,
} from '@pasitos/db';
import {
  formatDia,
  formatUltimoDia,
  getTextosAlTerminar,
  isEventoAfectado,
} from '@pasitos/dominio';
import type { AjustesAvisos } from '@pasitos/dominio/esquemas';
import type { Reloj } from '../auth/sesiones.service';
import { BitacoraService, diff, type ActorBitacora } from '../bitacora/bitacora.service';

type Actor = ActorBitacora & { tipo: 'usuario' };

const SALIDA = {
  suscripcion_suspendida: 'hasta que la reactivemos',
  suscripcion_cancelada: 'hasta que tengas otro plan',
} as const;

/**
 * Los correos que salen con una acción de la consola, en su transacción (HU-M511 §2), y cuándo salen
 * los avisos previos, que envía el trabajador. Ninguno lleva precios ni el motivo: es interno.
 */
export class AvisosVencimientoService {
  private readonly bitacora = new BitacoraService();

  constructor(
    private readonly sistema: Db,
    private readonly correos: CorreosService,
    private readonly reloj: Reloj,
    private readonly publicUrl: string,
  ) {}

  /** También cuándo avisar el fin de los módulos (HU-M513 §7) y el máximo del mes (HU-M515 §3.1). */
  async get(ejecutor: Db | Tx = this.sistema): Promise<AjustesAvisos> {
    return {
      dias: await getDiasAviso(ejecutor),
      diasModulos: await getDiasAvisoModulos(ejecutor),
      maximoAprobacionesMes: await getMaximoAprobacionesMes(ejecutor),
    };
  }

  /** Vale desde la siguiente vuelta del trabajador, para todas las organizaciones. */
  async update(actor: Actor, datos: AjustesAvisos): Promise<void> {
    await this.sistema.transaction(async (tx) => {
      const cambios = diff(await this.get(tx), datos);
      if (Object.keys(cambios.despues).length === 0) return;
      await tx.update(ajustesPlataforma).set({
        diasAvisoVencimiento: datos.dias,
        diasAvisoModulos: datos.diasModulos,
        maximoAprobacionesMes: datos.maximoAprobacionesMes,
        updatedAt: this.reloj.now(),
      });
      await this.bitacora.record(tx, {
        actor,
        accion: 'avisos_vencimiento.update',
        organizacionId: null,
        eventoId: null,
        ...cambios,
      });
    });
  }

  async notifyRenovada(
    tx: Tx,
    organizacion: { readonly id: string; readonly nombre: string },
    plan: string,
    suscripcion: { readonly id: string; readonly inicioAt: Date; readonly finAt: Date },
  ): Promise<void> {
    for (const { nombre, email } of await listDuenos(tx, organizacion.id)) {
      await this.correos.enqueue(tx, {
        tipo: 'suscripcion_renovada',
        destinatario: email,
        refId: suscripcion.id,
        datos: {
          nombre,
          plan,
          organizacion: organizacion.nombre,
          desde: formatDia(suscripcion.inicioAt),
          hasta: formatUltimoDia(suscripcion.finAt),
          enlace: this.buildEnlace(organizacion.id),
        },
      });
    }
  }

  /** `sigueActiva`: se canceló una que todavía no empezaba, y sus eventos no cambian. */
  async notifyTerminada(
    tx: Tx,
    tipo: 'suscripcion_suspendida' | 'suscripcion_cancelada',
    organizacion: { readonly id: string; readonly nombre: string },
    plan: string,
    suscripcionId: string,
    sigueActiva: boolean,
  ): Promise<void> {
    const suyos = sigueActiva
      ? []
      : await tx
          .select({
            nombre: eventos.nombre,
            tipo: eventos.tipo,
            estado: eventos.estado,
            inicioAt: eventos.inicioAt,
          })
          .from(eventos)
          .where(and(eq(eventos.organizacionId, organizacion.id), ne(eventos.estado, 'cerrado')))
          .orderBy(eventos.inicioAt);
    const todas = await tx
      .select()
      .from(suscripciones)
      .where(eq(suscripciones.organizacionId, organizacion.id));
    const ahora = this.reloj.now();
    // Uno que empieza con una renovación ya cargada sí va a poder iniciar.
    const alcanzados = suyos.filter(
      (e) => e.estado !== 'publicado' || isEventoAfectado(e, todas, ahora),
    );
    for (const { nombre, email } of await listDuenos(tx, organizacion.id)) {
      await this.correos.enqueue(tx, {
        tipo,
        destinatario: email,
        refId: suscripcionId,
        datos: {
          nombre,
          plan,
          organizacion: organizacion.nombre,
          ...getTextosAlTerminar(alcanzados, SALIDA[tipo]),
          enlace: this.buildEnlace(organizacion.id),
        },
      });
    }
  }

  private buildEnlace(organizacionId: string): string {
    return `${this.publicUrl}/admin/plan?organizacion=${organizacionId}`;
  }
}
