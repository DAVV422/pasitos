import { randomBytes } from 'node:crypto';
import { ne, and, count, eq, gt, isNotNull, isNull, sql } from 'drizzle-orm';
import {
  archivos,
  asistentes,
  desbloqueos,
  eventos,
  getEstadosModulos,
  intentosCuestionario,
  miembrosOrganizacion,
  organizaciones,
  outbox,
  mesas,
  pantallas,
  premios,
  retoResponsables,
  retos,
  suscripcionExtras,
  withOrganizacion,
  type Db,
  type Tx,
} from '@pasitos/db';
import {
  NOMBRE_RETO_VERIFICACION_CI,
  PUNTOS_VERIFICACION_CI,
  TOPE_VERIFICACION_CI,
  AppError,
  canDo,
  getAperturaDesde,
  getInicioMaximo,
  getTextoExtra,
  LIMITES_EVENTO,
  MODULOS_PLAN,
  type Condiciones,
  type ExtraPlan,
  type LimitesEvento,
  type ModuloPlan,
  type RolContexto,
  type UsoEvento,
} from '@pasitos/dominio';
import {
  buildListaChequeo,
  CAMPOS_REGLAS,
  canTransicion,
  DURACION_MAXIMA_EVENTO_MS,
  type esquemaEditarEvento,
  TRANSICIONES_EVENTO,
  type TransicionEvento,
} from '@pasitos/dominio/esquemas';
import { uuidv7 } from 'uuidv7';
import type { z } from 'zod';
import type { ContextoEvento } from '../../common/permisos/marcas';
import { formatFechaHora } from '../auth/auth.service';
import type { ContextoSesion, Reloj } from '../auth/sesiones.service';
import { toActor } from '../bitacora/actores';
import { BitacoraService, diff } from '../bitacora/bitacora.service';
import { listAdministradores, type CorreosService } from '@pasitos/correos';
import type { ArchivosService } from '../archivos/archivos.service';
import { CondicionesService } from '../planes/condiciones.service';
import { toSlug } from '../plataforma/slug';

/** Cerrar tiene su propio servicio (HU-401: `CierreService`). */
type TransicionGenerica = Exclude<TransicionEvento, 'cerrar'>;

export interface DatosCrearEvento {
  readonly nombre: string;
  readonly inicioAt: string;
  readonly finAt: string;
  readonly zonaHoraria: string;
}

const ACCION_POR_TRANSICION = {
  publicar: 'evento.publish',
  abrir: 'evento.open',
  pausar: 'evento.pause',
  reanudar: 'evento.resume',
} as const;

/** HU-M517: Pasitos pausa o cierra el evento de un cliente, con un motivo que lee el dueño. */
export interface IntervencionPasitos {
  readonly motivo: string;
  /** El correo al dueño, en la misma transacción. */
  readonly notify: (
    tx: Tx,
    evento: { readonly id: string; readonly nombre: string },
  ) => Promise<void>;
}

/** Lo que el trabajador hace con cada transición (HU-205 §4): `outbox` en la misma transacción. */
const OUTBOX_POR_TRANSICION: Partial<Record<TransicionEvento, string>> = {
  publicar: 'evento.publicado',
  // El aviso en vivo (T-301): la app pasa a "en curso" sin recargar.
  abrir: 'evento.abierto',
  pausar: 'evento.pausado',
  reanudar: 'evento.reanudado',
};

export type DatosEditarEvento = z.infer<typeof esquemaEditarEvento>;

function errorCampo(field: string, message: string): AppError {
  return new AppError('VALIDACION', { errors: [{ field, code: 'NO_VALIDO', message }] });
}

function isSlugRepetido(error: unknown): boolean {
  const causa = (error as { cause?: { code?: string; constraint?: string } }).cause ?? error;
  const { code, constraint } = causa as { code?: string; constraint?: string };
  return code === '23505' && (constraint ?? '').includes('slug');
}

/**
 * Crear el evento y moverlo entre estados (HU-205). Todo con `withOrganizacion()` y RLS; cada
 * cambio deja su bitácora en la misma transacción.
 */
export class EventosService {
  private readonly bitacora = new BitacoraService();
  private readonly condiciones: CondicionesService;

  constructor(
    private readonly db: Db,
    private readonly reloj: Reloj,
    private readonly red: 'local' | 'testnet',
    private readonly archivos: ArchivosService,
    private readonly correos: CorreosService,
    private readonly publicUrl: string,
  ) {
    this.condiciones = new CondicionesService(reloj);
  }

  /** Solo el dueño de la organización; una organización suspendida no crea eventos. */
  async create(sesion: ContextoSesion, organizacionId: string, datos: DatosCrearEvento) {
    const [organizacion] = await this.db
      .select({ estado: organizaciones.estado, esDemo: organizaciones.esDemo })
      .from(organizaciones)
      .where(eq(organizaciones.id, organizacionId));
    return withOrganizacion(this.db, organizacionId, async (tx) => {
      const [dueno] = await tx
        .select({ id: miembrosOrganizacion.id })
        .from(miembrosOrganizacion)
        .where(
          and(
            eq(miembrosOrganizacion.usuarioId, sesion.usuario.id),
            eq(miembrosOrganizacion.estado, 'activo'),
            eq(miembrosOrganizacion.rol, 'dueno'),
          ),
        );
      // Sin ser dueña: 404 (no se revela la organización).
      if (!organizacion || !dueno) {
        throw new AppError('NO_ENCONTRADO');
      }
      if (organizacion.estado === 'suspendida') {
        throw new AppError('SIN_PERMISO', { meta: { motivo: 'organizacion_suspendida' } });
      }
      const fechas = { inicioAt: new Date(datos.inicioAt), finAt: new Date(datos.finAt) };
      if (!organizacion.esDemo) {
        await this.condiciones.checkBorradorNuevo(tx, organizacionId, fechas);
      }
      const id = uuidv7();
      const slug = await this.insertConSlugLibre(tx, toSlug(datos.nombre), {
        id,
        organizacionId,
        nombre: datos.nombre,
        tipo: organizacion.esDemo ? 'demo' : 'real',
        ...fechas,
        zonaHoraria: datos.zonaHoraria,
      });
      await this.bitacora.record(tx, {
        actor: {
          tipo: 'usuario',
          id: sesion.usuario.id,
          nombre: sesion.usuario.nombre,
          rol: 'dueno',
          dispositivo: sesion.dispositivo,
        },
        accion: 'evento.create',
        organizacionId,
        eventoId: id,
        objeto: { tipo: 'evento', id, nombre: datos.nombre },
        despues: { nombre: datos.nombre, inicioAt: datos.inicioAt, finAt: datos.finAt },
      });
      return { id, slug };
    });
  }

  async get(contexto: ContextoEvento) {
    return withOrganizacion(this.db, contexto.organizacionId, async (tx) => {
      const evento = await this.getFila(tx, contexto.eventoId);
      const contadores = await this.getContadores(tx, contexto.eventoId);
      return {
        ...this.toEvento(evento, contexto.rol, contadores, contexto.sponsorAlcance),
        miDaRetos: await this.hasRetosParaDar(tx, contexto),
        ...(await this.getPlan(tx, evento, contexto)),
      };
    });
  }

  /** `null`: todos. Al cerrar, cuenta también hasta cuándo duran. */
  private async listModulos(
    tx: Tx,
    evento: typeof eventos.$inferSelect,
    condiciones: Condiciones | null,
  ): Promise<readonly ModuloPlan[] | null> {
    if (evento.estado !== 'cerrado') return condiciones?.modulos ?? null;
    const estados = await getEstadosModulos(tx, evento, this.reloj.now());
    return MODULOS_PLAN.filter((m) => estados[m].estado === 'vigente');
  }

  /** Los límites y lo usado, para el dueño y el coorganizador: sin fechas ni montos (HU-M508 §4). */
  private async getPlan(tx: Tx, evento: typeof eventos.$inferSelect, contexto: ContextoEvento) {
    if (!canDo(contexto.rol, 'evento.update')) {
      return {
        limites: null,
        uso: null,
        modulos: null,
        personasConInvitacion: null,
        suscripcion: null,
      };
    }
    const condiciones = await this.condiciones.findDeEvento(tx, evento);
    const limites = Object.fromEntries(
      ([...LIMITES_EVENTO, 'asistentesPorEvento'] as const).map((limite) => [
        limite,
        condiciones?.[limite] ?? null,
      ]),
    ) as LimitesEvento;
    const uso: UsoEvento = {
      ...(await this.condiciones.getUso(tx, evento.id)),
      asistentesPorEvento: await tx.$count(
        asistentes,
        and(
          eq(asistentes.eventoId, evento.id),
          eq(asistentes.estado, 'presente'),
          isNull(asistentes.sacadoAt),
        ),
      ),
    };
    return {
      limites,
      uso,
      // HU-M513 §6: sin el de sponsors, no se ofrece un financiador de una sola organización.
      modulos: await this.listModulos(tx, evento, condiciones),
      // La franja del vencimiento (HU-M511 §4).
      suscripcion: await this.condiciones.getFranjaDeEvento(tx, evento, contexto.rol === 'dueno'),
      personasConInvitacion:
        contexto.rol === 'dueno' && evento.estado === 'borrador'
          ? await this.countConInvitacion(tx, evento.id)
          : null,
    };
  }

  /**
   * Borra un borrador con todo lo que tiene (HU-M506 §1). No se recupera: pide su nombre. Uno
   * publicado se cierra. La bitácora conserva quién lo borró.
   */
  async remove(contexto: ContextoEvento, confirmacion: string): Promise<void> {
    if (contexto.rol !== 'dueno') {
      throw new AppError('SIN_PERMISO');
    }
    const pendientes = await withOrganizacion(this.db, contexto.organizacionId, async (tx) => {
      const [evento] = await tx
        .select()
        .from(eventos)
        .where(eq(eventos.id, contexto.eventoId))
        .for('update');
      if (!evento) {
        throw new AppError('NO_ENCONTRADO');
      }
      if (evento.estado !== 'borrador') {
        throw new AppError('TRANSICION_NO_PERMITIDA', {
          detail: 'Solo se borra un borrador. Un evento publicado se termina con «Cerrar».',
          meta: { estado: evento.estado },
        });
      }
      if (confirmacion.trim() !== evento.nombre) {
        throw errorCampo('confirmacion', 'Escribe el nombre del evento, tal como está.');
      }
      const suyos = await tx
        .select({ id: archivos.id })
        .from(archivos)
        .where(eq(archivos.eventoId, evento.id));
      await this.bitacora.record(tx, {
        actor: toActor(contexto),
        accion: 'evento.delete',
        organizacionId: evento.organizacionId,
        eventoId: evento.id,
        objeto: { tipo: 'evento', id: evento.id, nombre: evento.nombre },
        antes: { inicioAt: evento.inicioAt, finAt: evento.finAt },
      });
      await this.notifyExtrasCobrados(tx, evento);
      await tx.execute(sql`select borrar_borrador(${evento.id})`);
      return suyos.map((a) => a.id);
    });
    await this.archivos.deleteCarpeta(contexto, pendientes);
  }

  /** Los extras del borrador se anulan con él. Si uno se cobró, Pasitos lo reasigna o lo devuelve. */
  private async notifyExtrasCobrados(tx: Tx, evento: typeof eventos.$inferSelect): Promise<void> {
    const cobrados = await tx
      .select()
      .from(suscripcionExtras)
      .where(
        and(
          eq(suscripcionExtras.eventoId, evento.id),
          isNull(suscripcionExtras.anuladoAt),
          gt(suscripcionExtras.precioAcordado, '0'),
        ),
      );
    if (cobrados.length === 0) return;
    const [organizacion] = await tx
      .select({ nombre: organizaciones.nombre })
      .from(organizaciones)
      .where(eq(organizaciones.id, evento.organizacionId));
    const extra = cobrados.map((e) => getTextoExtra(e as ExtraPlan)).join(', ');
    for (const { email } of await listAdministradores(tx)) {
      await this.correos.enqueue(tx, {
        tipo: 'extra_de_borrador_borrado',
        destinatario: email,
        refId: evento.organizacionId,
        datos: {
          organizacion: organizacion?.nombre ?? '',
          evento: evento.nombre,
          extra,
          enlace: `${this.publicUrl}/plataforma/organizaciones/${evento.organizacionId}`,
        },
      });
    }
  }

  /** Cuántas personas ya recibieron su correo: si se borra, su enlace deja de servir. */
  private async countConInvitacion(tx: Tx, eventoId: string): Promise<number> {
    const { rows } = await tx.execute<{ total: number }>(sql`
      select count(distinct i.asistente_id)::int as total
        from envios_correo e join invitaciones i on i.id = e.ref_id
       where i.evento_id = ${eventoId} and e.tipo = 'invitacion_evento' and e.estado = 'enviado'`);
    return rows[0]?.total ?? 0;
  }

  /** HU-415: si ve *Dar un reto* (D y C, o responsable de algún reto otorgado). */
  private async hasRetosParaDar(tx: Tx, contexto: ContextoEvento): Promise<boolean> {
    if (canDo(contexto.rol, 'puntos.ajustar')) return true;
    if (!contexto.miembroId || contexto.sponsorAlcance) return false;
    const [fila] = await tx
      .select({ total: count() })
      .from(retoResponsables)
      .innerJoin(retos, eq(retos.id, retoResponsables.retoId))
      .where(
        and(
          eq(retoResponsables.miembroId, contexto.miembroId),
          eq(retos.eventoId, contexto.eventoId),
          eq(retos.tipo, 'otorgado'),
        ),
      );
    return (fila?.total ?? 0) > 0;
  }

  /**
   * `PATCH /eventos/:eventoId` (HU-206 §1). El slug, solo en borrador y privado; con el evento
   * publicado, el inicio no pasa a antes de ahora. Las imágenes, aprobadas y del propósito correcto.
   * La bitácora guarda solo lo que cambió.
   */
  async update(contexto: ContextoEvento, datos: DatosEditarEvento) {
    const imagenes = [
      ['logoArchivoId', 'logo_evento'],
      ['portadaArchivoId', 'portada'],
      ['planoArchivoId', 'plano'],
    ] as const;
    for (const [campo, proposito] of imagenes) {
      const id = datos[campo];
      if (typeof id === 'string') {
        await this.archivos.checkUsable(contexto, id, proposito, campo);
      }
    }
    const resultado = await withOrganizacion(this.db, contexto.organizacionId, async (tx) => {
      const [actual] = await tx
        .select()
        .from(eventos)
        .where(eq(eventos.id, contexto.eventoId))
        .for('update');
      if (!actual) {
        throw new AppError('NO_ENCONTRADO');
      }
      if (datos.slug !== undefined && datos.slug !== actual.slug) {
        if (actual.estado !== 'borrador' || actual.visibilidad !== 'privado') {
          throw errorCampo('slug', 'El enlace solo se cambia con el evento en borrador y privado.');
        }
      }
      const inicio = datos.inicioAt ? new Date(datos.inicioAt) : actual.inicioAt;
      const fin = datos.finAt ? new Date(datos.finAt) : actual.finAt;
      if (!(fin > inicio)) {
        throw errorCampo('finAt', 'El fin tiene que ser después del inicio.');
      }
      if (fin.getTime() - inicio.getTime() > DURACION_MAXIMA_EVENTO_MS) {
        throw errorCampo('finAt', 'Un evento dura como mucho 7 días.');
      }
      const movioElInicio =
        datos.inicioAt !== undefined && inicio.getTime() !== actual.inicioAt.getTime();
      if (actual.estado !== 'borrador' && movioElInicio && inicio < this.reloj.now()) {
        throw errorCampo(
          'inicioAt',
          'Con el evento publicado, el inicio no puede quedar en el pasado.',
        );
      }
      if (movioElInicio && actual.iniciadoAt && actual.tipo === 'real') {
        const maximo = getInicioMaximo(actual.iniciadoAt);
        if (inicio > maximo) {
          const { hora } = formatFechaHora(maximo);
          throw errorCampo(
            'inicioAt',
            `El evento ya se abrió: el inicio puede ser hasta las ${hora}.`,
          );
        }
      }
      if (datos.inicioAt !== undefined || datos.finAt !== undefined) {
        await this.condiciones.checkFechas(
          tx,
          actual,
          { inicioAt: inicio, finAt: fin },
          contexto.rol === 'dueno',
        );
      }
      const resto: Omit<DatosEditarEvento, 'inicioAt' | 'finAt'> = { ...datos };
      delete (resto as DatosEditarEvento).inicioAt;
      delete (resto as DatosEditarEvento).finAt;
      // HU-321: los puntos de la verificación son los de su reto, no una columna del evento.
      delete (resto as DatosEditarEvento).puntosVerificacionCi;
      const cambios = {
        ...resto,
        ...(datos.inicioAt ? { inicioAt: inicio } : {}),
        ...(datos.finAt ? { finAt: fin } : {}),
      };
      // HU-M512 §2: con otro inicio, vuelve a avisar si no puede iniciar.
      const avisoSinIniciar = movioElInicio ? { avisoSinIniciarAt: null } : {};
      try {
        await tx.transaction((sub) =>
          sub
            .update(eventos)
            .set({ ...cambios, ...avisoSinIniciar, updatedAt: this.reloj.now() })
            .where(eq(eventos.id, actual.id)),
        );
      } catch (error) {
        if (isSlugRepetido(error)) {
          throw errorCampo('slug', 'Ese enlace ya lo usa otro evento.');
        }
        throw error;
      }
      const puntosAntes = await this.syncRetoVerificacion(tx, actual, datos);
      // T-M202: las pantallas abiertas toman el valor nuevo sin recargar.
      if (datos.pinCambioReto !== undefined && datos.pinCambioReto !== actual.pinCambioReto) {
        await tx.insert(outbox).values({
          id: uuidv7(),
          tipo: 'pantalla.config',
          eventoId: actual.id,
          payload: { eventoId: actual.id, pinCambioReto: datos.pinCambioReto },
        });
      }
      const antes = Object.fromEntries(
        Object.keys(cambios).map((campo) => [campo, actual[campo as keyof typeof actual]]),
      );
      const recortado = diff(
        {
          ...antes,
          ...(datos.puntosVerificacionCi === undefined
            ? {}
            : { puntosVerificacionCi: puntosAntes }),
        },
        {
          ...cambios,
          ...(datos.puntosVerificacionCi === undefined
            ? {}
            : { puntosVerificacionCi: datos.puntosVerificacionCi }),
        },
      );
      // Las reglas de la puerta y de los puntos tienen su propia acción en la bitácora (HU-212).
      const reglas = new Set<string>(CAMPOS_REGLAS);
      const separar = (de: Record<string, unknown>, deReglas: boolean) =>
        Object.fromEntries(Object.entries(de).filter(([c]) => reglas.has(c) === deReglas));
      if (Object.keys(separar(recortado.despues, true)).length > 0) {
        await this.bitacora.record(tx, {
          actor: toActor(contexto),
          accion: 'puerta.config.update',
          organizacionId: actual.organizacionId,
          eventoId: actual.id,
          objeto: { tipo: 'evento', id: actual.id, nombre: actual.nombre },
          antes: separar(recortado.antes, true),
          despues: separar(recortado.despues, true),
        });
        recortado.antes = separar(recortado.antes, false);
        recortado.despues = separar(recortado.despues, false);
      }
      if (Object.keys(recortado.despues).length > 0) {
        await this.bitacora.record(tx, {
          actor: toActor(contexto),
          accion: 'evento.update',
          organizacionId: actual.organizacionId,
          eventoId: actual.id,
          objeto: { tipo: 'evento', id: actual.id, nombre: datos.nombre ?? actual.nombre },
          antes: recortado.antes,
          despues: recortado.despues,
        });
        await tx.insert(outbox).values({
          id: uuidv7(),
          tipo: 'evento.contenido_actualizado',
          eventoId: actual.id,
          payload: { eventoId: actual.id },
        });
      }
      const fila = await this.getFila(tx, actual.id);
      return {
        reemplazados: imagenes
          .map(([campo]) => campo)
          .filter((campo) => datos[campo] !== undefined && datos[campo] !== actual[campo])
          .map((campo) => actual[campo]),
        evento: this.toEvento(fila, contexto.rol, await this.getContadores(tx, actual.id)),
      };
    });
    for (const anterior of resultado.reemplazados) {
      await this.archivos.markReemplazado(contexto, anterior);
    }
    return resultado.evento;
  }

  getListaChequeo(contexto: ContextoEvento) {
    return withOrganizacion(this.db, contexto.organizacionId, async (tx) =>
      this.buildChequeo(tx, await this.getFila(tx, contexto.eventoId), contexto.rol === 'dueno'),
    );
  }

  /**
   * Publicar, abrir, pausar o reanudar (HU-205 §3). La fila del evento queda bloqueada: dos
   * clics no publican dos veces (el segundo recibe TRANSICION_NO_PERMITIDA).
   */
  async transition(
    contexto: ContextoEvento,
    transicion: TransicionGenerica,
    intervencion?: IntervencionPasitos,
  ) {
    return withOrganizacion(this.db, contexto.organizacionId, async (tx) => {
      const [evento] = await tx
        .select()
        .from(eventos)
        .where(eq(eventos.id, contexto.eventoId))
        .for('update');
      if (!evento) {
        throw new AppError('NO_ENCONTRADO');
      }
      if (!canTransicion(evento.estado, transicion)) {
        throw new AppError('TRANSICION_NO_PERMITIDA', { meta: { estado: evento.estado } });
      }
      const ahora = this.reloj.now();
      const cambios: Partial<typeof eventos.$inferInsert> = {
        estado: TRANSICIONES_EVENTO[transicion].a,
        updatedAt: ahora,
      };
      if (transicion === 'publicar') {
        const [organizacion] = await tx
          .select({ estado: organizaciones.estado })
          .from(organizaciones)
          .where(eq(organizaciones.id, evento.organizacionId));
        if (organizacion?.estado === 'suspendida') {
          throw new AppError('SIN_PERMISO', { meta: { motivo: 'organizacion_suspendida' } });
        }
        // Primero el plan: descuenta el cupo. Si después falta algo, la transacción lo deshace.
        await this.condiciones.consumeEvento(tx, evento, contexto.rol === 'dueno');
        const chequeo = await this.buildChequeo(tx, evento, contexto.rol === 'dueno');
        if (!chequeo.completa) {
          throw new AppError('EVENTO_NO_PUBLICABLE', {
            meta: { faltantes: chequeo.items.filter((i) => !i.ok) },
          });
        }
        cambios.publicadoAt = ahora;
        cambios.publicadoPor = contexto.usuarioId;
      }
      if (transicion === 'abrir') {
        if (!evento.contratoId) {
          throw new AppError('EVENTO_SIN_CONTRATO');
        }
        const desde = getAperturaDesde(evento.inicioAt);
        if (evento.tipo === 'real' && ahora < desde) {
          const { fecha, hora } = formatFechaHora(desde);
          throw new AppError('EVENTO_ANTES_DE_HORA', {
            detail: `Podrás abrirlo el ${fecha} desde las ${hora}.`,
            meta: { desde: desde.toISOString() },
          });
        }
        await this.condiciones.checkApertura(tx, evento, contexto.rol === 'dueno');
        cambios.iniciadoAt = evento.iniciadoAt ?? ahora;
      }
      await tx.update(eventos).set(cambios).where(eq(eventos.id, evento.id));
      if (transicion === 'pausar') {
        // T-M405 y HU-M408: lo empezado queda sin efecto y no se gasta. Al volver, de nuevo.
        await tx
          .update(intentosCuestionario)
          .set({ estado: 'anulado' })
          .where(
            and(
              eq(intentosCuestionario.eventoId, evento.id),
              eq(intentosCuestionario.estado, 'abierto'),
            ),
          );
        await tx.delete(desbloqueos).where(eq(desbloqueos.eventoId, evento.id));
      }
      const tipoOutbox = OUTBOX_POR_TRANSICION[transicion];
      if (tipoOutbox) {
        await tx.insert(outbox).values({
          id: uuidv7(),
          tipo: tipoOutbox,
          eventoId: evento.id,
          payload: { eventoId: evento.id },
        });
      }
      await this.bitacora.record(tx, {
        actor: toActor(contexto),
        accion: ACCION_POR_TRANSICION[transicion],
        organizacionId: evento.organizacionId,
        eventoId: evento.id,
        objeto: { tipo: 'evento', id: evento.id, nombre: evento.nombre },
        antes: { estado: evento.estado },
        despues: {
          estado: cambios.estado,
          ...(intervencion ? { motivo: intervencion.motivo } : {}),
        },
      });
      await intervencion?.notify(tx, evento);
      const actualizado = await this.getFila(tx, evento.id);
      return this.toEvento(actualizado, contexto.rol, await this.getContadores(tx, evento.id));
    });
  }

  private async insertConSlugLibre(
    tx: Tx,
    base: string,
    valores: Omit<typeof eventos.$inferInsert, 'slug'>,
  ): Promise<string> {
    // El slug es único entre todas las organizaciones y RLS no deja ver las demás: se prueba y,
    // si choca, se suma un sufijo (en un savepoint, para no perder la transacción). Con muchos
    // eventos del mismo nombre ("meetup"), después de los números va un sufijo al azar.
    for (let n = 1; n < 30; n++) {
      const slug =
        n === 1 ? base : n < 20 ? `${base}-${n}` : `${base}-${randomBytes(3).toString('hex')}`;
      try {
        await tx.transaction((sub) => sub.insert(eventos).values({ ...valores, slug }));
        return slug;
      } catch (error) {
        if (!isSlugRepetido(error)) {
          throw error;
        }
      }
    }
    throw new AppError('ERROR_INTERNO', { detail: 'No hay un slug libre' });
  }

  private async getFila(tx: Tx, eventoId: string) {
    const [evento] = await tx.select().from(eventos).where(eq(eventos.id, eventoId));
    if (!evento) {
      throw new AppError('NO_ENCONTRADO');
    }
    return evento;
  }

  private async buildChequeo(tx: Tx, evento: typeof eventos.$inferSelect, esDueno: boolean) {
    const [lista, conPantallas] = await Promise.all([
      tx
        .select({
          nombre: retos.nombre,
          tipo: retos.tipo,
          candadoQr: retos.candadoQr,
          estado: retos.estado,
          lugarId: retos.lugarId,
          disponibleDesde: retos.disponibleDesde,
          disponibleHasta: retos.disponibleHasta,
        })
        .from(retos)
        .where(eq(retos.eventoId, evento.id)),
      tx
        .selectDistinct({ lugarId: pantallas.lugarId })
        .from(pantallas)
        .where(and(eq(pantallas.eventoId, evento.id), isNull(pantallas.reemplazadaPor))),
    ]);
    const [premiosActivos] = await tx
      .select({ total: count() })
      .from(premios)
      .where(and(eq(premios.eventoId, evento.id), eq(premios.estado, 'activo')));
    // Un reto de QR "tiene pantalla" si su lugar tiene alguna (sin contar las reemplazadas).
    const lugaresConPantalla = new Set(conPantallas.map((p) => p.lugarId));
    const dentro = (fecha: Date | null) =>
      fecha === null || (fecha >= evento.inicioAt && fecha <= evento.finAt);
    // Publicado, ya tiene su plan: solo se revisa un borrador.
    const plan =
      evento.estado === 'borrador' ? await this.condiciones.review(tx, evento, esDueno) : null;
    const chequeo = buildListaChequeo({
      inicioAt: evento.inicioAt,
      finAt: evento.finAt,
      ahora: this.reloj.now(),
      retos: lista.map((r) => ({
        nombre: r.nombre,
        tipo: r.tipo,
        candadoQr: r.candadoQr,
        activo: r.estado === 'activo',
        tienePantalla: r.lugarId !== null && lugaresConPantalla.has(r.lugarId),
        enHorario: dentro(r.disponibleDesde) && dentro(r.disponibleHasta),
      })),
      premiosActivos: premiosActivos?.total ?? 0,
      mesas: await tx.$count(mesas, eq(mesas.eventoId, evento.id)),
      plan: (plan?.problemas ?? []).map((p) => ({
        condicion: p.condicion,
        texto: p.error.message,
      })),
    });
    return {
      ...chequeo,
      // Lo que gasta publicarlo, para la confirmación. La fecha, solo al dueño.
      cupo: plan?.consumo?.hayCupo
        ? {
            disponibles: plan.consumo.disponibles,
            suscripcionTerminaAt: esDueno ? plan.terminaAt : null,
          }
        : null,
    };
  }

  /**
   * HU-321: al activar la verificación de carnet se crea su reto (`verificacion_ci`, una vez por
   * persona, con tope) y, con el evento publicado, entra al contrato como cualquier reto
   * (`reto.cambiado`). Cambiar los puntos vale para lo que viene; apagarla desactiva el reto.
   * Devuelve los puntos que tenía, para la bitácora.
   */
  private async syncRetoVerificacion(
    tx: Tx,
    actual: typeof eventos.$inferSelect,
    datos: DatosEditarEvento,
  ): Promise<number | null> {
    const activa = datos.verificacionCiActiva ?? actual.verificacionCiActiva;
    const [reto] = actual.retoVerificacionId
      ? await tx
          .select({ id: retos.id, puntos: retos.puntos, estado: retos.estado })
          .from(retos)
          .where(eq(retos.id, actual.retoVerificacionId))
          .for('update')
      : [];
    const notify = async (retoId: string) => {
      if (actual.estado === 'borrador') return;
      await tx.update(retos).set({ registradoEnStellarAt: null }).where(eq(retos.id, retoId));
      await tx.insert(outbox).values({
        id: uuidv7(),
        tipo: 'reto.cambiado',
        eventoId: actual.id,
        payload: { eventoId: actual.id, retoId },
      });
    };
    if (!reto) {
      if (!activa) return null;
      const id = uuidv7();
      await tx.insert(retos).values({
        id,
        organizacionId: actual.organizacionId,
        eventoId: actual.id,
        nombre: NOMBRE_RETO_VERIFICACION_CI,
        tipo: 'verificacion_ci',
        puntos: datos.puntosVerificacionCi ?? PUNTOS_VERIFICACION_CI,
        topeTotal: TOPE_VERIFICACION_CI,
        vecesPorPersona: 1,
        descripcion: 'Pasa por la puerta o el stand de Pasitos con tu carnet.',
      });
      await tx.update(eventos).set({ retoVerificacionId: id }).where(eq(eventos.id, actual.id));
      await notify(id);
      return null;
    }
    const estado = activa ? 'activo' : 'desactivado';
    const puntos = datos.puntosVerificacionCi ?? reto.puntos;
    if (estado !== reto.estado || puntos !== reto.puntos) {
      await tx
        .update(retos)
        .set({ estado, puntos, updatedAt: this.reloj.now() })
        .where(eq(retos.id, reto.id));
      if (puntos !== reto.puntos) await notify(reto.id);
    }
    return reto.puntos;
  }

  private async getContadores(tx: Tx, eventoId: string) {
    const [[retosActivos], [totalPantallas], [conectadas], [invitados]] = await Promise.all([
      tx
        .select({ total: count() })
        .from(retos)
        // El reto de la verificación de carnet (HU-321) no cuenta para la lista de chequeo.
        .where(
          and(
            eq(retos.eventoId, eventoId),
            eq(retos.estado, 'activo'),
            ne(retos.tipo, 'verificacion_ci'),
          ),
        ),
      tx
        .select({ total: count() })
        .from(pantallas)
        .where(and(eq(pantallas.eventoId, eventoId), isNull(pantallas.reemplazadaPor))),
      tx
        .select({ total: count() })
        .from(pantallas)
        .where(and(eq(pantallas.eventoId, eventoId), isNotNull(pantallas.sessionTokenHash))),
      tx
        .select({ total: sql<number>`count(*)::int` })
        .from(asistentes)
        .where(eq(asistentes.eventoId, eventoId)),
    ]);
    const [verificacion] = await tx
      .select({ puntos: retos.puntos })
      .from(retos)
      .where(and(eq(retos.eventoId, eventoId), eq(retos.tipo, 'verificacion_ci')));
    return {
      puntosVerificacionCi: verificacion?.puntos ?? PUNTOS_VERIFICACION_CI,
      retos: retosActivos?.total ?? 0,
      pantallas: totalPantallas?.total ?? 0,
      pantallasConectadas: conectadas?.total ?? 0,
      mesas: await tx.$count(mesas, eq(mesas.eventoId, eventoId)),
      invitados: invitados?.total ?? 0,
      // Registrados en la puerta (HU-212: el aviso al bajar el tope). Llegan con la fase 3.
      registrosPuerta: await tx.$count(
        asistentes,
        and(eq(asistentes.eventoId, eventoId), eq(asistentes.origen, 'puerta')),
      ),
    };
  }

  private toEvento(
    evento: typeof eventos.$inferSelect,
    rol: RolContexto,
    contadores: Awaited<ReturnType<EventosService['getContadores']>>,
    sponsorAlcance: string | null = null,
  ) {
    return {
      id: evento.id,
      organizacionId: evento.organizacionId,
      slug: evento.slug,
      nombre: evento.nombre,
      tipo: evento.tipo,
      estado: evento.estado,
      visibilidad: evento.visibilidad,
      zonaHoraria: evento.zonaHoraria,
      inicioAt: evento.inicioAt,
      finAt: evento.finAt,
      publicadoAt: evento.publicadoAt,
      iniciadoAt: evento.iniciadoAt,
      nombrePuntos: evento.nombrePuntos,
      reglas: {
        registroPuertaActivo: evento.registroPuertaActivo,
        autoregistroActivo: evento.autoregistroActivo,
        pedirCi: evento.pedirCi,
        pedirCelular: evento.pedirCelular,
        pedirCorreo: evento.pedirCorreo,
        verificacionCiActiva: evento.verificacionCiActiva,
        puntosVerificacionCi: contadores.puntosVerificacionCi,
        topeRegistrosPuerta: evento.topeRegistrosPuerta,
        puntosCheckIn: evento.puntosCheckIn,
        retosRequierenCheckIn: evento.retosRequierenCheckIn,
        topePuntosPersona: evento.topePuntosPersona,
        topeAjuste: evento.topeAjuste,
        pinCambioReto: evento.pinCambioReto,
      },
      descripcion: evento.descripcion,
      contacto: evento.contacto,
      // El wifi lo ve el equipo; nunca es público (HU-206 §1).
      wifi: evento.wifi,
      seccionesPublicas: evento.seccionesPublicas,
      imagenes: {
        logoArchivoId: evento.logoArchivoId,
        portadaArchivoId: evento.portadaArchivoId,
        planoArchivoId: evento.planoArchivoId,
      },
      ubicacion: {
        nombre: evento.lugarNombre,
        direccion: evento.lugarDireccion,
        lat: evento.ubicacionLat,
        lng: evento.ubicacionLng,
        mapaEstaticoArchivoId: evento.mapaEstaticoArchivoId,
      },
      miRol: rol,
      miSponsorAlcance: sponsorAlcance,
      // HU-401: el cierre (el detalle, con quién cerró y la transacción, en GET …/cierre).
      cierre: {
        cerradoAt: evento.cerradoAt,
        estado: evento.cierreEstado,
        programadoAt: evento.cierreProgramadoAt,
      },
      stellar: {
        contratoId: evento.contratoId,
        enlace:
          evento.contratoId && this.red === 'testnet'
            ? `https://stellar.expert/explorer/testnet/contract/${evento.contratoId}`
            : null,
      },
      contadores,
    };
  }
}
