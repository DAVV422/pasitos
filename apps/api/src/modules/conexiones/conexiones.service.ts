import { and, asc, count, desc, eq, gt, gte, inArray, isNull, lte, or, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import {
  asistenteGrupos,
  asistentes,
  conexiones,
  eventos,
  grupos,
  movimientos,
  outbox,
  retos,
  solicitudesConexion,
  withOrganizacion,
  type Db,
  type Tx,
} from '@pasitos/db';
import {
  AppError,
  ESPERA_ENTRE_CONEXIONES_MS,
  getParConexion,
  getVentana,
  INTENTOS_POR_PERSONA_CONEXION,
  isA17,
  isEntreGrupos,
  isMetaConexion,
  isParValido,
  resolveConexion,
  SOLICITUD_CONEXION_MS,
  UMBRALES_ALERTAS,
  type ConQuienConectar,
  type FormaPuntosConexion,
} from '@pasitos/dominio';
import type { LibroService } from '@pasitos/libro';
import { uuidv7 } from 'uuidv7';
import type { ContextoAsistente, FirmaVerificada } from '../../common/sesion/asistente';
import { runIdempotente } from '../acceso/idempotencia';
import { hasMismaHuella, raiseAlerta } from '../acceso/registro-tecnico';
import { Limitador } from '../auth/limitador';
import type { Reloj } from '../auth/sesiones.service';
import { getNombreCorto } from '../puerta/check-in.service';
import { checkEventoEnCurso, isRetoDisponible } from '../retos/comprobaciones';
import { loadAvances } from './avances';
import { buildQrsConexion, verifyQrConexion } from './conexion-qr';

type Solicitud = typeof solicitudesConexion.$inferSelect;

/** Un reto de conexión con lo que hace falta para decidir. */
interface RetoConexion {
  readonly id: string;
  readonly nombre: string;
  readonly puntos: number;
  readonly estado: string;
  readonly topeTotal: number;
  readonly entregados: number;
  readonly disponibleDesde: Date | null;
  readonly disponibleHasta: Date | null;
  readonly grupoId: string | null;
  readonly forma: FormaPuntosConexion;
  readonly meta: number;
  readonly conQuien: ConQuienConectar;
  readonly grupoOrigenId: string | null;
  readonly grupoDestinoId: string | null;
}

/** Un reto al que le vale esta conexión, y a quién le da puntos. */
interface RetoQueVale {
  readonly reto: RetoConexion;
  readonly gana: { readonly solicitante: boolean; readonly solicitado: boolean };
  readonly entreGrupos: boolean;
}

/** Cómo quedó un reto para una persona después de conectarse. */
export interface AvanceApp {
  readonly retoId: string;
  readonly nombre: string;
  readonly hechas: number;
  readonly meta: number;
  /** Los puntos que recibió ahora. */
  readonly puntos: number;
}

export interface ConexionHecha {
  readonly estado: 'aceptada';
  readonly solicitudId: string;
  /** Nombre de pila e inicial. */
  readonly con: string;
  readonly retos: readonly AvanceApp[];
  readonly puntos: number;
  readonly saldo: number;
}

/** Lo que ve quien pidió: nunca si la otra dijo que no o no contestó. */
export type EstadoSolicitudApp =
  | {
      readonly estado: 'pendiente';
      readonly solicitudId: string;
      readonly venceAt: string;
      readonly segundosRestantes: number;
    }
  | { readonly estado: 'no_completada'; readonly solicitudId: string }
  | ConexionHecha;

export interface SolicitudRecibida {
  readonly id: string;
  readonly de: string;
  readonly venceAt: string;
  readonly segundosRestantes: number;
  readonly retos: readonly {
    readonly nombre: string;
    /** Lo que gana si acepta; 0 con el motivo en `sinPuntos`. */
    readonly puntos: number;
    readonly sinPuntos: 'meta' | 'agotado' | 'falta' | null;
  }[];
}

/** Del menos al más cercano a valer: con varios retos, se explica el que casi se cumple. */
const CERCANIA = [
  'RETO_NO_DISPONIBLE',
  'CONEXION_FUERA_DE_GRUPO',
  'CONEXION_REPETIDA',
  'META_ALCANZADA',
  'TOPE_ALCANZADO',
] as const;

/** Lo que el libro rechaza sin deshacer la conexión: el tope de puntos de una persona. */
const SIN_PUNTOS = 'TOPE_PUNTOS_PERSONA';

/**
 * Conectar con otros asistentes (HU-M418 y HU-M419): una persona escanea el QR de la otra y esta
 * acepta. **Los puntos se mueven al aceptar** y ahí se comprueba todo de nuevo.
 *
 * - **Bloqueos:** siempre los dos saldos por id ascendente y después los retos, también por id. Si dos
 *   personas se escanean a la vez, la segunda espera y su escaneo vale como aceptación.
 * - **Nada de aquí revela** si una solicitud se rechazó o venció, ni el nombre de la otra persona antes
 *   de que acepte.
 */
export class ConexionesService {
  private readonly limite: Limitador;

  constructor(
    private readonly db: Db,
    private readonly libro: LibroService,
    private readonly reloj: Reloj,
  ) {
    this.limite = new Limitador([{ maximo: 30, ms: 60_000 }], () => this.reloj.now().getTime());
  }

  /** *Mi QR*: la franja actual y las 4 siguientes. `ahora`, para no depender del reloj del celular. */
  getQrs(asistente: ContextoAsistente) {
    return withOrganizacion(this.db, asistente.organizacionId, async (tx) => {
      const evento = await this.getEvento(tx, asistente.eventoId);
      const ahora = this.reloj.now();
      return {
        ahora: ahora.toISOString(),
        franjas: buildQrsConexion(evento.llave, asistente.asistenteId, ahora.getTime()),
      };
    });
  }

  /** Mis conexiones y cómo va cada reto. */
  getMias(asistente: ContextoAsistente) {
    return withOrganizacion(this.db, asistente.organizacionId, async (tx) => {
      const yo = asistente.asistenteId;
      const a = alias(asistentes, 'a');
      const b = alias(asistentes, 'b');
      const filas = await tx
        .select({
          id: conexiones.id,
          at: conexiones.createdAt,
          aId: conexiones.asistenteAId,
          bId: conexiones.asistenteBId,
          aNombre: a.nombre,
          bNombre: b.nombre,
        })
        .from(conexiones)
        .innerJoin(a, eq(a.id, conexiones.asistenteAId))
        .innerJoin(b, eq(b.id, conexiones.asistenteBId))
        .where(
          and(
            or(eq(conexiones.asistenteAId, yo), eq(conexiones.asistenteBId, yo)),
            isNull(conexiones.anuladaAt),
          ),
        )
        .orderBy(desc(conexiones.createdAt), desc(conexiones.id));
      // Una persona aparece una vez, aunque la conexión haya contado para varios retos.
      const personas = new Map<string, { id: string; nombre: string; at: string }>();
      for (const f of filas) {
        const [otraId, nombre] = f.aId === yo ? [f.bId, f.bNombre] : [f.aId, f.aNombre];
        if (!otraId || personas.has(otraId)) continue;
        personas.set(otraId, {
          id: f.id,
          nombre: getNombreCorto(nombre) ?? '',
          at: f.at.toISOString(),
        });
      }
      return { items: [...personas.values()], pagination: { nextCursor: null } };
    });
  }

  /** Las que me pidieron y todavía puedo contestar: la app las pide al volver. */
  listRecibidas(asistente: ContextoAsistente) {
    return withOrganizacion(this.db, asistente.organizacionId, async (tx) => {
      const ahora = this.reloj.now();
      const filas = await tx
        .select({ solicitud: solicitudesConexion, de: asistentes.nombre })
        .from(solicitudesConexion)
        .innerJoin(asistentes, eq(asistentes.id, solicitudesConexion.solicitanteId))
        .where(
          and(
            eq(solicitudesConexion.solicitadoId, asistente.asistenteId),
            eq(solicitudesConexion.estado, 'pendiente'),
            gt(solicitudesConexion.venceAt, ahora),
          ),
        )
        .orderBy(asc(solicitudesConexion.createdAt))
        .limit(10);
      const items: SolicitudRecibida[] = [];
      for (const { solicitud, de } of filas) {
        const { valen } = await this.evaluate(tx, solicitud, ahora, solicitud.retoIds);
        const avance = await loadAvances(
          tx,
          valen.map((v) => v.reto.id),
          [asistente.asistenteId],
        );
        items.push({
          id: solicitud.id,
          de: getNombreCorto(de) ?? '',
          venceAt: solicitud.venceAt.toISOString(),
          segundosRestantes: getSegundos(ahora, solicitud.venceAt),
          retos: valen.map(({ reto, gana }) => ({
            nombre: reto.nombre,
            puntos: gana.solicitado ? reto.puntos : 0,
            sinPuntos: gana.solicitado
              ? null
              : isMetaConexion(reto, avance(reto.id, asistente.asistenteId))
                ? 'meta'
                : reto.entregados >= reto.topeTotal
                  ? 'agotado'
                  : 'falta',
          })),
        });
      }
      return { items, pagination: { nextCursor: null } };
    });
  }

  /** Cómo va la que yo pedí. */
  getEnviada(asistente: ContextoAsistente, id: string): Promise<EstadoSolicitudApp> {
    return withOrganizacion(this.db, asistente.organizacionId, async (tx) => {
      const [solicitud] = await tx
        .select()
        .from(solicitudesConexion)
        .where(
          and(
            eq(solicitudesConexion.id, id),
            eq(solicitudesConexion.solicitanteId, asistente.asistenteId),
          ),
        );
      if (!solicitud) throw new AppError('NO_ENCONTRADO');
      return solicitud.estado === 'aceptada'
        ? this.toHecha(tx, solicitud, asistente.asistenteId)
        : toPendiente(solicitud, this.reloj.now());
    });
  }

  /** HU-M418 §2: escanear el QR de otra persona. */
  connect(
    asistente: ContextoAsistente,
    qr: string,
    firma: FirmaVerificada,
  ): Promise<EstadoSolicitudApp> {
    return this.run(asistente, firma, async (tx) => {
      const evento = await this.getEvento(tx, asistente.eventoId);
      checkEnCurso(evento.estado);
      const leido = verifyQrConexion(evento.llave, qr, this.reloj.now().getTime());
      if (!leido.valido) throw errorDeQr(leido.motivo);
      if (leido.asistenteId === asistente.asistenteId) throw new AppError('CONEXION_CONSIGO_MISMO');

      const [otra] = await tx
        .select({ id: asistentes.id })
        .from(asistentes)
        .where(
          and(eq(asistentes.id, leido.asistenteId), eq(asistentes.eventoId, asistente.eventoId)),
        );
      if (!otra) throw new AppError('QR_INVALIDO');
      await this.lockSaldos(tx, asistente.asistenteId, otra.id);
      // Después de esperar los bloqueos: lo que se compara es la hora de ahora.
      const ahora = this.reloj.now();
      await this.checkPersonas(tx, evento, asistente.asistenteId, otra.id);

      const pendiente = await this.findPendiente(tx, asistente.asistenteId, otra.id, ahora);
      // Las dos se escanearon: este escaneo es la aceptación.
      if (pendiente?.solicitadoId === asistente.asistenteId) {
        return this.accept(tx, asistente, pendiente, firma, ahora);
      }
      // Volver a escanear a quien todavía no contestó (o dijo que no) da la misma: no se revela.
      const vigente = pendiente ?? (await this.findSinVencer(tx, asistente, otra.id, ahora));
      if (vigente) return toPendiente(vigente, ahora);

      await this.checkEspera(tx, asistente.asistenteId, ahora);
      const par = { solicitanteId: asistente.asistenteId, solicitadoId: otra.id };
      const { valen, error } = await this.evaluate(
        tx,
        { ...par, eventoId: asistente.eventoId },
        ahora,
      );
      if (valen.length === 0) throw error;
      const retoIds = valen.map((v) => v.reto.id);
      await this.checkIntentos(tx, par, retoIds);

      const [creada] = await tx
        .insert(solicitudesConexion)
        .values({
          ...par,
          id: uuidv7(),
          organizacionId: asistente.organizacionId,
          eventoId: asistente.eventoId,
          retoIds,
          dispositivoId: asistente.dispositivoId,
          firmaSolicitud: Buffer.from(firma.firma),
          createdAt: ahora,
          venceAt: new Date(ahora.getTime() + SOLICITUD_CONEXION_MS),
        })
        .returning();
      if (!creada) throw new AppError('ERROR_INTERNO');
      await this.checkRafaga(tx, asistente, otra.id, 'solicitudes', ahora);
      await this.notify(tx, asistente.eventoId, 'conexion.solicitada', {
        asistenteId: otra.id,
        solicitudId: creada.id,
      });
      return toPendiente(creada, ahora);
    });
  }

  /** Solo la persona escaneada. Se comprueba todo de nuevo. */
  acceptSolicitud(
    asistente: ContextoAsistente,
    id: string,
    firma: FirmaVerificada,
  ): Promise<ConexionHecha> {
    return this.run(asistente, firma, async (tx) => {
      const evento = await this.getEvento(tx, asistente.eventoId);
      checkEnCurso(evento.estado);
      const pedida = await this.getRecibida(tx, asistente, id);
      await this.lockSaldos(tx, pedida.solicitanteId, pedida.solicitadoId);
      const ahora = this.reloj.now();
      const solicitud = await this.getRecibida(tx, asistente, id);
      if (!isVigente(solicitud, ahora)) throw new AppError('SOLICITUD_NO_DISPONIBLE');
      await this.checkPersonas(tx, evento, asistente.asistenteId, solicitud.solicitanteId);
      return this.accept(tx, asistente, solicitud, firma, ahora);
    });
  }

  /** Queda guardada: sirve para ver si alguien insiste con muchas personas. */
  rejectSolicitud(asistente: ContextoAsistente, id: string, firma: FirmaVerificada) {
    return this.run(asistente, firma, async (tx) => {
      const pedida = await this.getRecibida(tx, asistente, id);
      await this.lockSaldos(tx, pedida.solicitanteId, pedida.solicitadoId);
      const ahora = this.reloj.now();
      const solicitud = await this.getRecibida(tx, asistente, id);
      if (!isVigente(solicitud, ahora)) throw new AppError('SOLICITUD_NO_DISPONIBLE');
      await this.setRespuesta(tx, asistente, solicitud, 'rechazada', firma, ahora);
      return { estado: 'rechazada' as const, solicitudId: solicitud.id };
    });
  }

  // ── Conectar ───────────────────────────────────────────────────────────────

  /** Con los dos saldos bloqueados. Quien llama ya comprobó que la solicitud sigue vigente. */
  private async accept(
    tx: Tx,
    asistente: ContextoAsistente,
    solicitud: Solicitud,
    firma: FirmaVerificada,
    ahora: Date,
  ): Promise<ConexionHecha> {
    // Nadie más usa los cupos hasta terminar.
    await tx
      .select({ id: retos.id })
      .from(retos)
      .where(inArray(retos.id, solicitud.retoIds))
      .orderBy(asc(retos.id))
      .for('update');
    const { valen, error } = await this.evaluate(tx, solicitud, ahora, solicitud.retoIds);
    if (valen.length === 0) throw error;
    await this.setRespuesta(tx, asistente, solicitud, 'aceptada', firma, ahora);

    const [a, b] = getParConexion(solicitud.solicitanteId, solicitud.solicitadoId);
    for (const { reto, gana, entreGrupos } of valen) {
      const dePuntos = async (personaId: string, leToca: boolean) =>
        leToca ? this.addPuntos(tx, asistente, reto.id, personaId, firma) : null;
      const delSolicitante = await dePuntos(solicitud.solicitanteId, gana.solicitante);
      const delSolicitado = await dePuntos(solicitud.solicitadoId, gana.solicitado);
      const aEsSolicitante = a === solicitud.solicitanteId;
      await tx.insert(conexiones).values({
        id: uuidv7(),
        organizacionId: solicitud.organizacionId,
        eventoId: solicitud.eventoId,
        retoId: reto.id,
        solicitudId: solicitud.id,
        asistenteAId: a,
        asistenteBId: b,
        escaneoDeId: solicitud.solicitanteId,
        movimientoAId: aEsSolicitante ? delSolicitante : delSolicitado,
        movimientoBId: aEsSolicitante ? delSolicitado : delSolicitante,
        entreGrupos,
        createdAt: ahora,
      });
      if (delSolicitante ?? delSolicitado) await this.notifyContador(tx, reto.id, asistente);
    }
    for (const personaId of [a, b]) {
      await this.checkRafaga(tx, asistente, personaId, 'conexiones', ahora);
    }
    await this.checkHuella(tx, solicitud, asistente.dispositivoId);
    await this.notify(tx, solicitud.eventoId, 'conexion.aceptada', {
      asistenteId: solicitud.solicitanteId,
      solicitudId: solicitud.id,
    });
    return this.toHecha(tx, solicitud, asistente.asistenteId);
  }

  /**
   * En un punto de guardado: si una llegó a su tope de puntos del evento, la conexión vale y la otra
   * recibe los suyos. La firma del movimiento es la de quien aceptó, así que solo va en el suyo.
   */
  private async addPuntos(
    tx: Tx,
    asistente: ContextoAsistente,
    retoId: string,
    personaId: string,
    firma: FirmaVerificada,
  ): Promise<string | null> {
    try {
      const { movimiento } = await tx.transaction((punto) =>
        this.libro.addMovimiento(punto, {
          eventoId: asistente.eventoId,
          asistenteId: personaId,
          tipo: 'reto',
          origen: 'asistente',
          retoId,
          ...(personaId === asistente.asistenteId ? { firmaDispositivo: firma.firma } : {}),
        }),
      );
      return movimiento.id;
    } catch (error) {
      if (error instanceof AppError && error.code === SIN_PUNTOS) return null;
      throw error;
    }
  }

  /**
   * Los retos a los que les vale este par, por id. Si no hay ninguno, `error` dice por qué. Al aceptar
   * se miran solo los de la solicitud: es lo que la persona vio.
   */
  private async evaluate(
    tx: Tx,
    par: Pick<Solicitud, 'eventoId' | 'solicitanteId' | 'solicitadoId'>,
    ahora: Date,
    soloRetos?: readonly string[],
  ): Promise<{ valen: RetoQueVale[]; error: AppError }> {
    const filas = await tx
      .select({
        id: retos.id,
        nombre: retos.nombre,
        puntos: retos.puntos,
        estado: retos.estado,
        topeTotal: retos.topeTotal,
        entregados: retos.entregados,
        disponibleDesde: retos.disponibleDesde,
        disponibleHasta: retos.disponibleHasta,
        grupoId: retos.grupoId,
        forma: retos.formaPuntos,
        meta: retos.metaConexiones,
        conQuien: retos.conQuien,
        grupoOrigenId: retos.grupoOrigenId,
        grupoDestinoId: retos.grupoDestinoId,
      })
      .from(retos)
      .where(
        and(
          eq(retos.eventoId, par.eventoId),
          eq(retos.tipo, 'conexion'),
          ...(soloRetos ? [inArray(retos.id, [...soloRetos])] : []),
        ),
      )
      .orderBy(asc(retos.id));
    const candidatos = filas.flatMap(({ forma, meta, conQuien, ...reto }): RetoConexion[] =>
      forma && meta && conQuien ? [{ ...reto, forma, meta, conQuien }] : [],
    );
    const personas = [par.solicitanteId, par.solicitadoId];
    const porPersona = await this.mapGrupos(tx, personas);
    const delSolicitante = porPersona.get(par.solicitanteId) ?? new Set<string>();
    const delSolicitado = porPersona.get(par.solicitadoId) ?? new Set<string>();
    const [a, b] = getParConexion(par.solicitanteId, par.solicitadoId);
    const ids = candidatos.map((r) => r.id);
    const repetidos = new Set(
      ids.length === 0
        ? []
        : (
            await tx
              .select({ retoId: conexiones.retoId })
              .from(conexiones)
              .where(
                and(
                  inArray(conexiones.retoId, ids),
                  eq(conexiones.asistenteAId, a),
                  eq(conexiones.asistenteBId, b),
                ),
              )
          ).map((f) => f.retoId),
    );
    const avance = await loadAvances(tx, ids, personas);

    const valen: RetoQueVale[] = [];
    let motivo: (typeof CERCANIA)[number] = 'RETO_NO_DISPONIBLE';
    let deGrupo: RetoConexion | null = null;
    const noVale = (nuevo: (typeof CERCANIA)[number]) => {
      if (CERCANIA.indexOf(nuevo) > CERCANIA.indexOf(motivo)) motivo = nuevo;
    };
    for (const reto of candidatos) {
      if (!isRetoDisponible(reto, ahora)) continue;
      const { grupoId } = reto;
      if (grupoId && !(delSolicitante.has(grupoId) && delSolicitado.has(grupoId))) continue;
      if (!isParValido(reto, delSolicitante, delSolicitado)) {
        deGrupo = reto;
        noVale('CONEXION_FUERA_DE_GRUPO');
        continue;
      }
      if (repetidos.has(reto.id)) {
        noVale('CONEXION_REPETIDA');
        continue;
      }
      const resultado = resolveConexion(
        reto,
        reto.topeTotal - reto.entregados,
        avance(reto.id, par.solicitanteId),
        avance(reto.id, par.solicitadoId),
      );
      if (!resultado.vale) {
        noVale(resultado.motivo);
        continue;
      }
      valen.push({
        reto,
        gana: resultado.gana,
        entreGrupos: isEntreGrupos(reto, delSolicitante, delSolicitado),
      });
    }
    const error =
      valen.length === 0 && deGrupo && (motivo as string) === 'CONEXION_FUERA_DE_GRUPO'
        ? new AppError('CONEXION_FUERA_DE_GRUPO', {
            detail: await this.describeGrupo(tx, deGrupo, delSolicitante),
          })
        : new AppError(motivo);
    return { valen, error };
  }

  /** Con quién vale, según el grupo de quien escanea. Nunca dice en cuál está la otra persona. */
  private async describeGrupo(
    tx: Tx,
    reto: RetoConexion,
    mios: ReadonlySet<string>,
  ): Promise<string> {
    if (reto.conQuien === 'fuera_de_mi_grupo') {
      return 'Este reto es para conectar con alguien que no sea de tu grupo.';
    }
    const ids = [reto.grupoOrigenId, reto.grupoDestinoId].filter((g) => g !== null);
    const nombres = new Map(
      (
        await tx
          .select({ id: grupos.id, nombre: grupos.nombre })
          .from(grupos)
          .where(inArray(grupos.id, ids))
      ).map((g) => [g.id, g.nombre]),
    );
    const buscados = ids.filter((g) => !mios.has(g));
    const [unico] = buscados;
    return buscados.length === 1 && unico
      ? `Este reto es para conectar con alguien de ${nombres.get(unico) ?? 'otro grupo'}.`
      : `Este reto es para conectar a personas de ${ids.map((g) => nombres.get(g) ?? '').join(' y ')}.`;
  }

  // ── Comprobaciones ─────────────────────────────────────────────────────────

  private run<T>(
    asistente: ContextoAsistente,
    firma: FirmaVerificada,
    trabajo: (tx: Tx) => Promise<T>,
  ): Promise<T> {
    const espera = this.limite.hit(asistente.dispositivoId);
    if (espera > 0) {
      throw new AppError('DEMASIADOS_INTENTOS', { meta: { reintentarEnSegundos: espera } });
    }
    return withOrganizacion(this.db, asistente.organizacionId, (tx) =>
      runIdempotente(tx, `asistente:${asistente.asistenteId}`, firma, () => trabajo(tx), 202),
    );
  }

  /** Siempre por id ascendente: dos que se escanean a la vez no se traban. */
  private async lockSaldos(tx: Tx, uno: string, otro: string): Promise<void> {
    for (const id of getParConexion(uno, otro)) await this.libro.lockSaldo(tx, id);
  }

  private async getEvento(tx: Tx, eventoId: string) {
    const [evento] = await tx
      .select({
        estado: eventos.estado,
        llave: eventos.llaveConexiones,
        requiereCheckIn: eventos.retosRequierenCheckIn,
      })
      .from(eventos)
      .where(eq(eventos.id, eventoId));
    if (!evento) throw new AppError('NO_ENCONTRADO');
    return evento;
  }

  private async checkPersonas(
    tx: Tx,
    evento: { readonly requiereCheckIn: boolean },
    yo: string,
    otra: string,
  ): Promise<void> {
    const filas = await tx
      .select({ id: asistentes.id, estado: asistentes.estado })
      .from(asistentes)
      .where(inArray(asistentes.id, [yo, otra]));
    const estadoDe = (id: string) => filas.find((f) => f.id === id)?.estado;
    if (estadoDe(otra) === 'cancelado') throw new AppError('QR_INVALIDO');
    if (!evento.requiereCheckIn) return;
    if (estadoDe(yo) !== 'presente') throw new AppError('SIN_CHECK_IN');
    if (estadoDe(otra) !== 'presente') {
      throw new AppError('SIN_CHECK_IN', {
        detail: 'La otra persona todavía no registró su llegada en la puerta.',
        meta: { deLaOtra: true },
      });
    }
  }

  /** La pendiente del par, la haya pedido quien la haya pedido. Una vencida se marca y no cuenta. */
  private async findPendiente(tx: Tx, uno: string, otro: string, ahora: Date) {
    const [fila] = await tx
      .select()
      .from(solicitudesConexion)
      .where(
        and(
          eq(solicitudesConexion.estado, 'pendiente'),
          or(
            and(
              eq(solicitudesConexion.solicitanteId, uno),
              eq(solicitudesConexion.solicitadoId, otro),
            ),
            and(
              eq(solicitudesConexion.solicitanteId, otro),
              eq(solicitudesConexion.solicitadoId, uno),
            ),
          ),
        ),
      )
      .for('update');
    if (!fila || isVigente(fila, ahora)) return fila ?? null;
    await tx
      .update(solicitudesConexion)
      .set({ estado: 'vencida' })
      .where(eq(solicitudesConexion.id, fila.id));
    return null;
  }

  /** La que rechazaron hace menos de 2 minutos: para quien pidió, sigue esperando. */
  private async findSinVencer(tx: Tx, asistente: ContextoAsistente, otra: string, ahora: Date) {
    const [fila] = await tx
      .select()
      .from(solicitudesConexion)
      .where(
        and(
          eq(solicitudesConexion.solicitanteId, asistente.asistenteId),
          eq(solicitudesConexion.solicitadoId, otra),
          eq(solicitudesConexion.estado, 'rechazada'),
          gt(solicitudesConexion.venceAt, ahora),
        ),
      )
      .limit(1);
    return fila ?? null;
  }

  /** Quien escanea espera 20 s; a quien muestra su QR no lo limita. */
  private async checkEspera(tx: Tx, asistenteId: string, ahora: Date): Promise<void> {
    const [ultima] = await tx
      .select({ at: solicitudesConexion.createdAt })
      .from(solicitudesConexion)
      .where(eq(solicitudesConexion.solicitanteId, asistenteId))
      .orderBy(desc(solicitudesConexion.createdAt))
      .limit(1);
    if (!ultima) return;
    const puedeAt = new Date(ultima.at.getTime() + ESPERA_ENTRE_CONEXIONES_MS);
    if (puedeAt <= ahora) return;
    const segundos = getSegundos(ahora, puedeAt);
    throw new AppError('DEMASIADO_RAPIDO', {
      detail: `Espera ${segundos === 1 ? '1 segundo' : `${String(segundos)} segundos`} antes de escanear a otra persona.`,
      meta: { puedeAt: puedeAt.toISOString() },
    });
  }

  private async checkIntentos(
    tx: Tx,
    par: { solicitanteId: string; solicitadoId: string },
    retoIds: readonly string[],
  ): Promise<void> {
    const previas = await tx
      .select({ retoIds: solicitudesConexion.retoIds })
      .from(solicitudesConexion)
      .where(
        and(
          eq(solicitudesConexion.solicitanteId, par.solicitanteId),
          eq(solicitudesConexion.solicitadoId, par.solicitadoId),
          inArray(solicitudesConexion.estado, ['rechazada', 'vencida']),
        ),
      );
    // Por reto: uno que se activa después empieza de cero.
    const usadas = previas.filter((p) => p.retoIds.some((r) => retoIds.includes(r))).length;
    if (usadas >= INTENTOS_POR_PERSONA_CONEXION) throw new AppError('CONEXION_SIN_INTENTOS');
  }

  private async getRecibida(tx: Tx, asistente: ContextoAsistente, id: string): Promise<Solicitud> {
    const [solicitud] = await tx
      .select()
      .from(solicitudesConexion)
      .where(
        and(
          eq(solicitudesConexion.id, id),
          eq(solicitudesConexion.solicitadoId, asistente.asistenteId),
        ),
      );
    if (!solicitud) throw new AppError('NO_ENCONTRADO');
    return solicitud;
  }

  private async setRespuesta(
    tx: Tx,
    asistente: ContextoAsistente,
    solicitud: Solicitud,
    estado: 'aceptada' | 'rechazada',
    firma: FirmaVerificada,
    ahora: Date,
  ): Promise<void> {
    await tx
      .update(solicitudesConexion)
      .set({
        estado,
        respondidaAt: ahora,
        dispositivoRespuestaId: asistente.dispositivoId,
        firmaRespuesta: Buffer.from(firma.firma),
      })
      .where(eq(solicitudesConexion.id, solicitud.id));
  }

  // ── Alertas (HU-M418 §5): avisan, no bloquean ──────────────────────────────

  private async checkRafaga(
    tx: Tx,
    asistente: ContextoAsistente,
    personaId: string,
    que: 'solicitudes' | 'conexiones',
    ahora: Date,
  ): Promise<void> {
    const desde = new Date(ahora.getTime() - UMBRALES_ALERTAS.a17VentanaMs);
    const s = solicitudesConexion;
    const [fila] = await tx
      .select({ n: count() })
      .from(s)
      .where(
        que === 'solicitudes'
          ? and(eq(s.solicitadoId, personaId), gte(s.createdAt, desde), lte(s.createdAt, ahora))
          : and(
              or(eq(s.solicitadoId, personaId), eq(s.solicitanteId, personaId)),
              eq(s.estado, 'aceptada'),
              gte(s.respondidaAt, desde),
              lte(s.respondidaAt, ahora),
            ),
      );
    const cantidad = fila?.n ?? 0;
    if (!isA17(cantidad)) return;
    await raiseAlerta(tx, asistente.organizacionId, {
      eventoId: asistente.eventoId,
      tipo: 'A17',
      asistenteId: personaId,
      datos: { motivo: 'rafaga', que, cantidad },
      // Una por minuto: una ráfaga larga no genera muchas.
      clave: `A17:${que}:${personaId}:${String(getVentana(ahora, 60_000))}`,
    });
  }

  /** Dos cuentas con la misma huella. */
  private async checkHuella(tx: Tx, solicitud: Solicitud, dispositivoId: string): Promise<void> {
    if (!solicitud.dispositivoId) return;
    if (!(await hasMismaHuella(tx, solicitud.dispositivoId, dispositivoId))) return;
    const [a, b] = getParConexion(solicitud.solicitanteId, solicitud.solicitadoId);
    await raiseAlerta(tx, solicitud.organizacionId, {
      eventoId: solicitud.eventoId,
      tipo: 'A17',
      asistenteId: solicitud.solicitanteId,
      dispositivoId: solicitud.dispositivoId,
      datos: { motivo: 'huella', otroAsistenteId: solicitud.solicitadoId },
      clave: `A17:huella:${a}:${b}`,
    });
  }

  // ── Lo que ve la app ───────────────────────────────────────────────────────

  private async toHecha(tx: Tx, solicitud: Solicitud, yo: string): Promise<ConexionHecha> {
    const otraId =
      solicitud.solicitanteId === yo ? solicitud.solicitadoId : solicitud.solicitanteId;
    const [otra] = await tx
      .select({ nombre: asistentes.nombre })
      .from(asistentes)
      .where(eq(asistentes.id, otraId));
    const filas = await tx
      .select({
        retoId: retos.id,
        nombre: retos.nombre,
        meta: retos.metaConexiones,
        puntos: movimientos.puntos,
      })
      .from(conexiones)
      .innerJoin(retos, eq(retos.id, conexiones.retoId))
      .leftJoin(
        movimientos,
        eq(
          movimientos.id,
          sql`case when ${conexiones.asistenteAId} = ${yo} then ${conexiones.movimientoAId} else ${conexiones.movimientoBId} end`,
        ),
      )
      .where(eq(conexiones.solicitudId, solicitud.id))
      .orderBy(asc(retos.numero));
    const avance = await loadAvances(
      tx,
      filas.map((f) => f.retoId),
      [yo],
    );
    const avances = filas.map((f) => ({
      retoId: f.retoId,
      nombre: f.nombre,
      hechas: avance(f.retoId, yo).hechas,
      meta: f.meta ?? 1,
      puntos: f.puntos ?? 0,
    }));
    return {
      estado: 'aceptada',
      solicitudId: solicitud.id,
      con: getNombreCorto(otra?.nombre ?? null) ?? '',
      retos: avances,
      puntos: avances.reduce((suma, r) => suma + r.puntos, 0),
      saldo: await this.libro.getSaldo(tx, yo),
    };
  }

  private async mapGrupos(tx: Tx, personas: readonly string[]) {
    const porPersona = new Map<string, Set<string>>();
    const filas = await tx
      .select({ asistenteId: asistenteGrupos.asistenteId, grupoId: asistenteGrupos.grupoId })
      .from(asistenteGrupos)
      .where(inArray(asistenteGrupos.asistenteId, [...personas]));
    for (const f of filas) {
      porPersona.set(f.asistenteId, (porPersona.get(f.asistenteId) ?? new Set()).add(f.grupoId));
    }
    return porPersona;
  }

  private async notifyContador(tx: Tx, retoId: string, asistente: ContextoAsistente) {
    const [reto] = await tx
      .select({ entregados: retos.entregados })
      .from(retos)
      .where(eq(retos.id, retoId));
    await this.notify(tx, asistente.eventoId, 'contador.actualizado', {
      retoId,
      entregados: reto?.entregados ?? 0,
    });
  }

  /** Solo ids: el nombre lo pide la app con su sesión. */
  private async notify(
    tx: Tx,
    eventoId: string,
    tipo: string,
    datos: Record<string, unknown>,
  ): Promise<void> {
    await tx
      .insert(outbox)
      .values({ id: uuidv7(), tipo, eventoId, payload: { eventoId, ...datos } });
  }
}

function checkEnCurso(estado: string): void {
  checkEventoEnCurso(estado, {
    pausado: 'Pausamos un momento. Tus puntos están seguros.',
    cerrado: 'El evento ya cerró.',
    otro: 'El evento todavía no empezó.',
  });
}

function errorDeQr(motivo: 'formato' | 'entrada' | 'firma' | 'vencido'): AppError {
  if (motivo === 'vencido') {
    return new AppError('QR_VENCIDO', {
      detail: 'El código cambió. Escanea el que se ve ahora en su celular.',
    });
  }
  return new AppError(
    'QR_INVALIDO',
    motivo === 'entrada'
      ? { detail: 'Ese es el QR de su entrada. Pídele que abra Conectar y te muestre ese.' }
      : {},
  );
}

function isVigente(solicitud: Solicitud, ahora: Date): boolean {
  return solicitud.estado === 'pendiente' && solicitud.venceAt > ahora;
}

function getSegundos(desde: Date, hasta: Date): number {
  return Math.max(0, Math.ceil((hasta.getTime() - desde.getTime()) / 1000));
}

/** Rechazada se ve igual que pendiente hasta la hora en que habría vencido. */
function toPendiente(solicitud: Solicitud, ahora: Date): EstadoSolicitudApp {
  if (solicitud.venceAt <= ahora) {
    return { estado: 'no_completada', solicitudId: solicitud.id };
  }
  return {
    estado: 'pendiente',
    solicitudId: solicitud.id,
    venceAt: solicitud.venceAt.toISOString(),
    segundosRestantes: getSegundos(ahora, solicitud.venceAt),
  };
}
