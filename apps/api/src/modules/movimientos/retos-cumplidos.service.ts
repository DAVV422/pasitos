import { and, asc, desc, eq, inArray, isNull, not, or } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import {
  alertas,
  asistentes,
  canjeItems,
  canjes,
  conexiones,
  enviosFoto,
  lugares,
  movimientos,
  outbox,
  pantallas,
  premios,
  retos,
  usuarios,
  withOrganizacion,
  type Db,
  type Tx,
} from '@pasitos/db';
import { AppError } from '@pasitos/dominio';
import { RutasService } from '@pasitos/libro';
import { uuidv7 } from 'uuidv7';
import type { ContextoEvento } from '../../common/permisos/marcas';
import { runIdempotente } from '../acceso/idempotencia';
import { toActor } from '../bitacora/actores';
import { BitacoraService } from '../bitacora/bitacora.service';
import { RETO_RESERVADO } from '../cuestionarios/reserva';
import { getNombreCorto } from '../puerta/check-in.service';
import type { AnulacionesService } from './anulaciones.service';

type Pedido = Parameters<typeof runIdempotente>[2];

/** Cómo cumplió el reto: escaneando el QR, con una foto o porque el equipo se lo dio. */
export type ComoCumplio =
  'qr' | 'foto' | 'otorgado' | 'ruta' | 'cuestionario' | 'conexion' | 'persona';

export interface RetoCumplido {
  readonly movimientoId: string;
  readonly reto: { readonly id: string; readonly nombre: string };
  readonly lugar: string | null;
  readonly at: string;
  readonly como: ComoCumplio;
  readonly puntos: number;
  /** Si es uno de los escaneos de la alerta (chip *En la alerta*). */
  readonly enAlerta: boolean;
  /** HU-M406 §2: las rutas que ganó con este reto y que sin él no cumpliría. */
  readonly rutas: readonly string[];
  /** HU-M418 §5: anularlo anula la conexión entera, también los puntos de la otra persona. */
  readonly deConexion: boolean;
  readonly anulado: {
    readonly at: string;
    readonly por: string | null;
    /** Los puntos que se descontaron: menos que `puntos` si el saldo no alcanzó (HU-M203 §4). */
    readonly descontados: number;
  } | null;
}

export interface CanjeDeLaPersona {
  readonly id: string;
  readonly comprobante: string;
  readonly premios: readonly { readonly nombre: string; readonly cantidad: number }[];
  readonly puntos: number;
  readonly at: string | null;
  readonly estado: 'confirmado' | 'anulado';
}

const LIMITE = 200;

interface DatosAnulacion {
  readonly motivo: string;
  readonly alertaId?: string | undefined;
  /** HU-M406 §2: también las rutas que dependen de este reto. */
  readonly anularRuta?: boolean;
  /** HU-M418 §5: al sacar a alguien del evento, no toca a la otra persona de sus conexiones. */
  readonly soloEstaPersona?: boolean;
  /** Parte de una conexión anulada: en la bitácora va una sola línea, sin nombrar a la otra. */
  readonly sinBitacora?: boolean;
}

export interface RetoAnulado {
  readonly movimientoId: string;
  readonly anulacionId: string;
  /** Con las rutas anuladas, la suma. */
  readonly descontados: number;
  readonly faltaron: number;
  readonly saldo: number;
  readonly rutasAnuladas: readonly string[];
}

function getComo(origen: string, tipoReto: string): ComoCumplio {
  if (origen === 'equipo') return 'otorgado';
  if (tipoReto === 'ruta') return 'ruta';
  if (tipoReto === 'cuestionario' || tipoReto === 'conexion' || tipoReto === 'persona') {
    return tipoReto;
  }
  return tipoReto === 'foto' ? 'foto' : 'qr';
}

/**
 * *Era trampa* (HU-M203): los retos que cumplió una persona, sus canjes y anular un reto. Anular
 * pasa por `AnulacionesService` (HU-317): libera el cupo (T-M201) y, si la persona ya gastó los
 * puntos, descuenta hasta dejar el saldo en 0.
 */
export class RetosCumplidosService {
  private readonly bitacora = new BitacoraService();
  private readonly rutas = new RutasService();

  constructor(
    private readonly db: Db,
    private readonly anulaciones: AnulacionesService,
  ) {}

  list(contexto: ContextoEvento, asistenteId: string, filtros: { alertaId?: string | undefined }) {
    return withOrganizacion(this.db, contexto.organizacionId, async (tx) => {
      await this.checkAsistente(tx, contexto, asistenteId);
      const anulacion = alias(movimientos, 'anulacion');
      const autor = alias(usuarios, 'autor');
      const filas = await tx
        .select({
          movimientoId: movimientos.id,
          retoId: retos.id,
          reto: retos.nombre,
          tipoReto: retos.tipo,
          origen: movimientos.origen,
          lugar: lugares.nombre,
          at: movimientos.createdAt,
          puntos: movimientos.puntos,
          anuladoAt: anulacion.createdAt,
          anuladoPuntos: anulacion.puntos,
          anuladoPor: autor.nombre,
        })
        .from(movimientos)
        .innerJoin(retos, eq(retos.id, movimientos.retoId))
        .leftJoin(pantallas, eq(pantallas.id, movimientos.pantallaId))
        .leftJoin(lugares, eq(lugares.id, pantallas.lugarId))
        .leftJoin(anulacion, eq(anulacion.anulaMovimientoId, movimientos.id))
        .leftJoin(autor, eq(autor.id, anulacion.autorId))
        .where(
          and(
            eq(movimientos.eventoId, contexto.eventoId),
            eq(movimientos.asistenteId, asistenteId),
            eq(movimientos.tipo, 'reto'),
            not(RETO_RESERVADO),
          ),
        )
        .orderBy(desc(movimientos.id))
        .limit(LIMITE);
      const enAlerta = filtros.alertaId
        ? await this.getMovimientosDeAlerta(tx, contexto, filtros.alertaId)
        : new Set<string>();
      const enConexion = await this.listEnConexion(
        tx,
        filas.filter((f) => f.tipoReto === 'conexion').map((f) => f.movimientoId),
      );
      const dependientes = await this.rutas.mapDependientes(tx, contexto.eventoId, asistenteId);
      return {
        items: filas.map((f): RetoCumplido => ({
          movimientoId: f.movimientoId,
          reto: { id: f.retoId, nombre: f.reto },
          lugar: f.lugar,
          at: f.at.toISOString(),
          como: getComo(f.origen, f.tipoReto),
          puntos: f.puntos,
          enAlerta: enAlerta.has(f.movimientoId),
          deConexion: enConexion.has(f.movimientoId),
          rutas: (dependientes.get(f.movimientoId) ?? []).map((r) => r.nombre),
          anulado: f.anuladoAt
            ? {
                at: f.anuladoAt.toISOString(),
                por: getNombreCorto(f.anuladoPor),
                descontados: Math.abs(f.anuladoPuntos ?? 0),
              }
            : null,
        })),
        pagination: { nextCursor: null },
      };
    });
  }

  /** Los canjes de la persona (HU-M203 §4): para que quien valida tenga el cuadro completo. */
  listCanjes(contexto: ContextoEvento, asistenteId: string) {
    return withOrganizacion(this.db, contexto.organizacionId, async (tx) => {
      await this.checkAsistente(tx, contexto, asistenteId);
      const filas = await tx
        .select({
          id: canjes.id,
          comprobante: canjes.comprobante,
          puntos: canjes.totalPuntos,
          at: canjes.confirmadoAt,
          estado: canjes.estado,
        })
        .from(canjes)
        .where(
          and(
            eq(canjes.eventoId, contexto.eventoId),
            eq(canjes.asistenteId, asistenteId),
            inArray(canjes.estado, ['confirmado', 'anulado']),
          ),
        )
        .orderBy(desc(canjes.createdAt))
        .limit(LIMITE);
      const items =
        filas.length === 0
          ? []
          : await tx
              .select({
                canjeId: canjeItems.canjeId,
                nombre: premios.nombre,
                cantidad: canjeItems.cantidad,
              })
              .from(canjeItems)
              .innerJoin(premios, eq(premios.id, canjeItems.premioId))
              .where(
                inArray(
                  canjeItems.canjeId,
                  filas.map((f) => f.id),
                ),
              )
              .orderBy(asc(premios.nombre));
      return {
        items: filas.map((f): CanjeDeLaPersona => ({
          id: f.id,
          comprobante: f.comprobante,
          premios: items
            .filter((i) => i.canjeId === f.id)
            .map((i) => ({ nombre: i.nombre, cantidad: i.cantidad })),
          puntos: f.puntos,
          at: f.at?.toISOString() ?? null,
          estado: f.estado === 'anulado' ? 'anulado' : 'confirmado',
        })),
        pagination: { nextCursor: null },
      };
    });
  }

  /**
   * Anular un reto cumplido (HU-M203 §2). Solo movimientos `reto` de este evento. Si el saldo no
   * alcanza, descuenta hasta dejarlo en 0 (§4). El reto queda anulado igual: no se puede volver a
   * hacer y su cupo se libera.
   */
  cancel(contexto: ContextoEvento, movimientoId: string, datos: DatosAnulacion, pedido: Pedido) {
    return withOrganizacion(this.db, contexto.organizacionId, (tx) =>
      runIdempotente(
        tx,
        `usuario:${contexto.usuarioId}`,
        pedido,
        () => this.cancelEnTx(tx, contexto, movimientoId, datos),
        200,
      ),
    );
  }

  /**
   * Anular un reto dentro de una transacción ya abierta: la usan *Anular* (arriba) y *Sacar del
   * evento* con *Anular también sus retos* (HU-M204 §2).
   */
  async cancelEnTx(
    tx: Tx,
    contexto: ContextoEvento,
    movimientoId: string,
    datos: DatosAnulacion,
  ): Promise<RetoAnulado> {
    const [original] = await tx
      .select({
        tipo: movimientos.tipo,
        asistenteId: movimientos.asistenteId,
        reto: retos.nombre,
        tipoReto: retos.tipo,
      })
      .from(movimientos)
      .leftJoin(retos, eq(retos.id, movimientos.retoId))
      .where(and(eq(movimientos.id, movimientoId), eq(movimientos.eventoId, contexto.eventoId)));
    if (!original) throw new AppError('NO_ENCONTRADO');
    if (original.tipo !== 'reto') {
      throw new AppError('VALIDACION', { detail: 'Aquí solo se anulan retos cumplidos.' });
    }
    if (original.tipoReto === 'conexion' && !datos.soloEstaPersona) {
      const [conexionId] = await this.listConexionesDe(tx, movimientoId);
      if (conexionId) {
        const hecho = await this.cancelConexion(tx, contexto, conexionId, datos, movimientoId);
        if (hecho) return hecho;
      }
    }
    // HU-M406 §2: antes de anular, qué rutas dependen de este reto.
    const conEl = datos.anularRuta ? await this.rutas.listDependientes(tx, movimientoId) : [];
    const anulacion = await this.anulaciones.cancelMovimiento(tx, {
      movimientoId,
      autorId: contexto.usuarioId,
      actor: toActor(contexto),
      motivo: datos.motivo,
      hastaSaldo: true,
      alertaId: datos.alertaId,
    });
    // Un reto de foto: la foto aprobada queda anulada, como al deshacerla en *Fotos* (HU-323).
    await tx
      .update(enviosFoto)
      .set({ estado: 'anulada', updatedAt: new Date() })
      .where(and(eq(enviosFoto.movimientoId, movimientoId), eq(enviosFoto.estado, 'aprobada')));
    const [persona] = datos.sinBitacora
      ? []
      : await tx
          .select({ nombre: asistentes.nombre })
          .from(asistentes)
          .where(eq(asistentes.id, original.asistenteId));
    if (persona)
      await this.bitacora.record(tx, {
        actor: toActor(contexto),
        accion: 'reto.anular',
        organizacionId: contexto.organizacionId,
        eventoId: contexto.eventoId,
        objeto: { tipo: 'asistente', id: original.asistenteId, nombre: persona.nombre },
        despues: {
          movimientoId,
          anulacionId: anulacion.movimiento.id,
          reto: original.reto,
          motivo: datos.motivo,
          descontados: anulacion.descontados,
          faltaron: anulacion.faltaron,
          ...(datos.alertaId ? { alertaId: datos.alertaId } : {}),
        },
      });
    const total = {
      descontados: anulacion.descontados,
      faltaron: anulacion.faltaron,
      saldo: anulacion.saldo,
    };
    for (const ruta of conEl) {
      const otra = await this.cancelEnTx(tx, contexto, ruta.movimientoId, {
        motivo: datos.motivo,
        alertaId: datos.alertaId,
      });
      total.descontados += otra.descontados;
      total.faltaron += otra.faltaron;
      total.saldo = otra.saldo;
    }
    return {
      movimientoId,
      anulacionId: anulacion.movimiento.id,
      ...total,
      rutasAnuladas: conEl.map((r) => r.nombre),
    };
  }

  /**
   * HU-M418 §5: anular una conexión, con los puntos de las dos personas. En `al_completar`, cada una
   * pierde los suyos solo si baja de la meta. El par no se repite en ese reto.
   *
   * Con `movimientoId` devuelve lo de esa persona; ese se anula aunque siga en la meta.
   */
  async cancelConexion(
    tx: Tx,
    contexto: ContextoEvento,
    conexionId: string,
    datos: DatosAnulacion,
    movimientoId?: string,
  ): Promise<RetoAnulado | null> {
    const leer = () =>
      tx
        .select({
          conexion: conexiones,
          reto: retos.nombre,
          forma: retos.formaPuntos,
          meta: retos.metaConexiones,
        })
        .from(conexiones)
        .innerJoin(retos, eq(retos.id, conexiones.retoId))
        .where(eq(conexiones.id, conexionId));
    const [antes] = await leer();
    if (!antes) throw new AppError('NO_ENCONTRADO');
    const personas = [antes.conexion.asistenteAId, antes.conexion.asistenteBId].filter(
      (id) => id !== null,
    );
    await this.anulaciones.lockSaldos(tx, personas);
    const [fila] = await leer().for('update', { of: conexiones });
    if (!fila) throw new AppError('NO_ENCONTRADO');
    const { conexion, reto, forma, meta } = fila;
    if (conexion.anuladaAt) throw new AppError('YA_ANULADO');
    await tx
      .update(conexiones)
      .set({ anuladaAt: new Date(), anuladaPor: contexto.usuarioId })
      .where(eq(conexiones.id, conexionId));

    const porAnular = new Map<string, string>();
    for (const personaId of personas) {
      const suyo =
        forma === 'por_conexion'
          ? personaId === conexion.asistenteAId
            ? conexion.movimientoAId
            : conexion.movimientoBId
          : await this.findPuntosDeMeta(tx, conexion.retoId, personaId, meta ?? 1, movimientoId);
      if (suyo) porAnular.set(personaId, suyo);
    }
    const yaAnulados = await this.listAnulados(tx, [...porAnular.values()]);
    let principal: RetoAnulado | null = null;
    for (const personaId of personas) {
      const id = porAnular.get(personaId);
      // Quien salió del evento pudo perder los suyos antes.
      const hecho =
        id && !yaAnulados.has(id)
          ? await this.cancelEnTx(tx, contexto, id, {
              ...datos,
              soloEstaPersona: true,
              sinBitacora: id !== movimientoId,
            })
          : null;
      if (hecho && (!movimientoId || hecho.movimientoId === movimientoId)) principal ??= hecho;
      await tx.insert(outbox).values({
        id: uuidv7(),
        tipo: 'conexion.anulada',
        eventoId: contexto.eventoId,
        payload: {
          eventoId: contexto.eventoId,
          asistenteId: personaId,
          descontados: hecho?.descontados ?? 0,
        },
      });
    }
    // Sin nombrar a ninguna de las dos: la bitácora no dice quién se conectó con quién.
    await this.bitacora.record(tx, {
      actor: toActor(contexto),
      accion: 'conexion.anular',
      organizacionId: contexto.organizacionId,
      eventoId: contexto.eventoId,
      objeto: { tipo: 'conexion', id: conexionId, nombre: reto },
      despues: {
        motivo: datos.motivo,
        ...(datos.alertaId ? { alertaId: datos.alertaId } : {}),
      },
    });
    return principal;
  }

  /** Las conexiones que valen y dieron este movimiento. */
  private async listConexionesDe(tx: Tx, movimientoId: string): Promise<string[]> {
    const filas = await tx
      .select({ id: conexiones.id })
      .from(conexiones)
      .where(
        and(
          or(
            eq(conexiones.movimientoAId, movimientoId),
            eq(conexiones.movimientoBId, movimientoId),
          ),
          isNull(conexiones.anuladaAt),
        ),
      );
    return filas.map((f) => f.id);
  }

  private async listEnConexion(
    tx: Tx,
    movimientoIds: readonly string[],
  ): Promise<ReadonlySet<string>> {
    if (movimientoIds.length === 0) return new Set();
    const ids = [...movimientoIds];
    const filas = await tx
      .select({ a: conexiones.movimientoAId, b: conexiones.movimientoBId })
      .from(conexiones)
      .where(
        and(
          or(inArray(conexiones.movimientoAId, ids), inArray(conexiones.movimientoBId, ids)),
          isNull(conexiones.anuladaAt),
        ),
      );
    return new Set(filas.flatMap((f) => [f.a, f.b]).filter((id) => id !== null));
  }

  /** En `al_completar`: el movimiento de la meta, si la persona ya no la alcanza. */
  private async findPuntosDeMeta(
    tx: Tx,
    retoId: string,
    personaId: string,
    meta: number,
    pedido: string | undefined,
  ): Promise<string | null> {
    const anulacion = alias(movimientos, 'anulacion');
    const [suyo] = await tx
      .select({ id: movimientos.id })
      .from(movimientos)
      .leftJoin(anulacion, eq(anulacion.anulaMovimientoId, movimientos.id))
      .where(
        and(
          eq(movimientos.retoId, retoId),
          eq(movimientos.asistenteId, personaId),
          eq(movimientos.tipo, 'reto'),
          // Uno dado a mano por el equipo no depende de sus conexiones.
          eq(movimientos.origen, 'asistente'),
          isNull(anulacion.id),
        ),
      );
    if (!suyo) return null;
    if (suyo.id === pedido) return suyo.id;
    const hechas = await tx.$count(
      conexiones,
      and(
        eq(conexiones.retoId, retoId),
        or(eq(conexiones.asistenteAId, personaId), eq(conexiones.asistenteBId, personaId)),
        isNull(conexiones.anuladaAt),
      ),
    );
    return hechas < meta ? suyo.id : null;
  }

  private async listAnulados(tx: Tx, ids: readonly string[]): Promise<ReadonlySet<string | null>> {
    if (ids.length === 0) return new Set();
    const filas = await tx
      .select({ id: movimientos.anulaMovimientoId })
      .from(movimientos)
      .where(inArray(movimientos.anulaMovimientoId, [...ids]));
    return new Set(filas.map((f) => f.id));
  }

  private async checkAsistente(tx: Tx, contexto: ContextoEvento, asistenteId: string) {
    const [persona] = await tx
      .select({ id: asistentes.id })
      .from(asistentes)
      .where(and(eq(asistentes.id, asistenteId), eq(asistentes.eventoId, contexto.eventoId)));
    if (!persona) throw new AppError('NO_ENCONTRADO');
  }

  /** Los movimientos de los escaneos de la alerta (A5 de HU-M201: `datos.escaneos`). */
  private async getMovimientosDeAlerta(
    tx: Tx,
    contexto: ContextoEvento,
    alertaId: string,
  ): Promise<Set<string>> {
    const [alerta] = await tx
      .select({ datos: alertas.datos })
      .from(alertas)
      .where(and(eq(alertas.id, alertaId), eq(alertas.eventoId, contexto.eventoId)));
    const escaneos = (alerta?.datos as { escaneos?: unknown } | null)?.escaneos;
    if (!Array.isArray(escaneos)) return new Set();
    return new Set(
      escaneos
        .map((e: { movimientoId?: unknown }) => e.movimientoId)
        .filter((id): id is string => typeof id === 'string'),
    );
  }
}
