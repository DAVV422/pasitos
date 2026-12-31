import { and, eq, gt, lte, ne } from 'drizzle-orm';
import {
  avisosSuscripcion,
  eventos,
  getDiasAviso,
  lockSuscripcion,
  organizaciones,
  planes,
  planVersiones,
  suscripciones,
  type Db,
  type Tx,
} from '@pasitos/db';
import { CorreosService, listDuenos, type OpcionesCupo } from '@pasitos/correos';
import {
  formatUltimoDia,
  getAvisoQueToca,
  getTextosAlTerminar,
  getTextoSinCubrir,
  hasContinuacion,
  isEventoAfectado,
} from '@pasitos/dominio';
import type { Reloj } from '../comun/reloj';

const DIA_MS = 24 * 3_600_000;
/** Después de una caída más larga que esto, el aviso de vencimiento ya no dice nada nuevo. */
const VENCIDAS_HASTA_DIAS = 7;

export interface AvisoEnviado {
  readonly suscripcionId: string;
  /** `0`: venció. */
  readonly dias: number;
}

/**
 * Trabajo `avisar-suscripciones` (HU-M511), cada 5 minutos: los avisos previos, a las 9:00 de
 * Bolivia de los días configurados, y el de vencimiento, a los pocos minutos. Cada uno sale una vez
 * por fecha de fin. Los de suspender, cancelar y renovar los envía la consola en su transacción.
 */
export class AvisosSuscripcionService {
  private readonly correos: CorreosService;

  constructor(
    private readonly db: Db,
    private readonly reloj: Reloj,
    cupo: OpcionesCupo,
    private readonly publicUrl: string,
  ) {
    this.correos = new CorreosService(db, cupo, () => reloj.now());
  }

  async run(): Promise<{ avisos: AvisoEnviado[] }> {
    const ahora = this.reloj.now();
    const diasAviso = await getDiasAviso(this.db);
    const cercanas = await this.db
      .select({ id: suscripciones.id, organizacionId: suscripciones.organizacionId })
      .from(suscripciones)
      .where(
        and(
          eq(suscripciones.estado, 'vigente'),
          lte(suscripciones.inicioAt, ahora),
          gt(suscripciones.finAt, new Date(ahora.getTime() - VENCIDAS_HASTA_DIAS * DIA_MS)),
          lte(
            suscripciones.finAt,
            new Date(ahora.getTime() + (Math.max(...diasAviso) + 1) * DIA_MS),
          ),
        ),
      )
      .orderBy(suscripciones.finAt);
    const avisos: AvisoEnviado[] = [];
    for (const { id, organizacionId } of cercanas) {
      const dias = await this.db.transaction((tx) =>
        this.notify(tx, id, organizacionId, diasAviso, ahora),
      );
      if (dias !== null) avisos.push({ suscripcionId: id, dias });
    }
    return { avisos };
  }

  private async notify(
    tx: Tx,
    id: string,
    organizacionId: string,
    diasAviso: readonly number[],
    ahora: Date,
  ): Promise<number | null> {
    // Con el candado, una renovación que se está guardando cuenta o espera.
    await lockSuscripcion(tx, organizacionId);
    const filas = await tx
      .select({
        suscripcion: suscripciones,
        plan: { nombre: planes.nombre, interno: planes.interno },
        organizacion: organizaciones.nombre,
      })
      .from(suscripciones)
      .innerJoin(planVersiones, eq(planVersiones.id, suscripciones.planVersionId))
      .innerJoin(planes, eq(planes.id, planVersiones.planId))
      .innerJoin(organizaciones, eq(organizaciones.id, suscripciones.organizacionId))
      .where(eq(suscripciones.organizacionId, organizacionId));
    const fila = filas.find((f) => f.suscripcion.id === id);
    if (!fila) return null;
    const { suscripcion, plan, organizacion } = fila;
    const todas = filas.map((f) => f.suscripcion);
    if (suscripcion.estado !== 'vigente' || hasContinuacion(suscripcion, todas)) return null;
    const dias = getAvisoQueToca(suscripcion.finAt, diasAviso, ahora);
    if (dias === null) return null;
    const yaSalio = await tx.$count(
      avisosSuscripcion,
      and(
        eq(avisosSuscripcion.suscripcionId, id),
        eq(avisosSuscripcion.finAt, suscripcion.finAt),
        // Uno más cercano también cuenta: si cambian los días, no vuelve atrás.
        lte(avisosSuscripcion.dias, dias),
      ),
    );
    if (yaSalio > 0) return null;
    await tx
      .insert(avisosSuscripcion)
      .values({ suscripcionId: id, finAt: suscripcion.finAt, dias, createdAt: ahora });

    const abiertos = (
      await tx
        .select({
          nombre: eventos.nombre,
          tipo: eventos.tipo,
          estado: eventos.estado,
          inicioAt: eventos.inicioAt,
        })
        .from(eventos)
        .where(and(eq(eventos.organizacionId, organizacionId), ne(eventos.estado, 'cerrado')))
        .orderBy(eventos.inicioAt)
    ).filter((e) => e.estado !== 'publicado' || isEventoAfectado(e, todas, ahora));
    const comunes = {
      organizacion,
      fecha: formatUltimoDia(suscripcion.finAt),
      enlace: `${this.publicUrl}/admin/plan?organizacion=${organizacionId}`,
    };
    const sinCubrir = getTextoSinCubrir(
      abiertos.filter((e) => e.tipo === 'real' && e.estado === 'publicado'),
      plan.interno,
    );
    const alTerminar = getTextosAlTerminar(
      abiertos,
      plan.interno ? 'hasta que tengas un plan' : 'hasta que renueves',
    );
    for (const { nombre, email } of await listDuenos(tx, organizacionId)) {
      const base = { destinatario: email, refId: id };
      if (dias === 0) {
        await (plan.interno
          ? this.correos.enqueue(tx, {
              ...base,
              tipo: 'piloto_terminado',
              datos: { ...comunes, nombre, ...alTerminar },
            })
          : this.correos.enqueue(tx, {
              ...base,
              tipo: 'suscripcion_vencida',
              datos: { ...comunes, nombre, plan: plan.nombre, ...alTerminar },
            }));
        continue;
      }
      const afectados = sinCubrir ? { sinCubrir } : {};
      await (plan.interno
        ? this.correos.enqueue(tx, {
            ...base,
            tipo: 'piloto_por_terminar',
            datos: { ...comunes, nombre, ...afectados },
          })
        : this.correos.enqueue(tx, {
            ...base,
            tipo: 'suscripcion_por_vencer',
            datos: { ...comunes, nombre, plan: plan.nombre, ...afectados },
          }));
    }
    return dias;
  }
}
