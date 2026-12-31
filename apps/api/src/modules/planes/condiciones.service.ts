import { and, eq, isNull, ne, or, sql } from 'drizzle-orm';
import {
  eventoCondiciones,
  eventos,
  mesas,
  miembrosEvento,
  pantallas,
  planes,
  planVersiones,
  getDiasAviso,
  retos,
  suscripcionExtras,
  suscripciones,
  type Tx,
  lockSuscripcion,
} from '@pasitos/db';
import {
  AppError,
  applyAjustes,
  applyExtras,
  completeCondiciones,
  formatDia,
  formatUltimoDia,
  getAvisoQueToca,
  getDiasRestantes,
  getDuracionHoras,
  getEstadoSuscripcion,
  getEventosDisponibles,
  getExtrasVigentes,
  getPeriodo,
  getSituacion,
  getTextoDuracionMaxima,
  getTextoLimite,
  getUltimoDia,
  hasContinuacion,
  isEventoAfectado,
  isSuscripcionActiva,
  type AjustesCondiciones,
  type ClaveCondicion,
  type Condiciones,
  type EstadoSuscripcion,
  type ExtraPlan,
  type FranjaSuscripcion,
  type LimiteEvento,
  type ModuloPlan,
  type PeriodoSuscripcion,
  type UsoEvento,
} from '@pasitos/dominio';
import type { Reloj } from '../auth/sesiones.service';

type Evento = Pick<
  typeof eventos.$inferSelect,
  'id' | 'organizacionId' | 'tipo' | 'inicioAt' | 'finAt' | 'iniciadoAt' | 'cerradoAt' | 'estado'
>;
type Suscripcion = typeof suscripciones.$inferSelect;
type Consumido = Pick<
  typeof eventoCondiciones.$inferSelect,
  'eventoId' | 'suscripcionId' | 'periodoInicio' | 'conExtra'
>;

/** Una suscripción con lo que vale: su plan, sus ajustes y sus extras. */
export interface SuscripcionResuelta {
  readonly suscripcion: Suscripcion;
  readonly plan: { readonly nombre: string; readonly interno: boolean };
  readonly estado: EstadoSuscripcion;
  readonly condiciones: Condiciones;
  readonly eventosExtra: number;
}

interface Consumo {
  readonly resuelta: SuscripcionResuelta;
  readonly periodo: PeriodoSuscripcion;
  readonly conExtra: boolean;
  /** Con los extras. `null`: sin límite. */
  readonly disponibles: number | null;
  /** Queda lugar en el período o un evento extra. */
  readonly hayCupo: boolean;
}

/** Algo del plan que no deja publicar, con el texto para quien lo lee. */
export interface ProblemaPlan {
  readonly condicion: ClaveCondicion | 'suscripcion';
  readonly error: AppError;
}

const HABLAR = 'Habla con el dueño de la organización.';

/** Los datos del plan solo van a quien es dueño: a los demás no se les envían (T-M503 §3). */
function errorPlan(
  codigo:
    'SUSCRIPCION_REQUERIDA' | 'SUSCRIPCION_NO_ACTIVA' | 'CUPO_EVENTOS_AGOTADO' | 'LIMITE_DEL_PLAN',
  esDueno: boolean,
  textos: { readonly dueno: string; readonly otro: string },
  meta?: Record<string, unknown>,
): AppError {
  return new AppError(codigo, {
    detail: esDueno ? textos.dueno : `${textos.otro} ${HABLAR}`,
    ...(meta && esDueno ? { meta } : {}),
  });
}

function errorLimite(
  limite: LimiteEvento | 'borradores',
  maximo: number,
  actual: number,
  esDueno: boolean,
): AppError {
  return new AppError('LIMITE_DEL_PLAN', {
    detail: getTextoLimite(limite, maximo, esDueno),
    meta: { limite, maximo, actual },
  });
}

/**
 * El único lugar que comprueba los límites de la suscripción (T-M503). Recibe la transacción de
 * quien lo llama, con la organización puesta. Los eventos `demo` y `prueba` pasan siempre, y
 * también los publicados antes de que hubiera planes, que no tienen sus condiciones guardadas.
 */
export class CondicionesService {
  constructor(private readonly reloj: Reloj) {}

  // ── Lo que tiene la organización ──────────────────────────────────────────

  async listSuscripciones(tx: Tx, organizacionId: string): Promise<SuscripcionResuelta[]> {
    const ahora = this.reloj.now();
    const diasAviso = await getDiasAviso(tx);
    const [filas, extras] = [
      await tx
        .select({
          suscripcion: suscripciones,
          condiciones: planVersiones.condiciones,
          plan: { nombre: planes.nombre, interno: planes.interno },
        })
        .from(suscripciones)
        .innerJoin(planVersiones, eq(planVersiones.id, suscripciones.planVersionId))
        .innerJoin(planes, eq(planes.id, planVersiones.planId))
        .where(eq(suscripciones.organizacionId, organizacionId))
        .orderBy(suscripciones.inicioAt, suscripciones.id),
      await tx
        .select()
        .from(suscripcionExtras)
        .where(
          and(
            eq(suscripcionExtras.organizacionId, organizacionId),
            isNull(suscripcionExtras.eventoId),
            isNull(suscripcionExtras.anuladoAt),
          ),
        ),
    ];
    return filas.map(({ suscripcion, condiciones, plan }) => {
      const suyos = extras.filter((e) => e.suscripcionId === suscripcion.id);
      return {
        suscripcion,
        plan,
        estado: getEstadoSuscripcion(suscripcion, ahora, diasAviso),
        condiciones: applyExtras(
          applyAjustes(
            completeCondiciones(condiciones as AjustesCondiciones),
            suscripcion.ajustes as AjustesCondiciones,
          ),
          suyos as ExtraPlan[],
        ),
        eventosExtra: suyos.reduce(
          (suma, e) => suma + (e.tipo === 'eventos' ? (e.cantidad ?? 0) : 0),
          0,
        ),
      };
    });
  }

  /** La actual tiene que estar activa: una renovación cargada no la reemplaza (T-M503 §1.1). */
  checkActiva(lista: readonly SuscripcionResuelta[], esDueno: boolean): SuscripcionResuelta {
    const activa = lista.find((s) => isSuscripcionActiva(s.estado));
    if (activa) return activa;
    if (lista.length === 0) {
      throw errorPlan('SUSCRIPCION_REQUERIDA', esDueno, {
        dueno: 'Tu organización todavía no tiene un plan. Escríbenos para activarlo.',
        otro: 'La organización todavía no tiene un plan.',
      });
    }
    const programada = lista.find((s) => s.estado === 'programada');
    const suspendida = lista.some((s) => s.estado === 'suspendida');
    // *Piloto* no se renueva: se elige un plan (HU-M511 §3).
    const piloto = this.isUltimaPiloto(lista);
    throw errorPlan('SUSCRIPCION_NO_ACTIVA', esDueno, {
      dueno: suspendida
        ? 'Tu suscripción está suspendida. Escríbenos para reactivarla.'
        : programada
          ? `Tu suscripción empieza el ${formatDia(programada.suscripcion.inicioAt)}.`
          : piloto
            ? 'Tu acceso piloto terminó. Elige un plan para continuar.'
            : 'Tu suscripción no está activa. Renuévala para continuar.',
      otro: 'El plan de la organización no está activo.',
    });
  }

  /** La que explica cómo está hoy es *Piloto*. */
  private isUltimaPiloto(lista: readonly SuscripcionResuelta[]): boolean {
    const { suscripcion } = getSituacion(
      lista.map((s) => s.suscripcion),
      this.reloj.now(),
    );
    return lista.find((s) => s.suscripcion === suscripcion)?.plan.interno ?? false;
  }

  async checkSuscripcionActiva(tx: Tx, organizacionId: string, esDueno: boolean): Promise<void> {
    this.checkActiva(await this.listSuscripciones(tx, organizacionId), esDueno);
  }

  /**
   * Abrir un evento, a mano (HU-M512 §1): cuenta la suscripción de hoy, no la que lo publicó. La
   * apertura automática aplica la misma regla en el trabajador.
   */
  async checkApertura(tx: Tx, evento: Evento, esDueno: boolean): Promise<void> {
    if (evento.tipo !== 'real') return;
    await lockSuscripcion(tx, evento.organizacionId);
    await this.checkSuscripcionActiva(tx, evento.organizacionId, esDueno);
  }

  /** Lo que hay que avisar del vencimiento en el panel (HU-M511 §4), para el dueño. */
  async getFranja(
    tx: Tx,
    organizacionId: string,
    evento: Evento | null = null,
  ): Promise<FranjaSuscripcion | null> {
    const lista = await this.listSuscripciones(tx, organizacionId);
    return this.buildFranja(tx, organizacionId, lista, evento);
  }

  /**
   * En un evento: al dueño, siempre; al coorganizador, solo si el evento queda afectado, y sin nada
   * que lo lleve a *Mi plan*.
   */
  async getFranjaDeEvento(
    tx: Tx,
    evento: Evento,
    esDueno: boolean,
  ): Promise<FranjaSuscripcion | null> {
    if (evento.tipo !== 'real' || evento.estado === 'cerrado') return null;
    const lista = await this.listSuscripciones(tx, evento.organizacionId);
    const franja = await this.buildFranja(tx, evento.organizacionId, lista, evento);
    if (!franja || esDueno) return franja;
    const suyas = lista.map((s) => s.suscripcion);
    return isEventoAfectado(evento, suyas, this.reloj.now())
      ? { ...franja, piloto: false, clave: null }
      : null;
  }

  private async buildFranja(
    tx: Tx,
    organizacionId: string,
    lista: readonly SuscripcionResuelta[],
    evento: Evento | null,
  ): Promise<FranjaSuscripcion | null> {
    const ahora = this.reloj.now();
    const todas = lista.map((s) => s.suscripcion);
    const { situacion, suscripcion } = getSituacion(todas, ahora);
    if (!suscripcion || situacion === 'sin_plan' || situacion === 'programada') return null;
    const resuelta = lista.find((s) => s.suscripcion === suscripcion);
    const piloto = resuelta?.plan.interno ?? false;
    const { id, finAt } = suscripcion;
    if (situacion === 'activa') {
      if (resuelta?.estado !== 'por_vencer' || hasContinuacion(suscripcion, todas)) return null;
      const dias = getDiasRestantes(finAt, ahora);
      const aviso = getAvisoQueToca(finAt, await getDiasAviso(tx), ahora);
      return {
        tipo: 'por_vencer',
        dias,
        piloto,
        frenado: false,
        // El último día no se oculta.
        clave: dias === 0 ? null : `${id}:${getUltimoDia(finAt)}:${String(aviso)}`,
      };
    }
    const abiertos = await tx.$count(
      eventos,
      and(
        eq(eventos.organizacionId, organizacionId),
        eq(eventos.tipo, 'real'),
        ne(eventos.estado, 'cerrado'),
      ),
    );
    return {
      tipo: situacion,
      dias: null,
      piloto,
      frenado: evento?.estado === 'publicado',
      clave: abiertos > 0 ? null : `${id}:${situacion}`,
    };
  }

  // ── Lo que vale para un evento ────────────────────────────────────────────

  /**
   * Publicado, la copia que se guardó al publicarlo. En borrador, el plan que cubre su fecha de
   * inicio; si ninguno, el actual; si no hay, el último que tuvo. `null`: sin límites.
   */
  async getDeEvento(tx: Tx, evento: Evento, esDueno: boolean): Promise<Condiciones | null> {
    if (evento.tipo !== 'real') return null;
    let condiciones: Condiciones;
    if (evento.estado === 'borrador') {
      condiciones = this.getDeFecha(
        await this.listSuscripciones(tx, evento.organizacionId),
        evento.inicioAt,
        esDueno,
      ).condiciones;
    } else {
      const [guardadas] = await tx
        .select({ condiciones: eventoCondiciones.condiciones })
        .from(eventoCondiciones)
        .where(eq(eventoCondiciones.eventoId, evento.id));
      if (!guardadas) return null;
      condiciones = completeCondiciones(guardadas.condiciones as AjustesCondiciones);
    }
    return this.addExtrasDeEvento(tx, evento, condiciones);
  }

  /**
   * Suma lo que se le dio solo a este evento (HU-M510). Va siempre al leer y nunca en la copia de
   * `evento_condiciones`: así no cuenta dos veces, y vale enseguida con el evento en curso.
   */
  private async addExtrasDeEvento(
    tx: Tx,
    evento: Evento,
    condiciones: Condiciones,
  ): Promise<Condiciones> {
    const extras = await tx
      .select()
      .from(suscripcionExtras)
      .where(and(eq(suscripcionExtras.eventoId, evento.id), isNull(suscripcionExtras.anuladoAt)));
    return applyExtras(
      condiciones,
      getExtrasVigentes(
        extras.map((e) => ({ ...e, tipo: e.tipo as ExtraPlan['tipo'] })),
        evento.cerradoAt,
        this.reloj.now(),
      ),
    );
  }

  /** Como `getDeEvento`, para mostrarlas: sin ningún plan, `null` en lugar de un error. */
  async findDeEvento(tx: Tx, evento: Evento): Promise<Condiciones | null> {
    try {
      return await this.getDeEvento(tx, evento, true);
    } catch (error) {
      if (error instanceof AppError && error.code === 'SUSCRIPCION_REQUERIDA') return null;
      throw error;
    }
  }

  /** Qué plan limita a un borrador que empieza en esa fecha (T-M503 §1.1). */
  getDeFecha(
    lista: readonly SuscripcionResuelta[],
    fecha: Date,
    esDueno: boolean,
  ): SuscripcionResuelta {
    const ahora = this.reloj.now();
    const cubre = (s: SuscripcionResuelta, instante: Date) =>
      s.estado !== 'cancelada' &&
      s.suscripcion.inicioAt <= instante &&
      s.suscripcion.finAt > instante;
    const elegida =
      lista.find((s) => cubre(s, fecha)) ??
      lista.find((s) => cubre(s, ahora)) ??
      lista.findLast((s) => s.suscripcion.inicioAt <= ahora) ??
      lista.at(-1);
    // Nunca tuvo una: lanza `SUSCRIPCION_REQUERIDA`.
    return elegida ?? this.checkActiva(lista, esDueno);
  }

  async checkModulo(tx: Tx, evento: Evento, modulo: ModuloPlan, esDueno: boolean): Promise<void> {
    const condiciones = await this.getDeEvento(tx, evento, esDueno);
    if (condiciones && !condiciones.modulos.includes(modulo)) {
      throw new AppError('MODULO_NO_INCLUIDO', { meta: { modulo } });
    }
  }

  /**
   * Antes de sumar algo que se cuenta. Bloquea el evento: con 19 de 20, dos altas a la vez dejan 20.
   * No va en la puerta, los puntos ni los canjes: esos nunca consultan el plan.
   */
  async checkLimite(
    tx: Tx,
    eventoId: string,
    limite: LimiteEvento,
    esDueno: boolean,
    sumar = 1,
  ): Promise<void> {
    const [evento] = await tx
      .select()
      .from(eventos)
      .where(eq(eventos.id, eventoId))
      .for('no key update');
    if (!evento) {
      throw new AppError('NO_ENCONTRADO');
    }
    const maximo = (await this.getDeEvento(tx, evento, esDueno))?.[limite] ?? null;
    if (maximo === null) return;
    const actual = (await this.getUso(tx, eventoId))[limite];
    if (actual + sumar <= maximo) return;
    const error = errorLimite(limite, maximo, actual, esDueno);
    const caben = Math.max(0, maximo - actual);
    // Una tanda que no entra completa: ninguna sale, y se dice cuántas caben.
    throw sumar > 1 && maximo > 0
      ? new AppError('LIMITE_DEL_PLAN', {
          detail: `${caben === 0 ? 'Ya no quedan' : `Solo ${caben === 1 ? 'queda' : 'quedan'} ${String(caben)} de`} los ${String(maximo)} correos de invitación de este evento, y elegiste ${String(sumar)}. Comparte los demás con su enlace o su QR, que no gastan correos.`,
          meta: { limite, maximo, actual, caben },
        })
      : error;
  }

  /** Lo que cuenta cada límite (HU-M507 §1). */
  async getUso(tx: Tx, eventoId: string): Promise<Omit<UsoEvento, 'asistentesPorEvento'>> {
    const [colaboradores, totalPantallas, totalMesas, totalRetos, correos] = [
      // Activos e invitados sin vencer; el dueño no está en esta tabla.
      await tx.$count(
        miembrosEvento,
        and(
          eq(miembrosEvento.eventoId, eventoId),
          or(
            eq(miembrosEvento.estado, 'activo'),
            and(
              eq(miembrosEvento.estado, 'invitado'),
              sql`exists (select 1 from tokens t where t.ref_id = ${miembrosEvento.id}
                and t.proposito = 'invitacion_equipo' and t.usado_at is null and t.revocado_at is null
                and t.expira_at > ${this.reloj.now()})`,
            ),
          ),
        ),
      ),
      // Sin las reemplazadas ni las pestañas de otra pantalla.
      await tx.$count(
        pantallas,
        and(
          eq(pantallas.eventoId, eventoId),
          isNull(pantallas.reemplazadaPor),
          isNull(pantallas.pantallaMadreId),
        ),
      ),
      await tx.$count(mesas, eq(mesas.eventoId, eventoId)),
      await tx.$count(retos, and(eq(retos.eventoId, eventoId), ne(retos.tipo, 'verificacion_ci'))),
      // Cada correo gasta, también los reenvíos. No cuentan los que no llegaron a salir.
      await tx.execute<{ total: number }>(sql`
        select count(*)::int as total from envios_correo e
          join invitaciones i on i.id = e.ref_id
         where i.evento_id = ${eventoId} and e.tipo = 'invitacion_evento'
           and e.estado not in ('cancelado', 'fallido')`),
    ];
    return {
      colaboradoresPorEvento: colaboradores,
      pantallasPorEvento: totalPantallas,
      mesasPorEvento: totalMesas,
      retosPorEvento: totalRetos,
      correosPorEvento: correos.rows[0]?.total ?? 0,
    };
  }

  // ── Crear, publicar y cambiar las fechas ──────────────────────────────────

  /** Un borrador más: con la suscripción activa, sin pasar de los permitidos y de su duración. */
  async checkBorradorNuevo(
    tx: Tx,
    organizacionId: string,
    fechas: { readonly inicioAt: Date; readonly finAt: Date },
  ): Promise<void> {
    await lockSuscripcion(tx, organizacionId);
    const lista = await this.listSuscripciones(tx, organizacionId);
    const { borradores: maximo } = this.checkActiva(lista, true).condiciones;
    if (maximo !== null) {
      const actual = await tx.$count(
        eventos,
        and(
          eq(eventos.organizacionId, organizacionId),
          eq(eventos.tipo, 'real'),
          eq(eventos.estado, 'borrador'),
        ),
      );
      if (actual >= maximo) {
        throw errorLimite('borradores', maximo, actual, true);
      }
    }
    const { condiciones } = this.getDeFecha(lista, fechas.inicioAt, true);
    checkDuracion(condiciones, fechas, null, null, true);
  }

  /**
   * Todo lo del plan que falta para publicar (HU-M506 §2), en el orden en que conviene resolverlo.
   * Lo usan la lista de chequeo y publicar: siempre dicen lo mismo.
   */
  async review(tx: Tx, evento: Evento, esDueno: boolean) {
    if (evento.tipo !== 'real') {
      return { consumo: null, problemas: [] as ProblemaPlan[], terminaAt: null };
    }
    const lista = await this.listSuscripciones(tx, evento.organizacionId);
    const problemas: ProblemaPlan[] = [];
    let consumo: Consumo | null = null;
    try {
      this.checkActiva(lista, esDueno);
      consumo = await this.checkCubierto(tx, lista, evento, esDueno);
    } catch (error) {
      if (!(error instanceof AppError)) throw error;
      return {
        consumo: null,
        problemas: [{ condicion: 'suscripcion' as const, error }],
        terminaAt: null,
      };
    }
    if (!consumo.hayCupo) {
      problemas.push({ condicion: 'eventos', error: errorSinCupo(consumo, esDueno) });
    }
    const condiciones = await this.addExtrasDeEvento(tx, evento, consumo.resuelta.condiciones);
    try {
      checkDuracion(condiciones, evento, evento.iniciadoAt, null, esDueno);
    } catch (error) {
      if (!(error instanceof AppError)) throw error;
      problemas.push({ condicion: 'duracionMaximaHoras', error });
    }
    const uso = await this.getUso(tx, evento.id);
    // Los correos ya enviados no se pueden deshacer: no frenan la publicación.
    for (const limite of [
      'colaboradoresPorEvento',
      'pantallasPorEvento',
      'mesasPorEvento',
      'retosPorEvento',
    ] as const) {
      const maximo = condiciones[limite];
      if (maximo !== null && uso[limite] > maximo) {
        problemas.push({
          condicion: limite,
          error: errorLimite(limite, maximo, uso[limite], esDueno),
        });
      }
    }
    // Termina después que su suscripción y ninguna otra sigue: se publica, con aviso.
    const { finAt } = consumo.resuelta.suscripcion;
    const sigue = lista.some(
      (s) =>
        (isSuscripcionActiva(s.estado) || s.estado === 'programada') &&
        s.suscripcion.finAt >= evento.finAt,
    );
    return { consumo, problemas, terminaAt: evento.finAt > finAt && !sigue ? finAt : null };
  }

  /**
   * Al publicar: comprueba el plan, copia las condiciones y descuenta el evento de su período. Si
   * algo falla, no se guarda nada.
   */
  async consumeEvento(tx: Tx, evento: Evento, esDueno: boolean): Promise<void> {
    if (evento.tipo !== 'real') return;
    await lockSuscripcion(tx, evento.organizacionId);
    const { consumo, problemas } = await this.review(tx, evento, esDueno);
    if (problemas[0]) throw problemas[0].error;
    if (!consumo) return;
    await tx.insert(eventoCondiciones).values({
      eventoId: evento.id,
      organizacionId: evento.organizacionId,
      suscripcionId: consumo.resuelta.suscripcion.id,
      periodoInicio: consumo.periodo.desde,
      conExtra: consumo.conExtra,
      condiciones: consumo.resuelta.condiciones,
    });
  }

  /** Las fechas nuevas de un evento (HU-M506 §4). Acortarlo se puede siempre. */
  async checkFechas(
    tx: Tx,
    evento: Evento,
    nuevas: { readonly inicioAt: Date; readonly finAt: Date },
    esDueno: boolean,
  ): Promise<void> {
    if (evento.tipo !== 'real') return;
    const movioElInicio = nuevas.inicioAt.getTime() !== evento.inicioAt.getTime();
    if (evento.estado === 'borrador') {
      const lista = await this.listSuscripciones(tx, evento.organizacionId);
      // Sin ningún plan se sigue armando; publicarlo ya lo pide.
      if (lista.length === 0) return;
      const { condiciones } = this.getDeFecha(lista, nuevas.inicioAt, esDueno);
      checkDuracion(
        await this.addExtrasDeEvento(tx, evento, condiciones),
        nuevas,
        null,
        evento,
        esDueno,
      );
      return;
    }
    const condiciones = await this.getDeEvento(tx, evento, esDueno);
    if (!condiciones) return;
    if (movioElInicio || nuevas.finAt > evento.finAt) {
      await lockSuscripcion(tx, evento.organizacionId);
      await this.checkSuscripcionActiva(tx, evento.organizacionId, esDueno);
    }
    checkDuracion(condiciones, nuevas, evento.iniciadoAt, evento, esDueno);
    if (movioElInicio) {
      await this.moveConsumo(tx, evento, nuevas.inicioAt, esDueno);
    }
  }

  /**
   * Al mover el inicio de un evento publicado, el cupo va con él; con el evento ya iniciado, no.
   * Si la fecha vieja y la nueva caen en el mismo período de la suscripción que las cubre hoy, no
   * se toca: tampoco cuando el evento se publicó con un plan anterior.
   */
  private async moveConsumo(
    tx: Tx,
    evento: Evento,
    inicioAt: Date,
    esDueno: boolean,
  ): Promise<void> {
    if (evento.estado !== 'publicado') return;
    const lista = await this.listSuscripciones(tx, evento.organizacionId);
    const consumo = await this.checkCubierto(tx, lista, { ...evento, inicioAt }, esDueno);
    const { suscripcion, condiciones } = consumo.resuelta;
    const anterior = getPeriodo(suscripcion, condiciones.eventos.ventana, evento.inicioAt);
    if (anterior?.desde.getTime() === consumo.periodo.desde.getTime()) return;
    if (!consumo.hayCupo) {
      throw errorSinCupo(consumo, esDueno);
    }
    // Las condiciones no cambian: son las de cuando se publicó.
    await tx
      .update(eventoCondiciones)
      .set({
        suscripcionId: suscripcion.id,
        periodoInicio: consumo.periodo.desde,
        conExtra: consumo.conExtra,
      })
      .where(eq(eventoCondiciones.eventoId, evento.id));
  }

  /** La suscripción que cubre el inicio del evento: la actual o una renovación ya cargada. */
  private async checkCubierto(
    tx: Tx,
    lista: readonly SuscripcionResuelta[],
    evento: Pick<Evento, 'id' | 'inicioAt' | 'organizacionId'>,
    esDueno: boolean,
  ): Promise<Consumo> {
    const ahora = this.reloj.now();
    const consumidos = await this.listConsumidos(tx, evento.organizacionId);
    const find = (fecha: Date): Consumo | null => {
      for (const resuelta of lista) {
        // Una suspendida tampoco cubre.
        if (!isSuscripcionActiva(resuelta.estado) && resuelta.estado !== 'programada') continue;
        const { ventana } = resuelta.condiciones.eventos;
        const periodo = getPeriodo(resuelta.suscripcion, ventana, fecha);
        if (!periodo) continue;
        // Sin contar este mismo evento: al moverlo dentro de su período no se cuenta dos veces.
        const otros = consumidos.filter((c) => c.eventoId !== evento.id);
        return { resuelta, periodo, ...getCupo(resuelta, periodo, otros) };
      }
      return null;
    };
    // Con el inicio ya pasado (por ejemplo, el mismo día en que se contrató), vale ahora.
    const consumo = find(evento.inicioAt) ?? (evento.inicioAt < ahora ? find(ahora) : null);
    if (consumo) return consumo;
    const fin = Math.max(
      ...lista
        .filter((s) => isSuscripcionActiva(s.estado) || s.estado === 'programada')
        .map((s) => s.suscripcion.finAt.getTime()),
    );
    throw errorPlan('SUSCRIPCION_NO_ACTIVA', esDueno, {
      dueno:
        evento.inicioAt.getTime() >= fin
          ? `Tu suscripción termina el ${formatUltimoDia(new Date(fin))} y este evento empieza el ${formatDia(evento.inicioAt)}. ${this.isUltimaPiloto(lista) ? 'Elige un plan' : 'Renuévala'} para publicarlo.`
          : `Tu suscripción no cubre el ${formatDia(evento.inicioAt)}. Elige otra fecha o escríbenos.`,
      otro: 'El plan de la organización no cubre esta fecha.',
    });
  }

  listConsumidos(tx: Tx, organizacionId: string): Promise<Consumido[]> {
    return tx
      .select({
        eventoId: eventoCondiciones.eventoId,
        suscripcionId: eventoCondiciones.suscripcionId,
        periodoInicio: eventoCondiciones.periodoInicio,
        conExtra: eventoCondiciones.conExtra,
      })
      .from(eventoCondiciones)
      .where(eq(eventoCondiciones.organizacionId, organizacionId));
  }
}

/** Cuánto queda en un período. El cupo del período se usa antes que los extras. */
export function getCupo(
  { suscripcion, condiciones, eventosExtra }: SuscripcionResuelta,
  periodo: PeriodoSuscripcion,
  consumidos: readonly Consumido[],
) {
  const suyos = consumidos.filter((c) => c.suscripcionId === suscripcion.id);
  const usados = suyos.filter(
    (c) => !c.conExtra && c.periodoInicio.getTime() === periodo.desde.getTime(),
  ).length;
  const { cantidad } = condiciones.eventos;
  const extrasLibres = Math.max(0, eventosExtra - suyos.filter((c) => c.conExtra).length);
  const disponibles = getEventosDisponibles(cantidad, usados, extrasLibres);
  return {
    usados,
    extrasLibres,
    /** `null`: sin límite. */
    disponibles,
    conExtra: cantidad !== null && usados >= cantidad && extrasLibres > 0,
    hayCupo: disponibles === null || disponibles > 0,
  };
}

function errorSinCupo({ resuelta, periodo }: Consumo, esDueno: boolean): AppError {
  const { cantidad, ventana } = resuelta.condiciones.eventos;
  const desde = formatDia(periodo.desde);
  const hasta = formatUltimoDia(periodo.hasta);
  const dueno =
    cantidad === 0
      ? 'Tu plan no incluye eventos nuevos. Escríbenos para elegir uno.'
      : ventana === 'mes'
        ? `Ya usaste los eventos de tu plan del ${desde} al ${hasta}. Elige otra fecha o pide un evento extra.`
        : 'Ya usaste todos los eventos de tu plan. Pide un evento extra o renueva.';
  return errorPlan(
    'CUPO_EVENTOS_AGOTADO',
    esDueno,
    { dueno, otro: 'El plan de la organización ya no tiene eventos disponibles para esa fecha.' },
    { desde: periodo.desde.toISOString(), hasta: periodo.hasta.toISOString() },
  );
}

/** Con `anterior`, un cambio que no lo alarga pasa aunque siga siendo más largo que lo permitido. */
function checkDuracion(
  { duracionMaximaHoras: maximo }: Condiciones,
  fechas: { readonly inicioAt: Date; readonly finAt: Date },
  iniciadoAt: Date | null,
  anterior: { readonly inicioAt: Date; readonly finAt: Date } | null,
  esDueno: boolean,
): void {
  const horas = getDuracionHoras(fechas.inicioAt, fechas.finAt, iniciadoAt);
  if (horas <= maximo) return;
  if (anterior && horas <= getDuracionHoras(anterior.inicioAt, anterior.finAt, iniciadoAt)) return;
  throw new AppError('LIMITE_DEL_PLAN', {
    detail: getTextoDuracionMaxima(maximo, esDueno),
    meta: { limite: 'duracionMaximaHoras', maximo, actual: Math.ceil(horas) },
  });
}
