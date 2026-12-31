import { and, asc, desc, eq, gt, isNull, ne, sql } from 'drizzle-orm';
import {
  countCortesiasUsadas,
  eventoCondiciones,
  eventos,
  getDiasAviso,
  organizaciones,
  pagosSuscripcion,
  planes,
  planVersiones,
  suscripciones,
  type Db,
  type Tx,
  suscripcionExtras,
} from '@pasitos/db';
import {
  AppError,
  applyAjustes,
  applyExtras,
  completeCondiciones,
  getAjustes,
  getCambiosCondiciones,
  getEstadoSuscripcion,
  getFinHasta,
  getFinOpcion,
  getInicioDelDia,
  getPeriodo,
  getUltimoDia,
  isSuscripcionActiva,
  type AccionBitacora,
  type AjustesCondiciones,
  type ClaveCondicion,
  type Condiciones,
  type EstadoSuscripcion,
  type ExtraPlan,
  type OpcionPlan,
} from '@pasitos/dominio';
import type {
  esquemaAsignarSuscripcion,
  esquemaCancelarSuscripcion,
  esquemaContinuarSuscripcion,
  esquemaEditarSuscripcion,
  esquemaListarSuscripciones,
} from '@pasitos/dominio/esquemas';
import { uuidv7 } from 'uuidv7';
import type { z } from 'zod';
import type { Reloj } from '../auth/sesiones.service';
import { BitacoraService, diff, type ActorBitacora } from '../bitacora/bitacora.service';
import { getPagosDe, getSaldoDe, listPagos } from '../planes/pagos.repository';
import type { AvisosVencimientoService } from './avisos-vencimiento.service';
import type { ExtrasService } from './extras.service';
import { lockOrganizacion, type OrganizacionBloqueada } from './organizacion-bloqueada';
import { describeCondiciones } from './planes.service';
import { SuscripcionesRepository } from './suscripciones.repository';

type Actor = ActorBitacora & { tipo: 'usuario' };
type Suscripcion = typeof suscripciones.$inferSelect;
type Version = typeof planVersiones.$inferSelect;
type Plan = typeof planes.$inferSelect;
type Organizacion = OrganizacionBloqueada;
export type DatosAsignar = z.infer<typeof esquemaAsignarSuscripcion>;
export type DatosContinuar = z.infer<typeof esquemaContinuarSuscripcion>;

interface ConPlan {
  readonly suscripcion: Suscripcion;
  readonly version: Version;
  readonly plan: Plan;
}

/** La restricción de exclusión de la base: dos suscripciones no canceladas se pisan. */
export function isSuperpuesta(error: unknown): boolean {
  const causa = (error as { cause?: { code?: string } }).cause ?? error;
  return (causa as { code?: string }).code === '23P01';
}

function errorCampo(field: string, message: string): AppError {
  return new AppError('VALIDACION', { errors: [{ field, code: 'NO_VALIDO', message }] });
}

/**
 * Las suscripciones desde la consola (HU-M505). Todo se hace a mano: nada se renueva solo. Cada
 * escritura bloquea la organización, para que dos administradores no se pisen, y queda en
 * la bitácora de la consola (no en la del organizador).
 */
export class SuscripcionesService {
  private readonly bitacora = new BitacoraService();

  constructor(
    private readonly sistema: Db,
    private readonly repositorio: SuscripcionesRepository,
    private readonly extras: ExtrasService,
    private readonly avisos: AvisosVencimientoService,
    private readonly reloj: Reloj,
  ) {}

  async list(filtros: z.infer<typeof esquemaListarSuscripciones>) {
    const filas = await this.repositorio.list(
      filtros,
      this.reloj.now(),
      Math.max(...(await getDiasAviso(this.sistema))),
    );
    return {
      items: filas.slice(0, filtros.limit),
      pagination: {
        nextCursor: filas.length > filtros.limit ? String(filtros.cursor + filtros.limit) : null,
      },
    };
  }

  async listDeOrganizacion(organizacionId: string) {
    const [organizacion] = await this.sistema
      .select({ esDemo: organizaciones.esDemo })
      .from(organizaciones)
      .where(eq(organizaciones.id, organizacionId));
    if (!organizacion) {
      throw new AppError('NO_ENCONTRADO');
    }
    const ahora = this.reloj.now();
    const [filas, usos, extras, pagos, diasAviso, cortesias] = await Promise.all([
      this.sistema
        .select({ suscripcion: suscripciones, version: planVersiones, plan: planes })
        .from(suscripciones)
        .innerJoin(planVersiones, eq(planVersiones.id, suscripciones.planVersionId))
        .innerJoin(planes, eq(planes.id, planVersiones.planId))
        .where(eq(suscripciones.organizacionId, organizacionId))
        .orderBy(desc(suscripciones.inicioAt), desc(suscripciones.id)),
      this.sistema
        .select({
          suscripcionId: eventoCondiciones.suscripcionId,
          periodoInicio: eventoCondiciones.periodoInicio,
          total: sql<number>`count(*)::int`,
        })
        .from(eventoCondiciones)
        .where(eq(eventoCondiciones.organizacionId, organizacionId))
        .groupBy(eventoCondiciones.suscripcionId, eventoCondiciones.periodoInicio)
        .orderBy(asc(eventoCondiciones.periodoInicio)),
      this.sistema
        .select()
        .from(suscripcionExtras)
        .where(
          and(
            eq(suscripcionExtras.organizacionId, organizacionId),
            isNull(suscripcionExtras.anuladoAt),
          ),
        ),
      listPagos(this.sistema, eq(pagosSuscripcion.organizacionId, organizacionId)),
      getDiasAviso(this.sistema),
      this.sistema
        .selectDistinct({
          suscripcionId: suscripcionExtras.suscripcionId,
          eventoId: suscripcionExtras.eventoId,
          evento: eventos.nombre,
        })
        .from(suscripcionExtras)
        .innerJoin(eventos, eq(eventos.id, suscripcionExtras.eventoId))
        .where(
          and(
            eq(suscripcionExtras.organizacionId, organizacionId),
            eq(suscripcionExtras.origen, 'cortesia'),
          ),
        ),
    ]);
    const items = filas.map((fila) => {
      const { id } = fila.suscripcion;
      const susPagos = getPagosDe(pagos, { suscripcionId: id });
      return {
        ...this.toSuscripcion(fila, ahora, diasAviso),
        uso: getUso(
          fila,
          usos.filter((u) => u.suscripcionId === id),
          ahora,
        ),
        /** Los eventos que desbloqueó con una cortesía (HU-M514). */
        cortesias: cortesias
          .filter((c) => c.suscripcionId === id)
          .map((c) => ({ id: c.eventoId, nombre: c.evento })),
        pagos: susPagos,
        saldo: getSaldoDe(fila.suscripcion, susPagos),
      };
    });
    const actual = items.find((s) => isSuscripcionActiva(s.estado) || s.estado === 'suspendida');
    return {
      items,
      tuvoPrueba: items.some((s) => s.esPrueba),
      excesos: actual
        ? await this.listExcesos(organizacionId, actual.condiciones, {
            suscripcion: extras.filter((e) => e.suscripcionId === actual.id && !e.eventoId),
            eventos: extras.filter((e) => e.eventoId),
          })
        : [],
      pagination: { nextCursor: null },
    };
  }

  async create(actor: Actor, organizacionId: string, datos: DatosAsignar): Promise<{ id: string }> {
    return this.write(organizacionId, async (tx, organizacion) =>
      this.createEnTx(tx, actor, organizacion, datos),
    );
  }

  /** Dentro de la transacción de quien llama: al crear la organización todo se guarda junto. */
  async createEnTx(
    tx: Tx,
    actor: Actor,
    organizacion: Organizacion,
    datos: DatosAsignar,
    avisar?: boolean,
  ): Promise<{ id: string }> {
    const ahora = this.reloj.now();
    const inicio = datos.inicio ? getInicioDelDia(datos.inicio) : ahora;
    // Hoy es desde este instante; un día anterior no se elige.
    const inicioAt = inicio > ahora ? inicio : ahora;
    if (datos.inicio && getFinHasta(datos.inicio) <= ahora) {
      throw errorCampo('inicio', 'El inicio no puede quedar en el pasado.');
    }
    // Con una anterior ya terminada, para el dueño es su renovación (HU-M511 §2).
    const anteriores = await tx.$count(
      suscripciones,
      eq(suscripciones.organizacionId, organizacion.id),
    );
    return this.insert(
      tx,
      actor,
      'suscripcion.create',
      organizacion,
      { ...datos, extras: [] },
      inicioAt,
      null,
      avisar ?? anteriores > 0,
    );
  }

  /**
   * Un plan desde ahora para una organización que ya existe (HU-M515 §2.1): si tiene uno, se le
   * cambia; si no, se le asigna. A su dueño le llega un solo correo.
   */
  async assignEnTx(
    tx: Tx,
    actor: Actor,
    organizacion: Organizacion,
    datos: Omit<DatosContinuar, 'extras'>,
  ): Promise<{ id: string }> {
    const lista = await tx
      .select()
      .from(suscripciones)
      .where(eq(suscripciones.organizacionId, organizacion.id));
    const ahora = this.reloj.now();
    const actual = lista.find((s) => {
      const estado = getEstadoSuscripcion(s, ahora);
      return isSuscripcionActiva(estado) || estado === 'suspendida';
    });
    return actual
      ? this.changePlanEnTx(tx, actor, organizacion, await this.getConPlan(tx, actual.id), {
          ...datos,
          extras: [],
        })
      : this.createEnTx(tx, actor, organizacion, { ...datos, inicio: null }, true);
  }

  /** Ajustar las condiciones, cambiar las fechas o el precio. Lo publicado no cambia. */
  async update(
    actor: Actor,
    id: string,
    datos: z.infer<typeof esquemaEditarSuscripcion>,
  ): Promise<void> {
    await this.writeSuscripcion(id, async (tx, organizacion, actual) => {
      const { suscripcion, version } = actual;
      const ahora = this.reloj.now();
      const estado = getEstadoSuscripcion(suscripcion, ahora);
      checkEstado(estado !== 'cancelada', estado);
      let { inicioAt, finAt } = suscripcion;
      if (datos.inicio !== undefined && datos.inicio !== toDia(inicioAt)) {
        const conEventos = await tx.$count(
          eventoCondiciones,
          eq(eventoCondiciones.suscripcionId, id),
        );
        if (estado !== 'programada' || conEventos > 0) {
          throw errorCampo(
            'inicio',
            'El inicio solo cambia si todavía no empezó y no tiene eventos.',
          );
        }
        inicioAt = getInicioDelDia(datos.inicio);
        if (inicioAt < ahora) {
          throw errorCampo('inicio', 'El inicio no puede quedar en el pasado.');
        }
      }
      if (datos.hasta !== undefined && datos.hasta !== getUltimoDia(finAt)) {
        finAt = getFinHasta(datos.hasta);
        // Acortar a una fecha pasada la vence ahora, no antes: lo ya hecho estuvo cubierto.
        if (finAt < ahora && suscripcion.finAt > ahora && inicioAt < ahora) {
          finAt = ahora;
        }
      }
      if (finAt <= inicioAt) {
        throw errorCampo('hasta', 'El fin tiene que ser después del inicio.');
      }
      const ajustes =
        datos.ajustes === undefined
          ? (suscripcion.ajustes as AjustesCondiciones)
          : getAjustes(toCondiciones(version), datos.ajustes);
      // HU-M514 §2.1: se pueden bajar, pero no por debajo de las que ya usó.
      const usadas = await countCortesiasUsadas(tx, id);
      if (applyAjustes(toCondiciones(version), ajustes).cortesias < usadas) {
        throw errorCampo('ajustes', `Ya usó ${String(usadas)} desbloqueos de cortesía.`);
      }
      const nueva: Suscripcion = {
        ...suscripcion,
        inicioAt,
        finAt,
        // Con otro fin deja de ser la duración que se eligió.
        opcion: finAt.getTime() === suscripcion.finAt.getTime() ? suscripcion.opcion : null,
        ajustes,
        precioAcordado:
          datos.precioAcordado === undefined ? suscripcion.precioAcordado : datos.precioAcordado,
        moneda: datos.precioAcordado === undefined ? suscripcion.moneda : (datos.moneda ?? null),
      };
      if (nueva.precioAcordado === null) nueva.moneda = null;
      const cambios = diff(describe(actual), describe({ ...actual, suscripcion: nueva }));
      if (Object.keys(cambios.despues).length === 0) return;
      await tx
        .update(suscripciones)
        .set({
          inicioAt: nueva.inicioAt,
          finAt: nueva.finAt,
          opcion: nueva.opcion,
          ajustes: nueva.ajustes,
          precioAcordado: nueva.precioAcordado,
          moneda: nueva.moneda,
          updatedAt: ahora,
        })
        .where(eq(suscripciones.id, id));
      await this.record(tx, actor, 'suscripcion.update', organizacion, id, cambios.antes, {
        ...cambios.despues,
        motivo: datos.motivo,
      });
    });
  }

  /** Otra que empieza donde termina esta, o ahora si ya venció. */
  async renew(actor: Actor, id: string, datos: DatosContinuar): Promise<{ id: string }> {
    return this.writeSuscripcion(id, async (tx, organizacion, actual) => {
      const ahora = this.reloj.now();
      const estado = getEstadoSuscripcion(actual.suscripcion, ahora);
      // Una suspendida se reactiva antes.
      checkEstado(estado !== 'cancelada' && estado !== 'suspendida', estado);
      // *Piloto* no se renueva: se le asigna otro plan.
      if (actual.plan.interno) {
        throw new AppError('PLAN_NO_DISPONIBLE', {
          detail: 'Piloto no se renueva: asígnale otro plan.',
        });
      }
      const { finAt } = actual.suscripcion;
      return this.insert(
        tx,
        actor,
        'suscripcion.renew',
        organizacion,
        datos,
        finAt > ahora ? finAt : ahora,
        actual,
        true,
      );
    });
  }

  /** Termina la actual ahora, cancela lo que estaba cargado para después y empieza la nueva. */
  async changePlan(actor: Actor, id: string, datos: DatosContinuar): Promise<{ id: string }> {
    return this.writeSuscripcion(id, (tx, organizacion, actual) =>
      this.changePlanEnTx(tx, actor, organizacion, actual, datos),
    );
  }

  private async changePlanEnTx(
    tx: Tx,
    actor: Actor,
    organizacion: Organizacion,
    actual: ConPlan,
    datos: DatosContinuar,
  ): Promise<{ id: string }> {
    const ahora = this.reloj.now();
    const estado = getEstadoSuscripcion(actual.suscripcion, ahora);
    checkEstado(isSuscripcionActiva(estado) || estado === 'suspendida', estado);
    if (!datos.motivo) {
      throw errorCampo('motivo', 'Cuenta el motivo.');
    }
    await tx
      .update(suscripciones)
      .set({ finAt: ahora, updatedAt: ahora })
      .where(eq(suscripciones.id, actual.suscripcion.id));
    await this.cancelProgramadas(tx, organizacion.id, ahora);
    return this.insert(
      tx,
      actor,
      'suscripcion.change_plan',
      organizacion,
      datos,
      ahora,
      actual,
      true,
    );
  }

  async suspend(actor: Actor, id: string, motivo: string): Promise<void> {
    await this.setEstado(actor, id, motivo, 'suspendida', isSuscripcionActiva);
  }

  /** Devuelve lo que tenía, con la misma fecha de fin. */
  async reactivate(actor: Actor, id: string, motivo: string): Promise<void> {
    await this.setEstado(actor, id, motivo, 'vigente', (e) => e === 'suspendida');
  }

  /** Definitivo. Si hay una renovación cargada, quien cancela decide qué pasa con ella. */
  async cancel(
    actor: Actor,
    id: string,
    datos: z.infer<typeof esquemaCancelarSuscripcion>,
  ): Promise<void> {
    await this.writeSuscripcion(id, async (tx, organizacion, { suscripcion, plan }) => {
      const ahora = this.reloj.now();
      const estado = getEstadoSuscripcion(suscripcion, ahora);
      checkEstado(estado !== 'cancelada' && estado !== 'vencida', estado);
      if (datos.confirmacion.trim() !== organizacion.nombre) {
        throw errorCampo('confirmacion', 'Escribe el nombre de la organización, tal como está.');
      }
      await tx
        .update(suscripciones)
        .set({ estado: 'cancelada', updatedAt: ahora })
        .where(eq(suscripciones.id, id));
      const renovaciones = datos.cancelarRenovacion
        ? await this.cancelProgramadas(tx, organizacion.id, ahora)
        : 0;
      await this.record(
        tx,
        actor,
        'suscripcion.cancel',
        organizacion,
        id,
        { estado },
        {
          estado: 'cancelada',
          ...(renovaciones > 0 ? { renovacionesCanceladas: renovaciones } : {}),
          motivo: datos.motivo,
        },
      );
      await this.avisos.notifyTerminada(
        tx,
        'suscripcion_cancelada',
        organizacion,
        plan.nombre,
        id,
        // Se canceló una renovación: la actual sigue como estaba.
        estado === 'programada',
      );
    });
  }

  private async setEstado(
    actor: Actor,
    id: string,
    motivo: string,
    nuevo: 'vigente' | 'suspendida',
    puede: (estado: EstadoSuscripcion) => boolean,
  ): Promise<void> {
    await this.writeSuscripcion(id, async (tx, organizacion, { suscripcion, plan }) => {
      const ahora = this.reloj.now();
      const estado = getEstadoSuscripcion(suscripcion, ahora);
      checkEstado(puede(estado), estado);
      await tx
        .update(suscripciones)
        .set({ estado: nuevo, updatedAt: ahora })
        .where(eq(suscripciones.id, id));
      await this.record(
        tx,
        actor,
        nuevo === 'suspendida' ? 'suscripcion.suspend' : 'suscripcion.reactivate',
        organizacion,
        id,
        { estado },
        { estado: getEstadoSuscripcion({ ...suscripcion, estado: nuevo }, ahora), motivo },
      );
      if (nuevo === 'suspendida') {
        await this.avisos.notifyTerminada(
          tx,
          'suscripcion_suspendida',
          organizacion,
          plan.nombre,
          id,
          false,
        );
      } else {
        await this.avisos.notifyRenovada(tx, organizacion, plan.nombre, suscripcion);
      }
    });
  }

  private async cancelProgramadas(tx: Tx, organizacionId: string, ahora: Date): Promise<number> {
    const canceladas = await tx
      .update(suscripciones)
      .set({ estado: 'cancelada', updatedAt: ahora })
      .where(
        and(
          eq(suscripciones.organizacionId, organizacionId),
          ne(suscripciones.estado, 'cancelada'),
          gt(suscripciones.inicioAt, ahora),
        ),
      )
      .returning({ id: suscripciones.id });
    return canceladas.length;
  }

  private async insert(
    tx: Tx,
    actor: Actor,
    accion: 'suscripcion.create' | 'suscripcion.renew' | 'suscripcion.change_plan',
    organizacion: Organizacion,
    datos: DatosContinuar,
    inicioAt: Date,
    anterior: ConPlan | null,
    avisar: boolean,
  ): Promise<{ id: string }> {
    if (organizacion.esDemo) {
      throw errorCampo('planVersionId', 'La organización demo no necesita una suscripción.');
    }
    const [elegida] = await tx
      .select({ version: planVersiones, plan: planes })
      .from(planVersiones)
      .innerJoin(planes, eq(planes.id, planVersiones.planId))
      .where(eq(planVersiones.id, datos.planVersionId));
    // Se asigna la versión vigente; al renovar también vale la que ya tenía.
    const seOfrece =
      elegida &&
      elegida.plan.estado === 'activo' &&
      !elegida.plan.interno &&
      (elegida.version.estado === 'vigente' ||
        (accion === 'suscripcion.renew' && anterior?.version.id === elegida.version.id));
    if (!seOfrece) {
      throw new AppError('PLAN_NO_DISPONIBLE');
    }
    const opciones = elegida.version.opciones as OpcionPlan[];
    const opcion = opciones.find((o) => o.codigo === datos.opcion);
    if (datos.opcion !== null && !opcion) {
      throw new AppError('PLAN_NO_DISPONIBLE');
    }
    const finAt = opcion ? getFinOpcion(opcion, inicioAt) : getFinHasta(datos.hasta ?? '');
    if (finAt <= inicioAt) {
      throw opcion
        ? new AppError('PLAN_NO_DISPONIBLE')
        : errorCampo('hasta', 'El fin tiene que ser después del inicio.');
    }
    const ajustes = getAjustes(toCondiciones(elegida.version), datos.ajustes);
    if (!datos.motivo && needsMotivo(elegida.plan, datos.opcion, ajustes, anterior)) {
      throw errorCampo('motivo', 'Cuenta el motivo de los cambios.');
    }
    const ahora = this.reloj.now();
    const suscripcion: Suscripcion = {
      id: uuidv7(),
      organizacionId: organizacion.id,
      planVersionId: elegida.version.id,
      inicioAt,
      finAt,
      opcion: datos.opcion,
      // Con una fecha exacta, es prueba si el plan solo ofrece pruebas.
      esPrueba: opcion?.prueba ?? (opciones.length > 0 && opciones.every((o) => o.prueba)),
      estado: 'vigente',
      ajustes,
      precioAcordado: datos.precioAcordado,
      moneda: datos.moneda,
      renuevaA: accion === 'suscripcion.renew' ? (anterior?.suscripcion.id ?? null) : null,
      creadaPor: actor.id,
      motivo: datos.motivo,
      createdAt: ahora,
      updatedAt: ahora,
    };
    await tx.insert(suscripciones).values(suscripcion);
    await this.record(
      tx,
      actor,
      accion,
      organizacion,
      suscripcion.id,
      anterior ? describe(anterior) : null,
      {
        ...describe({ suscripcion, ...elegida }),
        ...(datos.motivo ? { motivo: datos.motivo } : {}),
      },
    );
    if (anterior) {
      await this.extras.carryEnTx(
        tx,
        actor,
        organizacion,
        datos.extras,
        anterior.suscripcion.id,
        suscripcion.id,
      );
    }
    if (avisar) {
      await this.avisos.notifyRenovada(tx, organizacion, elegida.plan.nombre, suscripcion);
    }
    return { id: suscripcion.id };
  }

  private async writeSuscripcion<T>(
    id: string,
    trabajo: (tx: Tx, organizacion: Organizacion, actual: ConPlan) => Promise<T>,
  ): Promise<T> {
    const [fila] = await this.sistema
      .select({ organizacionId: suscripciones.organizacionId })
      .from(suscripciones)
      .where(eq(suscripciones.id, id));
    if (!fila) {
      throw new AppError('NO_ENCONTRADO');
    }
    // Se lee con la organización ya bloqueada: es la de ahora, no la de antes de esperar.
    return this.write(fila.organizacionId, async (tx, organizacion) =>
      trabajo(tx, organizacion, await this.getConPlan(tx, id)),
    );
  }

  private async getConPlan(tx: Tx, id: string): Promise<ConPlan> {
    const [actual] = await tx
      .select({ suscripcion: suscripciones, version: planVersiones, plan: planes })
      .from(suscripciones)
      .innerJoin(planVersiones, eq(planVersiones.id, suscripciones.planVersionId))
      .innerJoin(planes, eq(planes.id, planVersiones.planId))
      .where(eq(suscripciones.id, id));
    if (!actual) throw new AppError('NO_ENCONTRADO');
    return actual;
  }

  private async write<T>(
    organizacionId: string,
    trabajo: (tx: Tx, organizacion: Organizacion) => Promise<T>,
  ): Promise<T> {
    try {
      return await this.sistema.transaction(async (tx) =>
        trabajo(tx, await lockOrganizacion(tx, organizacionId)),
      );
    } catch (error) {
      throw isSuperpuesta(error) ? new AppError('SUSCRIPCION_SUPERPUESTA') : error;
    }
  }

  /** Lo que ya pasa de las condiciones de hoy: se avisa, no se borra nada (HU-M505 §4). */
  private async listExcesos(
    organizacionId: string,
    base: Condiciones,
    extras: Record<'suscripcion' | 'eventos', (typeof suscripcionExtras.$inferSelect)[]>,
  ) {
    const condiciones = applyExtras(base, extras.suscripcion as ExtraPlan[]);
    const borradores = await this.repositorio.listUsoDeBorradores(organizacionId);
    const excesos: {
      condicion: ClaveCondicion;
      evento: { id: string; nombre: string } | null;
      actual: number;
      maximo: number;
    }[] = [];
    if (condiciones.borradores !== null && borradores.length > condiciones.borradores) {
      excesos.push({
        condicion: 'borradores',
        evento: null,
        actual: borradores.length,
        maximo: condiciones.borradores,
      });
    }
    for (const { id, nombre, ...uso } of borradores) {
      const suyas = applyExtras(
        condiciones,
        extras.eventos.filter((e) => e.eventoId === id) as ExtraPlan[],
      );
      for (const condicion of Object.keys(uso) as (keyof typeof uso)[]) {
        const maximo = suyas[condicion];
        if (maximo !== null && uso[condicion] > maximo) {
          excesos.push({ condicion, evento: { id, nombre }, actual: uso[condicion], maximo });
        }
      }
    }
    return excesos;
  }

  private toSuscripcion(
    { suscripcion, version, plan }: ConPlan,
    ahora: Date,
    diasAviso: readonly number[],
  ) {
    const delPlan = toCondiciones(version);
    const ajustes = suscripcion.ajustes as AjustesCondiciones;
    const opcion = (version.opciones as OpcionPlan[]).find((o) => o.codigo === suscripcion.opcion);
    return {
      id: suscripcion.id,
      estado: getEstadoSuscripcion(suscripcion, ahora, diasAviso),
      plan: { id: plan.id, nombre: plan.nombre, interno: plan.interno, estado: plan.estado },
      version: { id: version.id, numero: version.numero, estado: version.estado },
      inicioAt: suscripcion.inicioAt,
      finAt: suscripcion.finAt,
      opcion: opcion ? { codigo: opcion.codigo, nombre: opcion.nombre } : null,
      esPrueba: suscripcion.esPrueba,
      condicionesPlan: delPlan,
      ajustes,
      condiciones: applyAjustes(delPlan, ajustes),
      opciones: version.opciones as OpcionPlan[],
      precioAcordado: suscripcion.precioAcordado,
      moneda: suscripcion.moneda,
      motivo: suscripcion.motivo,
      renuevaA: suscripcion.renuevaA,
    };
  }

  private record(
    tx: Tx,
    actor: Actor,
    accion: AccionBitacora,
    organizacion: Organizacion,
    suscripcionId: string,
    antes: Record<string, unknown> | null,
    despues: Record<string, unknown>,
  ) {
    return this.bitacora.record(tx, {
      actor,
      accion,
      organizacionId: null,
      eventoId: null,
      objeto: { tipo: 'suscripcion', id: suscripcionId, nombre: organizacion.nombre },
      ...(antes ? { antes } : {}),
      despues,
    });
  }
}

function checkEstado(puede: boolean, estado: EstadoSuscripcion): void {
  if (!puede) {
    throw new AppError('SUSCRIPCION_ESTADO_NO_PERMITIDO', { meta: { estado } });
  }
}

/** Obligatorio con ajustes o al cambiar algo; no al renovar igual. */
function needsMotivo(
  plan: Plan,
  opcion: string | null,
  ajustes: AjustesCondiciones,
  anterior: ConPlan | null,
): boolean {
  if (!anterior) return Object.keys(ajustes).length > 0;
  const base = completeCondiciones({});
  const previos = applyAjustes(base, anterior.suscripcion.ajustes as AjustesCondiciones);
  return (
    plan.id !== anterior.plan.id ||
    opcion !== anterior.suscripcion.opcion ||
    getCambiosCondiciones(previos, applyAjustes(base, ajustes)).length > 0
  );
}

function toCondiciones(version: Version): Condiciones {
  return completeCondiciones(version.condiciones as AjustesCondiciones);
}

function toDia(inicioAt: Date): string {
  return getUltimoDia(new Date(inicioAt.getTime() + 1));
}

/** Una suscripción en palabras, para la bitácora de la consola. */
function describe({ suscripcion, version, plan }: ConPlan): Record<string, unknown> {
  const ajustes = suscripcion.ajustes as AjustesCondiciones;
  const claves = Object.keys(ajustes) as ClaveCondicion[];
  return {
    plan: `${plan.nombre} v${String(version.numero)}`,
    desde: toDia(suscripcion.inicioAt),
    hasta: getUltimoDia(suscripcion.finAt),
    duracion: suscripcion.opcion,
    ajustes: describeCondiciones(applyAjustes(toCondiciones(version), ajustes), claves),
    precio:
      suscripcion.precioAcordado === null
        ? null
        : `${suscripcion.moneda ?? ''} ${suscripcion.precioAcordado}`,
  };
}

/** El período de ahora y los que ya tienen eventos. Un plan interno no gasta cupo. */
function getUso(
  { suscripcion, version, plan }: ConPlan,
  usos: readonly { periodoInicio: Date; total: number }[],
  ahora: Date,
) {
  if (plan.interno) return [];
  const { cantidad, ventana } = applyAjustes(
    toCondiciones(version),
    suscripcion.ajustes as AjustesCondiciones,
  ).eventos;
  const actual = getPeriodo(suscripcion, ventana, ahora);
  const inicios = new Map(usos.map((u) => [u.periodoInicio.getTime(), u.total]));
  if (actual && !inicios.has(actual.desde.getTime())) {
    inicios.set(actual.desde.getTime(), 0);
  }
  return [...inicios]
    .sort(([a], [b]) => a - b)
    .map(([desde, usados]) => ({
      desde: new Date(desde),
      hasta: getPeriodo(suscripcion, ventana, new Date(desde))?.hasta ?? suscripcion.finAt,
      usados,
      maximo: cantidad,
    }));
}
