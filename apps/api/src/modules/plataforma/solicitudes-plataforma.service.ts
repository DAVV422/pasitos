import { and, desc, eq, gte, inArray, ne, or, sql, type SQL } from 'drizzle-orm';
import { listDuenos, type CorreosService } from '@pasitos/correos';
import {
  enviosCorreo,
  getMaximoAprobacionesMes,
  mensajesContacto,
  miembrosOrganizacion,
  organizaciones,
  solicitudesComunidad,
  tokens,
  usuarios,
  type Db,
  type Tx,
} from '@pasitos/db';
import { AppError, getInicioDelDia, getUltimoDia } from '@pasitos/dominio';
import type {
  DatosAprobarSolicitud,
  DatosExtra,
  esquemaListarSolicitudes,
} from '@pasitos/dominio/esquemas';
import type { z } from 'zod';
import type { Reloj } from '../auth/sesiones.service';
import { BitacoraService, type ActorBitacora } from '../bitacora/bitacora.service';
import type { ExtrasService } from './extras.service';
import { lockOrganizacion } from './organizacion-bloqueada';
import type { OrganizacionesPlataformaService } from './organizaciones-plataforma.service';
import { isSuperpuesta, type SuscripcionesService } from './suscripciones.service';

type Actor = ActorBitacora & { tipo: 'usuario' };
type Solicitud = typeof solicitudesComunidad.$inferSelect;

/** Va en la bitácora y en la suscripción: es interno. */
const MOTIVO = 'Solicitud del plan Comunidad';
const ABIERTAS = ['pendiente', 'en_espera'];
/** Desde acá, dos nombres son parecidos (`pg_trgm`, de 0 a 1). */
const PARECIDO = 0.5;

const isAbierta = (s: Solicitud) => ABIERTAS.includes(s.estado);
const isParecido = (columna: SQL, nombre: SQL) =>
  sql<boolean>`similarity(pasitos_normalizar(${columna}), pasitos_normalizar(${nombre})) >= ${PARECIDO}`;

/**
 * La bandeja del plan Comunidad (HU-M515). Con la conexión de sistema: todavía no hay organización.
 * Cada decisión bloquea la solicitud, para que dos clics no hagan dos veces lo mismo.
 */
export class SolicitudesPlataformaService {
  private readonly bitacora = new BitacoraService();

  constructor(
    private readonly sistema: Db,
    private readonly correos: CorreosService,
    private readonly organizaciones: OrganizacionesPlataformaService,
    private readonly suscripciones: SuscripcionesService,
    private readonly extras: ExtrasService,
    private readonly reloj: Reloj,
  ) {}

  /** Lo que nadie atendió, para los números del menú. */
  async getPendientes(): Promise<{ solicitudes: number; contactos: number }> {
    const [solicitudes, contactos] = await Promise.all([
      this.sistema.$count(solicitudesComunidad, eq(solicitudesComunidad.estado, 'pendiente')),
      this.sistema.$count(mensajesContacto, eq(mensajesContacto.estado, 'nuevo')),
    ]);
    return { solicitudes, contactos };
  }

  async list(filtros: z.infer<typeof esquemaListarSolicitudes>) {
    const filas = await this.sistema
      .select()
      .from(solicitudesComunidad)
      .where(filtros.estado ? eq(solicitudesComunidad.estado, filtros.estado) : undefined)
      .orderBy(
        sql`array_position(array['pendiente', 'en_espera'], ${solicitudesComunidad.estado}) nulls last`,
        desc(solicitudesComunidad.id),
      )
      .offset(filtros.cursor)
      .limit(filtros.limit + 1);
    const items = [];
    for (const fila of filas.slice(0, filtros.limit)) {
      const duplicadas = isAbierta(fila) ? await this.findDuplicadas(fila) : null;
      items.push({
        id: fila.id,
        nombre: fila.nombre,
        tipo: fila.tipo,
        responsable: fila.responsable,
        asistentesAprox: fila.asistentesAprox,
        estado: fila.estado,
        createdAt: fila.createdAt,
        posibleDuplicada:
          duplicadas !== null &&
          duplicadas.organizaciones.length + duplicadas.solicitudes.length > 0,
        invitacion: (await this.getInvitacion(fila))?.estado ?? null,
      });
    }
    return {
      items,
      pagination: {
        nextCursor: filas.length > filtros.limit ? String(filtros.cursor + filtros.limit) : null,
      },
      mes: await this.getMes(),
    };
  }

  /** El detalle queda en la bitácora: tiene datos personales. */
  async get(actor: ActorBitacora, id: string) {
    const [fila] = await this.sistema
      .select({ solicitud: solicitudesComunidad, atendidaPor: usuarios.nombre })
      .from(solicitudesComunidad)
      .leftJoin(usuarios, eq(usuarios.id, solicitudesComunidad.atendidaPor))
      .where(eq(solicitudesComunidad.id, id));
    if (!fila) throw new AppError('NO_ENCONTRADO');
    const { solicitud } = fila;
    await this.sistema.transaction((tx) => this.record(tx, actor, 'solicitud.ver', solicitud));
    const [organizacion] = solicitud.organizacionId
      ? await this.sistema
          .select({ id: organizaciones.id, nombre: organizaciones.nombre })
          .from(organizaciones)
          .where(eq(organizaciones.id, solicitud.organizacionId))
      : [];
    return {
      ...solicitud,
      atendidaPor: fila.atendidaPor,
      organizacion: organizacion ?? null,
      duplicadas: isAbierta(solicitud)
        ? await this.findDuplicadas(solicitud)
        : { organizaciones: [], solicitudes: [] },
      invitacion: await this.getInvitacion(solicitud),
      mes: await this.getMes(),
    };
  }

  /** Todo junto o nada: la organización, su plan, los extras y el correo a su dueño (§2.1). */
  async approve(actor: Actor, id: string, datos: DatosAprobarSolicitud): Promise<{ id: string }> {
    try {
      return await this.sistema.transaction(async (tx) => {
        const solicitud = await this.lockAbierta(tx, id);
        const plan = { ...datos.suscripcion, precioAcordado: null, moneda: null, motivo: MOTIVO };
        const { organizacion: elegida } = datos;
        const { organizacion, suscripcionId } =
          elegida.tipo === 'nueva'
            ? await this.createOrganizacion(tx, actor, elegida, plan)
            : await this.assign(tx, actor, elegida.id, plan);
        for (const extra of datos.extras) {
          await this.extras.createEnTx(tx, actor, organizacion, {
            ...extra,
            suscripcionId,
            eventoId: null,
            motivo: MOTIVO,
            precioAcordado: null,
            moneda: null,
            ...(extra.tipo === 'modulo' ? { accesoDias: null, accesoHasta: null } : {}),
          } as DatosExtra);
        }
        await this.set(tx, actor, id, {
          estado: 'aprobada',
          organizacionId: organizacion.id,
          organizacionNueva: elegida.tipo === 'nueva',
          resueltaAt: this.reloj.now(),
        });
        await this.record(tx, actor, 'solicitud.aprobar', solicitud, {
          organizacion: organizacion.nombre,
          nueva: elegida.tipo === 'nueva',
          extras: datos.extras.length,
        });
        return { id: organizacion.id };
      });
    } catch (error) {
      throw isSuperpuesta(error) ? new AppError('SUSCRIPCION_SUPERPUESTA') : error;
    }
  }

  async reject(actor: Actor, id: string, motivo: string): Promise<void> {
    await this.sistema.transaction(async (tx) => {
      const solicitud = await this.lockAbierta(tx, id);
      await this.set(tx, actor, id, {
        estado: 'rechazada',
        motivo,
        resueltaAt: this.reloj.now(),
      });
      // El motivo queda en la solicitud: puede tener datos de la persona.
      await this.record(tx, actor, 'solicitud.rechazar', solicitud);
      await this.correos.enqueue(tx, {
        tipo: 'solicitud_rechazada',
        destinatario: solicitud.email,
        refId: id,
        datos: { nombre: solicitud.responsable, comunidad: solicitud.nombre, motivo },
      });
    });
  }

  /** Se puede preguntar más de una vez. La respuesta llega por correo y se anota a mano. */
  async askInformacion(actor: Actor, id: string, pregunta: string): Promise<void> {
    await this.sistema.transaction(async (tx) => {
      const solicitud = await this.lockAbierta(tx, id);
      await this.set(tx, actor, id, { estado: 'en_espera', pregunta });
      await this.record(tx, actor, 'solicitud.pedir_informacion', solicitud);
      await this.correos.enqueue(tx, {
        tipo: 'solicitud_informacion',
        destinatario: solicitud.email,
        refId: id,
        datos: { nombre: solicitud.responsable, comunidad: solicitud.nombre, pregunta },
      });
    });
  }

  async updateNota(actor: Actor, id: string, notaInterna: string | null): Promise<void> {
    await this.sistema.transaction(async (tx) => {
      const solicitud = await this.lock(tx, id);
      await this.set(tx, actor, id, { notaInterna });
      await this.record(tx, actor, 'solicitud.anotar', solicitud);
    });
  }

  /** La invitación vence a los 7 días: se manda otra al mismo correo. */
  async resendInvitacion(actor: Actor, id: string): Promise<void> {
    await this.sistema.transaction(async (tx) => {
      const solicitud = await this.lock(tx, id);
      if (!solicitud.organizacionId || !solicitud.organizacionNueva) {
        throw new AppError('NO_ENCONTRADO');
      }
      const organizacion = await lockOrganizacion(tx, solicitud.organizacionId);
      const [invitado] = await tx
        .select({ email: miembrosOrganizacion.emailInvitado })
        .from(miembrosOrganizacion)
        .where(
          and(
            eq(miembrosOrganizacion.organizacionId, organizacion.id),
            eq(miembrosOrganizacion.estado, 'invitado'),
          ),
        );
      // Ya aceptó.
      if (!invitado?.email) throw new AppError('SOLICITUD_RESUELTA');
      await this.organizaciones.inviteDuenoEnTx(
        tx,
        actor,
        organizacion.id,
        organizacion.nombre,
        invitado.email,
        solicitud.responsable ?? organizacion.nombre,
      );
      await this.record(tx, actor, 'solicitud.reenviar_invitacion', solicitud);
    });
  }

  /**
   * Quien la envió lo pidió (§4). Quedan el nombre de la comunidad, las fechas y el resultado. Una
   * abierta se cierra sin correo: ya no habría a quién responderle.
   */
  async deleteDatos(actor: Actor, id: string): Promise<void> {
    await this.sistema.transaction(async (tx) => {
      const solicitud = await this.lock(tx, id);
      if (solicitud.datosBorradosAt) return;
      const ahora = this.reloj.now();
      await this.set(tx, actor, id, {
        responsable: null,
        email: null,
        enlace: null,
        comentario: null,
        pregunta: null,
        motivo: null,
        notaInterna: null,
        datosBorradosAt: ahora,
        ...(isAbierta(solicitud) ? { estado: 'rechazada', resueltaAt: ahora } : {}),
      });
      // Los correos de la solicitud también tienen su nombre; los que no salieron, ya no salen.
      await tx
        .update(enviosCorreo)
        .set({
          destinatario: 'borrado@example.com',
          datos: {},
          estado: sql`case when ${enviosCorreo.estado} = 'en_cola' then 'cancelado' else ${enviosCorreo.estado} end`,
        })
        .where(eq(enviosCorreo.refId, id));
      await this.record(tx, actor, 'solicitud.borrar_datos', solicitud);
    });
  }

  // ── Aprobar ────────────────────────────────────────────────────────────────

  private async createOrganizacion(
    tx: Tx,
    actor: Actor,
    datos: Extract<DatosAprobarSolicitud['organizacion'], { tipo: 'nueva' }>,
    plan: PlanElegido,
  ) {
    const { id, suscripcionId } = await this.organizaciones.createEnTx(tx, actor, {
      nombre: datos.nombre,
      duenoNombre: datos.duenoNombre,
      duenoEmail: datos.duenoEmail,
      suscripcion: { ...plan, inicio: null },
    });
    return { organizacion: { id, nombre: datos.nombre, esDemo: false }, suscripcionId };
  }

  private async assign(tx: Tx, actor: Actor, organizacionId: string, plan: PlanElegido) {
    const organizacion = await lockOrganizacion(tx, organizacionId);
    const { id } = await this.suscripciones.assignEnTx(tx, actor, organizacion, plan);
    return { organizacion, suscripcionId: id };
  }

  // ── Lo que se muestra ──────────────────────────────────────────────────────

  /** Con el mismo correo o un nombre parecido. No se decide solo: se avisa. */
  private async findDuplicadas(solicitud: Solicitud) {
    const nombre = sql`${solicitud.nombre}`;
    const [solicitudes, parecidas] = await Promise.all([
      this.sistema
        .select({
          id: solicitudesComunidad.id,
          nombre: solicitudesComunidad.nombre,
          estado: solicitudesComunidad.estado,
          createdAt: solicitudesComunidad.createdAt,
        })
        .from(solicitudesComunidad)
        .where(
          and(
            ne(solicitudesComunidad.id, solicitud.id),
            or(
              solicitud.email ? eq(solicitudesComunidad.email, solicitud.email) : undefined,
              isParecido(sql`${solicitudesComunidad.nombre}`, nombre),
            ),
          ),
        )
        .orderBy(desc(solicitudesComunidad.id))
        .limit(5),
      this.sistema
        .select({ id: organizaciones.id, nombre: organizaciones.nombre })
        .from(organizaciones)
        .where(
          and(
            eq(organizaciones.esDemo, false),
            or(
              isParecido(sql`${organizaciones.nombre}`, nombre),
              solicitud.email
                ? sql`exists (
                    select 1 from ${miembrosOrganizacion} m left join ${usuarios} u on u.id = m.usuario_id
                     where m.organizacion_id = "organizaciones"."id" and m.estado in ('activo', 'invitado')
                       and coalesce(u.email, m.email_invitado) = ${solicitud.email}::citext)`
                : undefined,
            ),
          ),
        )
        .orderBy(desc(organizaciones.id))
        .limit(5),
    ]);
    const conDuenos = [];
    for (const organizacion of parecidas) {
      const duenos = await listDuenos(this.sistema, organizacion.id);
      conDuenos.push({ ...organizacion, duenos: duenos.map((d) => d.email) });
    }
    return { solicitudes, organizaciones: conDuenos };
  }

  /** Cómo va la invitación al dueño de una organización que se creó al aprobar. */
  private async getInvitacion(
    solicitud: Solicitud,
  ): Promise<{ estado: 'aceptada' | 'pendiente' | 'vencida'; vence: Date | null } | null> {
    if (!solicitud.organizacionId || !solicitud.organizacionNueva) return null;
    const miembros = await this.sistema
      .select({ estado: miembrosOrganizacion.estado, vence: tokens.expiraAt })
      .from(miembrosOrganizacion)
      .leftJoin(
        tokens,
        and(
          eq(tokens.refId, miembrosOrganizacion.id),
          eq(tokens.proposito, 'invitacion_organizacion'),
          sql`${tokens.revocadoAt} is null`,
        ),
      )
      .where(
        and(
          eq(miembrosOrganizacion.organizacionId, solicitud.organizacionId),
          inArray(miembrosOrganizacion.estado, ['activo', 'invitado']),
        ),
      );
    if (miembros.some((m) => m.estado === 'activo')) return { estado: 'aceptada', vence: null };
    const vence = miembros.find((m) => m.vence)?.vence ?? null;
    const vigente = vence !== null && vence > this.reloj.now();
    return { estado: vigente ? 'pendiente' : 'vencida', vence };
  }

  /** Las aprobadas en el mes del calendario, en hora de Bolivia (§3.1). Avisa, nunca impide. */
  private async getMes(): Promise<{ aprobadas: number; maximo: number | null }> {
    // `getUltimoDia` da el día de Bolivia del instante anterior.
    const hoy = getUltimoDia(new Date(this.reloj.now().getTime() + 1));
    const [aprobadas, maximo] = await Promise.all([
      this.sistema.$count(
        solicitudesComunidad,
        and(
          eq(solicitudesComunidad.estado, 'aprobada'),
          gte(solicitudesComunidad.resueltaAt, getInicioDelDia(`${hoy.slice(0, 7)}-01`)),
        ),
      ),
      getMaximoAprobacionesMes(this.sistema),
    ]);
    return { aprobadas, maximo };
  }

  // ── Lo común ───────────────────────────────────────────────────────────────

  private async lock(tx: Tx, id: string): Promise<Solicitud> {
    const [solicitud] = await tx
      .select()
      .from(solicitudesComunidad)
      .where(eq(solicitudesComunidad.id, id))
      .for('update');
    if (!solicitud) throw new AppError('NO_ENCONTRADO');
    return solicitud;
  }

  private async lockAbierta(tx: Tx, id: string) {
    const solicitud = await this.lock(tx, id);
    const { email, responsable } = solicitud;
    if (!isAbierta(solicitud) || email === null || responsable === null) {
      throw new AppError('SOLICITUD_RESUELTA');
    }
    return { ...solicitud, email, responsable };
  }

  private async set(tx: Tx, actor: Actor, id: string, cambios: Partial<Solicitud>): Promise<void> {
    await tx
      .update(solicitudesComunidad)
      .set({ ...cambios, atendidaPor: actor.id, atendidaAt: this.reloj.now() })
      .where(eq(solicitudesComunidad.id, id));
  }

  /** Con el nombre de la comunidad: el de la persona no va a la bitácora. */
  private record(
    tx: Tx,
    actor: ActorBitacora,
    accion: `solicitud.${'ver' | 'aprobar' | 'rechazar' | 'pedir_informacion' | 'anotar' | 'reenviar_invitacion' | 'borrar_datos'}`,
    solicitud: Solicitud,
    despues?: Record<string, unknown>,
  ) {
    return this.bitacora.record(tx, {
      actor,
      accion,
      organizacionId: null,
      eventoId: null,
      objeto: { tipo: 'solicitud', id: solicitud.id, nombre: solicitud.nombre },
      ...(despues ? { despues } : {}),
    });
  }
}

type PlanElegido = DatosAprobarSolicitud['suscripcion'] & {
  readonly precioAcordado: null;
  readonly moneda: null;
  readonly motivo: string;
};
