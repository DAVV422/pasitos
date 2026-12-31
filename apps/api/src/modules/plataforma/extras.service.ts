import { and, asc, desc, eq, inArray, isNull, sql } from 'drizzle-orm';
import { listDuenos, type CorreosService } from '@pasitos/correos';
import {
  asistentes,
  eventoCondiciones,
  eventos,
  organizaciones,
  pagosSuscripcion,
  suscripcionExtras,
  suscripciones,
  usuarios,
  type Db,
  type Tx,
} from '@pasitos/db';
import {
  AppError,
  DURACION,
  DURACION_MAXIMA_HORAS,
  getDuracionHoras,
  getEventosSinGastar,
  getEstadoSuscripcion,
  getFinHasta,
  getTextoAcceso,
  getTextoExtra,
  isSuscripcionActiva,
  toCentavos,
  type Condiciones,
  type CondicionExtra,
  type ExtraPlan,
  type LimiteEvento,
} from '@pasitos/dominio';
import type { DatosExtra } from '@pasitos/dominio/esquemas';
import { uuidv7 } from 'uuidv7';
import { runIdempotente } from '../acceso/idempotencia';
import type { Reloj } from '../auth/sesiones.service';
import { BitacoraService, type ActorBitacora } from '../bitacora/bitacora.service';
import { CondicionesService } from '../planes/condiciones.service';
import { getPagosDe, getSaldoDe, listPagos } from '../planes/pagos.repository';
import { lockOrganizacion, type OrganizacionBloqueada } from './organizacion-bloqueada';

type Actor = ActorBitacora & { tipo: 'usuario' };
type Pedido = Parameters<typeof runIdempotente>[2];
type Evento = typeof eventos.$inferSelect;
type Extra = typeof suscripcionExtras.$inferSelect;

/** Los eventos que se ofrecen al dar un extra: los abiertos y los últimos cerrados. */
const EVENTOS_MAXIMO = 30;

function errorCampo(field: string, message: string): AppError {
  return new AppError('VALIDACION', { errors: [{ field, code: 'NO_VALIDO', message }] });
}

/**
 * Extras de una suscripción o de un evento (HU-M510). Solo suman, y los da una persona de Pasitos.
 * Bloquea en el orden de siempre: el evento, el candado y la organización.
 */
export class ExtrasService {
  private readonly bitacora = new BitacoraService();
  private readonly condiciones: CondicionesService;

  constructor(
    private readonly sistema: Db,
    private readonly correos: CorreosService,
    private readonly reloj: Reloj,
    private readonly publicUrl: string,
  ) {
    this.condiciones = new CondicionesService(reloj);
  }

  /** Lo que ya tiene y a quién se le puede dar, con lo que vale hoy para mostrar cómo queda. */
  async list(organizacionId: string) {
    return this.sistema.transaction(async (tx) => {
      const [organizacion] = await tx
        .select({ id: organizaciones.id })
        .from(organizaciones)
        .where(eq(organizaciones.id, organizacionId));
      if (!organizacion) throw new AppError('NO_ENCONTRADO');
      const filas = await tx
        .select({ extra: suscripcionExtras, evento: eventos.nombre, creadoPor: usuarios.nombre })
        .from(suscripcionExtras)
        .leftJoin(eventos, eq(eventos.id, suscripcionExtras.eventoId))
        .leftJoin(usuarios, eq(usuarios.id, suscripcionExtras.creadoPor))
        .where(eq(suscripcionExtras.organizacionId, organizacionId))
        .orderBy(desc(suscripcionExtras.createdAt), desc(suscripcionExtras.id));
      const pagos = await listPagos(tx, eq(pagosSuscripcion.organizacionId, organizacionId));
      const sinGastar = await this.listSinGastar(tx, organizacionId);
      const lista = await this.condiciones.listSuscripciones(tx, organizacionId);
      const suyos = await tx
        .select()
        .from(eventos)
        .where(and(eq(eventos.organizacionId, organizacionId), eq(eventos.tipo, 'real')))
        .orderBy(sql`${eventos.estado} = 'cerrado'`, desc(eventos.inicioAt))
        .limit(EVENTOS_MAXIMO);
      const deEventos = [];
      for (const evento of suyos) {
        const condiciones = await this.condiciones.findDeEvento(tx, evento);
        // Uno de antes de los planes no tiene límites: no hay nada que sumarle.
        if (!condiciones) continue;
        deEventos.push({
          tipo: 'evento' as const,
          id: evento.id,
          nombre: evento.nombre,
          estado: evento.estado,
          finAt: evento.finAt,
          condiciones,
        });
      }
      return {
        items: filas.map(({ extra, evento, creadoPor }) => {
          const susPagos = getPagosDe(pagos, { extraId: extra.id });
          const suya = lista.find((s) => s.suscripcion.id === extra.suscripcionId);
          return {
            id: extra.id,
            suscripcionId: extra.suscripcionId,
            suscripcion: { plan: suya?.plan.nombre ?? '', finAt: suya?.suscripcion.finAt ?? null },
            evento: extra.eventoId ? { id: extra.eventoId, nombre: evento } : null,
            tipo: extra.tipo as ExtraPlan['tipo'],
            condicion: extra.condicion,
            cantidad: extra.cantidad,
            /** Solo en los eventos: cuántos quedan. */
            sinGastar: sinGastar.get(extra.id) ?? null,
            accesoDias: extra.accesoDias,
            accesoHasta: extra.accesoHasta,
            precioAcordado: extra.precioAcordado,
            moneda: extra.moneda,
            motivo: extra.motivo,
            creadoPor,
            createdAt: extra.createdAt,
            anuladoAt: extra.anuladoAt,
            pagos: susPagos,
            saldo: getSaldoDe(extra, susPagos),
          };
        }),
        destinos: [
          ...lista
            .filter((s) => isSuscripcionActiva(s.estado) || s.estado === 'programada')
            .map((s) => ({
              tipo: 'suscripcion' as const,
              id: s.suscripcion.id,
              nombre: s.plan.nombre,
              estado: s.estado as string,
              finAt: s.suscripcion.finAt,
              condiciones: s.condiciones,
            })),
          ...deEventos,
        ],
        pagination: { nextCursor: null },
      };
    });
  }

  async create(
    actor: Actor,
    organizacionId: string,
    datos: DatosExtra,
    pedido: Pedido,
  ): Promise<{ id: string }> {
    return this.sistema.transaction((tx) =>
      runIdempotente(tx, `usuario:${actor.id}`, pedido, async () => {
        const evento = datos.eventoId ? await this.lockEvento(tx, datos.eventoId) : null;
        const organizacion = await lockOrganizacion(tx, organizacionId);
        if (evento && evento.organizacionId !== organizacionId) {
          throw new AppError('NO_ENCONTRADO');
        }
        const suscripcionId = evento
          ? await this.checkEvento(tx, evento, datos)
          : await this.checkSuscripcion(tx, organizacionId, datos);
        return this.insert(tx, actor, organizacion, datos, suscripcionId, evento);
      }),
    );
  }

  /** Para una suscripción recién asignada, con la organización bloqueada y sin otro correo. */
  async createEnTx(
    tx: Tx,
    actor: Actor,
    organizacion: OrganizacionBloqueada,
    datos: DatosExtra,
  ): Promise<void> {
    const suscripcionId = await this.checkSuscripcion(tx, organizacion.id, datos);
    await this.insert(tx, actor, organizacion, datos, suscripcionId, null, false);
  }

  private async insert(
    tx: Tx,
    actor: Actor,
    organizacion: OrganizacionBloqueada,
    datos: DatosExtra,
    suscripcionId: string,
    evento: Evento | null,
    avisar = true,
  ): Promise<{ id: string }> {
    const extra: typeof suscripcionExtras.$inferInsert = {
      id: uuidv7(),
      organizacionId: organizacion.id,
      suscripcionId,
      eventoId: datos.eventoId,
      tipo: datos.tipo,
      condicion: datos.tipo === 'eventos' ? null : datos.condicion,
      cantidad: datos.tipo === 'modulo' ? null : datos.cantidad,
      precioAcordado: datos.precioAcordado,
      moneda: datos.moneda,
      accesoDias: datos.tipo === 'modulo' ? datos.accesoDias : null,
      accesoHasta: datos.tipo === 'modulo' ? datos.accesoHasta : null,
      motivo: datos.motivo,
      creadoPor: actor.id,
      createdAt: this.reloj.now(),
    };
    const [creado] = await tx.insert(suscripcionExtras).values(extra).returning();
    if (!creado) throw new AppError('ERROR_INTERNO');
    if (evento && creado.condicion === 'asistentesPorEvento') {
      // El aviso del 100 % vuelve a contar, con el máximo nuevo.
      await tx
        .update(eventoCondiciones)
        .set({ avisoAsistentesAt: null })
        .where(eq(eventoCondiciones.eventoId, evento.id));
    }
    await this.record(tx, actor, 'extra.create', organizacion, creado, null, {
      ...describe(creado, evento?.nombre ?? null),
      motivo: datos.motivo,
    });
    if (avisar) await this.notify(tx, organizacion, creado, evento?.nombre ?? null);
    return { id: creado.id };
  }

  /** Solo si no se usó. Se anula y se mira cómo queda: si algo pasa de lo permitido, se deshace. */
  async annul(actor: Actor, id: string, motivo: string): Promise<void> {
    await this.sistema.transaction(async (tx) => {
      const previo = await this.find(tx, id);
      const evento = previo.eventoId ? await this.lockEvento(tx, previo.eventoId, false) : null;
      const organizacion = await lockOrganizacion(tx, previo.organizacionId);
      const extra = await this.find(tx, id);
      if (extra.anuladoAt) return;
      const pagos = await listPagos(tx, eq(pagosSuscripcion.extraId, id));
      if (getSaldoDe(extra, pagos).pagado.some((p) => toCentavos(p.monto) > 0)) {
        throw new AppError('EXTRA_CON_PAGOS');
      }
      await tx
        .update(suscripcionExtras)
        .set({ anuladoAt: this.reloj.now() })
        .where(eq(suscripcionExtras.id, id));
      await this.checkSinUso(tx, extra, evento);
      await this.record(
        tx,
        actor,
        'extra.annul',
        organizacion,
        extra,
        describe(extra, evento?.nombre ?? null),
        { motivo },
      );
    });
  }

  /** Un evento extra sin gastar, a otra suscripción de la misma organización (HU-M510 §2). */
  async pass(
    actor: Actor,
    id: string,
    suscripcionId: string,
    pedido: Pedido,
  ): Promise<{ id: string }> {
    return this.sistema.transaction((tx) =>
      runIdempotente(
        tx,
        `usuario:${actor.id}`,
        pedido,
        async () => {
          const { organizacionId } = await this.find(tx, id);
          const organizacion = await lockOrganizacion(tx, organizacionId);
          return { id: await this.passEnTx(tx, actor, organizacion, id, suscripcionId) };
        },
        200,
      ),
    );
  }

  /**
   * Los extras elegidos al renovar o cambiar de plan, con la organización ya bloqueada: los eventos
   * se **pasan**, porque copiarlos permitiría usarlos dos veces; lo demás se **copia**, sin precio.
   */
  async carryEnTx(
    tx: Tx,
    actor: Actor,
    organizacion: OrganizacionBloqueada,
    ids: readonly string[],
    desdeId: string,
    haciaId: string,
  ): Promise<void> {
    if (ids.length === 0) return;
    const elegidos = await tx
      .select()
      .from(suscripcionExtras)
      .where(
        and(
          inArray(suscripcionExtras.id, [...ids]),
          eq(suscripcionExtras.suscripcionId, desdeId),
          isNull(suscripcionExtras.eventoId),
          isNull(suscripcionExtras.anuladoAt),
        ),
      )
      .orderBy(asc(suscripcionExtras.createdAt), asc(suscripcionExtras.id));
    if (elegidos.length !== new Set(ids).size) {
      throw errorCampo('extras', 'Alguno de esos extras ya no está. Actualiza la página.');
    }
    for (const extra of elegidos) {
      if (extra.tipo === 'eventos') {
        await this.passEnTx(tx, actor, organizacion, extra.id, haciaId);
        continue;
      }
      const [copia] = await tx
        .insert(suscripcionExtras)
        .values({
          ...extra,
          id: uuidv7(),
          suscripcionId: haciaId,
          precioAcordado: null,
          moneda: null,
          creadoPor: actor.id,
          createdAt: this.reloj.now(),
        })
        .returning();
      if (!copia) throw new AppError('ERROR_INTERNO');
      await this.record(tx, actor, 'extra.create', organizacion, copia, null, {
        ...describe(copia, null),
        copiadoDe: desdeId,
      });
    }
  }

  private async passEnTx(
    tx: Tx,
    actor: Actor,
    organizacion: OrganizacionBloqueada,
    id: string,
    suscripcionId: string,
  ): Promise<string> {
    const extra = await this.find(tx, id);
    if (extra.tipo !== 'eventos' || extra.anuladoAt) {
      throw errorCampo('extras', 'Solo se pasan los eventos extra que siguen vigentes.');
    }
    const [destino] = await tx
      .select()
      .from(suscripciones)
      .where(
        and(eq(suscripciones.id, suscripcionId), eq(suscripciones.organizacionId, organizacion.id)),
      );
    if (!destino) throw new AppError('NO_ENCONTRADO');
    const estado = getEstadoSuscripcion(destino, this.reloj.now());
    if (!isSuscripcionActiva(estado) && estado !== 'programada') {
      throw new AppError('SUSCRIPCION_ESTADO_NO_PERMITIDO', { meta: { estado } });
    }
    if (destino.id === extra.suscripcionId) {
      throw errorCampo('suscripcionId', 'El extra ya está en esa suscripción.');
    }
    const total = extra.cantidad ?? 0;
    const quedan = (await this.listSinGastar(tx, organizacion.id)).get(id) ?? 0;
    if (quedan === 0) throw new AppError('EXTRA_EN_USO');
    let pasado = id;
    if (quedan === total) {
      // Entero, con su precio, su saldo y sus pagos: no se cobra otra vez.
      await tx.update(suscripcionExtras).set({ suscripcionId }).where(eq(suscripcionExtras.id, id));
    } else {
      // El original queda en lo gastado, con su precio; lo que resta va aparte y sin precio.
      pasado = uuidv7();
      await tx
        .update(suscripcionExtras)
        .set({ cantidad: total - quedan })
        .where(eq(suscripcionExtras.id, id));
      await tx.insert(suscripcionExtras).values({
        ...extra,
        id: pasado,
        suscripcionId,
        cantidad: quedan,
        precioAcordado: null,
        moneda: null,
      });
    }
    await this.record(
      tx,
      actor,
      'extra.pass',
      organizacion,
      { ...extra, id: pasado },
      { suscripcion: extra.suscripcionId },
      { suscripcion: suscripcionId, extra: getTextoExtra({ ...toExtra(extra), cantidad: quedan }) },
    );
    return pasado;
  }

  /** Cuántos quedan de cada extra de eventos: en cada suscripción se gastan primero los más viejos. */
  private async listSinGastar(tx: Tx, organizacionId: string): Promise<Map<string, number>> {
    const extras = await tx
      .select()
      .from(suscripcionExtras)
      .where(
        and(
          eq(suscripcionExtras.organizacionId, organizacionId),
          eq(suscripcionExtras.tipo, 'eventos'),
          isNull(suscripcionExtras.anuladoAt),
        ),
      )
      .orderBy(asc(suscripcionExtras.createdAt), asc(suscripcionExtras.id));
    const gastados = await this.condiciones.listConsumidos(tx, organizacionId);
    return new Map(
      [...new Set(extras.map((e) => e.suscripcionId))].flatMap((suscripcionId) => [
        ...getEventosSinGastar(
          extras.filter((e) => e.suscripcionId === suscripcionId),
          gastados.filter((g) => g.conExtra && g.suscripcionId === suscripcionId).length,
        ),
      ]),
    );
  }

  // ── A quién se le da ───────────────────────────────────────────────────────

  private async checkSuscripcion(
    tx: Tx,
    organizacionId: string,
    datos: DatosExtra,
  ): Promise<string> {
    const lista = await this.condiciones.listSuscripciones(tx, organizacionId);
    const resuelta = lista.find((s) => s.suscripcion.id === datos.suscripcionId);
    if (!resuelta) throw new AppError('NO_ENCONTRADO');
    const { estado, condiciones } = resuelta;
    if (!isSuscripcionActiva(estado) && estado !== 'programada') {
      throw new AppError('SUSCRIPCION_ESTADO_NO_PERMITIDO', { meta: { estado } });
    }
    if (datos.tipo === 'eventos' && condiciones.eventos.cantidad === null) {
      throw errorCampo('tipo', 'Su plan ya tiene eventos sin límite.');
    }
    if (datos.tipo === 'limite') checkSuma(datos.condicion, datos.cantidad, condiciones);
    if (datos.tipo === 'modulo' && condiciones.modulos.includes(datos.condicion)) {
      throw errorCampo('condicion', 'Ya tiene ese módulo.');
    }
    return resuelta.suscripcion.id;
  }

  /** Devuelve la suscripción a la que se anota: la que lo publicó o, en borrador, la que lo cubre. */
  private async checkEvento(tx: Tx, evento: Evento, datos: DatosExtra): Promise<string> {
    if (evento.tipo !== 'real') {
      throw errorCampo('eventoId', 'Un evento de prueba o demo no tiene límites.');
    }
    if (evento.estado === 'cerrado' && datos.tipo !== 'modulo') {
      throw errorCampo('eventoId', 'El evento ya cerró: solo se le puede dar un módulo.');
    }
    const condiciones = await this.condiciones.getDeEvento(tx, evento, true);
    if (!condiciones) {
      throw errorCampo('eventoId', 'Este evento no tiene límites.');
    }
    if (datos.tipo === 'limite') checkSuma(datos.condicion, datos.cantidad, condiciones);
    if (datos.tipo === 'modulo') {
      if (datos.accesoHasta && getFinHasta(datos.accesoHasta) <= this.reloj.now()) {
        throw errorCampo('accesoHasta', 'Esa fecha ya pasó.');
      }
      const propios = await tx
        .select()
        .from(suscripcionExtras)
        .where(
          and(
            eq(suscripcionExtras.eventoId, evento.id),
            eq(suscripcionExtras.condicion, datos.condicion),
            isNull(suscripcionExtras.anuladoAt),
          ),
        );
      // Con un plazo se puede dar más tiempo; sin límite, no hay nada que sumar.
      const sinLimite = propios.some((e) => e.accesoDias === null && e.accesoHasta === null);
      if (condiciones.modulos.includes(datos.condicion) && (propios.length === 0 || sinLimite)) {
        throw errorCampo('condicion', 'Este evento ya tiene ese módulo, sin límite de tiempo.');
      }
    }
    if (evento.estado !== 'borrador') {
      const [guardada] = await tx
        .select({ suscripcionId: eventoCondiciones.suscripcionId })
        .from(eventoCondiciones)
        .where(eq(eventoCondiciones.eventoId, evento.id));
      if (guardada) return guardada.suscripcionId;
    }
    const lista = await this.condiciones.listSuscripciones(tx, evento.organizacionId);
    return this.condiciones.getDeFecha(lista, evento.inicioAt, true).suscripcion.id;
  }

  // ── Si se usó ──────────────────────────────────────────────────────────────

  /** Con el extra ya anulado en esta transacción: lo que quede por encima es que se estaba usando. */
  private async checkSinUso(tx: Tx, extra: Extra, evento: Evento | null): Promise<void> {
    if (extra.tipo === 'eventos') {
      const lista = await this.condiciones.listSuscripciones(tx, extra.organizacionId);
      const quedan = lista.find((s) => s.suscripcion.id === extra.suscripcionId)?.eventosExtra ?? 0;
      const gastados = (await this.condiciones.listConsumidos(tx, extra.organizacionId)).filter(
        (c) => c.conExtra && c.suscripcionId === extra.suscripcionId,
      );
      if (gastados.length > quedan) throw new AppError('EXTRA_EN_USO');
      return;
    }
    if (extra.tipo === 'modulo') {
      if (evento?.estado === 'cerrado') {
        throw new AppError('EXTRA_EN_USO', {
          detail: 'El evento ya cerró y su reporte se pudo compartir.',
        });
      }
      return;
    }
    // De la suscripción, cuentan sus borradores: los publicados tienen su copia.
    const condicion = extra.condicion as CondicionExtra;
    const revisar = evento
      ? [evento]
      : await tx
          .select()
          .from(eventos)
          .where(
            and(
              eq(eventos.organizacionId, extra.organizacionId),
              eq(eventos.tipo, 'real'),
              eq(eventos.estado, 'borrador'),
            ),
          );
    if (condicion === 'borradores') {
      const lista = await this.condiciones.listSuscripciones(tx, extra.organizacionId);
      const maximo = lista.find((s) => s.suscripcion.id === extra.suscripcionId)?.condiciones
        .borradores;
      if (typeof maximo === 'number' && revisar.length > maximo) throw new AppError('EXTRA_EN_USO');
      return;
    }
    for (const suyo of revisar) {
      const maximo = (await this.condiciones.findDeEvento(tx, suyo))?.[condicion] ?? null;
      if (maximo !== null && (await this.getUso(tx, suyo, condicion)) > maximo) {
        throw new AppError('EXTRA_EN_USO', {
          detail: `Ese extra ya se está usando en «${suyo.nombre}».`,
        });
      }
    }
  }

  private async getUso(
    tx: Tx,
    evento: Evento,
    condicion: Exclude<CondicionExtra, 'borradores'>,
  ): Promise<number> {
    if (condicion === DURACION) {
      return getDuracionHoras(evento.inicioAt, evento.finAt, evento.iniciadoAt);
    }
    if (condicion === 'asistentesPorEvento') {
      return tx.$count(
        asistentes,
        and(
          eq(asistentes.eventoId, evento.id),
          eq(asistentes.estado, 'presente'),
          isNull(asistentes.sacadoAt),
        ),
      );
    }
    return (await this.condiciones.getUso(tx, evento.id))[condicion satisfies LimiteEvento];
  }

  // ── Lo común ───────────────────────────────────────────────────────────────

  private async lockEvento(tx: Tx, id: string): Promise<Evento>;
  private async lockEvento(tx: Tx, id: string, exigir: false): Promise<Evento | null>;
  private async lockEvento(tx: Tx, id: string, exigir = true): Promise<Evento | null> {
    const [evento] = await tx.select().from(eventos).where(eq(eventos.id, id)).for('update');
    if (!evento && exigir) throw new AppError('NO_ENCONTRADO');
    return evento ?? null;
  }

  private async find(tx: Tx, id: string): Promise<Extra> {
    const [extra] = await tx.select().from(suscripcionExtras).where(eq(suscripcionExtras.id, id));
    if (!extra) throw new AppError('NO_ENCONTRADO');
    return extra;
  }

  private async notify(
    tx: Tx,
    organizacion: OrganizacionBloqueada,
    extra: Extra,
    evento: string | null,
  ): Promise<void> {
    const conPlazo = extra.accesoDias !== null || extra.accesoHasta !== null;
    for (const { nombre, email } of await listDuenos(tx, organizacion.id)) {
      await this.correos.enqueue(tx, {
        tipo: 'extra_sumado',
        destinatario: email,
        refId: extra.id,
        datos: {
          nombre,
          organizacion: organizacion.nombre,
          extra: getTextoExtra(toExtra(extra)),
          destino: evento ? `tu evento «${evento}»` : 'tu plan',
          ...(conPlazo ? { detalle: `Acceso: ${getTextoAcceso(extra).toLowerCase()}.` } : {}),
          enlace: `${this.publicUrl}/admin/plan?organizacion=${organizacion.id}`,
        },
      });
    }
  }

  private record(
    tx: Tx,
    actor: Actor,
    accion: 'extra.create' | 'extra.annul' | 'extra.pass',
    organizacion: OrganizacionBloqueada,
    extra: Extra,
    antes: Record<string, unknown> | null,
    despues: Record<string, unknown>,
  ) {
    return this.bitacora.record(tx, {
      actor,
      accion,
      organizacionId: null,
      eventoId: null,
      objeto: { tipo: 'extra', id: extra.id, nombre: organizacion.nombre },
      ...(antes ? { antes } : {}),
      despues,
    });
  }
}

function toExtra(extra: Extra): ExtraPlan {
  return { ...extra, tipo: extra.tipo as ExtraPlan['tipo'] };
}

/** Un extra en palabras, para la bitácora de la consola. */
function describe(extra: Extra, evento: string | null): Record<string, unknown> {
  return {
    extra: getTextoExtra(toExtra(extra)),
    suscripcion: extra.suscripcionId,
    ...(extra.eventoId ? { evento: evento ?? extra.eventoId } : {}),
    ...(extra.tipo === 'modulo' && extra.eventoId ? { acceso: getTextoAcceso(extra) } : {}),
    ...(extra.precioAcordado === null
      ? {}
      : { precio: `${extra.moneda ?? ''} ${extra.precioAcordado}` }),
  };
}

/** Sobre *sin límite* no suma nada, y la duración nunca pasa del tope del sistema. */
function checkSuma(condicion: CondicionExtra, cantidad: number, condiciones: Condiciones): void {
  const actual = condiciones[condicion];
  if (actual === null) {
    throw errorCampo('condicion', 'Ya no tiene límite.');
  }
  if (condicion === DURACION && actual + cantidad > DURACION_MAXIMA_HORAS) {
    const caben = DURACION_MAXIMA_HORAS - actual;
    throw errorCampo(
      'cantidad',
      caben === 0
        ? 'Ya tiene el máximo: 7 días.'
        : `Un evento dura como mucho 7 días: puedes sumar hasta ${String(caben)} horas.`,
    );
  }
}
