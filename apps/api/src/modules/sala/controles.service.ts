import { randomBytes } from 'node:crypto';
import { and, count, desc, eq, gte, ne, sql } from 'drizzle-orm';
import {
  escaneos,
  eventos,
  lugares,
  outbox,
  pantallas,
  qrEmitidos,
  retos,
  usuarios,
  withOrganizacion,
  type Db,
  type Tx,
} from '@pasitos/db';
import {
  AppError,
  DEMANDA_SEGUNDOS,
  isEnHorarioDeSala,
  isRetoSinCupo,
  listRetosElegibles,
  pickRetosDePantallas,
  type AccionPantalla,
} from '@pasitos/dominio';
import { MAXIMO_PESTANAS } from '@pasitos/dominio/esquemas';
import { uuidv7 } from 'uuidv7';
import type { ContextoEvento } from '../../common/permisos/marcas';
import { Limitador } from '../auth/limitador';
import { verifyPassword } from '../auth/password';
import type { Reloj } from '../auth/sesiones.service';
import { toActor } from '../bitacora/actores';
import { BitacoraService, type ActorBitacora } from '../bitacora/bitacora.service';
import { getNombreCorto } from '../puerta/check-in.service';
import type { TerminalConectada } from '../terminales/conexion.service';
import { notifyHermanas } from '../terminales/hermanas';
import { createTokensConexion, type TerminalesService } from '../terminales/terminales.service';

/** HU-315 §2: 5 PIN incorrectos bloquean los controles 5 minutos. */
export const FALLOS_PIN = 5;
export const BLOQUEO_PIN_MS = 5 * 60 * 1000;
/** T-M202: sin PIN, como mucho un cambio de reto cada 2 s por pantalla. */
export const CAMBIO_RETO_CADA_MS = 2_000;
const CON_PIN: ActorBitacora = { tipo: 'sistema', nombre: 'PIN en la tablet' };
const SIN_PIN: ActorBitacora = { tipo: 'sistema', nombre: 'Pantalla, sin PIN' };
/** El nombre de una pantalla cabe en 60 caracteres (`esquemaPantalla`). */
const LARGO_NOMBRE = 60;

const OUTBOX_POR_ACCION: Readonly<Record<AccionPantalla, string>> = {
  generar_otro: 'pantalla.epoca',
  pausar: 'pantalla.pausada',
  reanudar: 'pantalla.reanudada',
  cambiar_reto: 'pantalla.reto',
  mostrar_qr: 'pantalla.demanda',
};

/** HU-M401: *Pausar*, *Generar otro* y *Cambiar de reto* anulan el QR que mostró el operador. */
const SIN_DEMANDA = { demandaNonce: null, demandaRetoId: null, demandaVenceAt: null } as const;

export interface DatosControl {
  readonly accion: AccionPantalla;
  readonly retoId?: string | null | undefined;
}

/**
 * Los controles de la pantalla (HU-315): desde la tablet con el PIN o desde el panel. *Generar
 * otro* y *Pausar* suben la época: el QR anterior deja de valer al instante, sin gracia.
 */
export class ControlesPantallaService {
  private readonly bitacora = new BitacoraService();
  private readonly cambiosDeReto: Limitador;

  constructor(
    private readonly db: Db,
    private readonly reloj: Reloj,
    private readonly terminales: TerminalesService,
    private readonly publicUrl: string,
  ) {
    this.cambiosDeReto = new Limitador([{ maximo: 1, ms: CAMBIO_RETO_CADA_MS }], () =>
      this.reloj.now().getTime(),
    );
  }

  /**
   * Desde la tablet: el PIN, con su bloqueo guardado en la pantalla. T-M202: si el evento no lo
   * pide, *Cambiar de reto* va sin PIN; los demás lo piden siempre (*Mostrar QR* entrega puntos).
   */
  async controlDesdeTablet(
    terminal: TerminalConectada,
    datos: DatosControl & { pin?: string | undefined },
  ) {
    if (terminal.tipo !== 'pantalla') throw new AppError('TERMINAL_DESCONECTADA');
    const actor = await this.checkPin(terminal, datos.pin, datos.accion === 'cambiar_reto');
    if (actor === SIN_PIN) this.checkRitmo(terminal.id);
    return withOrganizacion(this.db, terminal.organizacionId, (tx) =>
      this.apply(tx, {
        pantallaId: terminal.id,
        eventoId: terminal.evento.id,
        organizacionId: terminal.organizacionId,
        datos,
        actor,
      }),
    );
  }

  /**
   * HU-M207: abrir otro reto en otra pestaña. Crea una pantalla del mismo lugar, fijada a ese reto,
   * y su enlace de conexión. Cada pestaña es una pantalla con su llave (regla 6 de la fase).
   */
  async createPestana(
    terminal: TerminalConectada,
    datos: { readonly retoId: string; readonly pin?: string | undefined },
  ): Promise<{ pantallaId: string; enlace: string }> {
    if (terminal.tipo !== 'pantalla') throw new AppError('TERMINAL_DESCONECTADA');
    await this.checkPin(terminal, datos.pin, true);
    return withOrganizacion(this.db, terminal.organizacionId, async (tx) => {
      const [desde] = await tx
        .select({ id: pantallas.id, madreId: pantallas.pantallaMadreId })
        .from(pantallas)
        .where(eq(pantallas.id, terminal.id));
      if (!desde) throw new AppError('TERMINAL_DESCONECTADA');
      // Un solo nivel: desde una pestaña, la madre es la de esa pestaña.
      const madreId = desde.madreId ?? desde.id;
      const [madre] = await tx
        .select({
          id: pantallas.id,
          numero: pantallas.numero,
          nombre: pantallas.nombre,
          lugarId: pantallas.lugarId,
          pinHash: pantallas.pinHash,
          eventoEstado: eventos.estado,
        })
        .from(pantallas)
        .innerJoin(eventos, eq(eventos.id, pantallas.eventoId))
        .where(eq(pantallas.id, madreId))
        .for('update', { of: pantallas });
      if (!madre) throw new AppError('TERMINAL_DESCONECTADA');
      if (madre.eventoEstado === 'cerrado') throw new AppError('EVENTO_CERRADO');
      const [abiertas] = await tx
        .select({ total: count() })
        .from(pantallas)
        .where(and(eq(pantallas.pantallaMadreId, madre.id), ne(pantallas.estado, 'desconectada')));
      if ((abiertas?.total ?? 0) >= MAXIMO_PESTANAS) {
        throw new AppError('VALIDACION', {
          detail: `Ya hay ${MAXIMO_PESTANAS} pestañas abiertas de esta pantalla. Cierra alguna en Mis pantallas.`,
        });
      }
      const ahora = this.reloj.now();
      const reto = listRetosElegibles(
        await this.listRetos(tx, terminal.evento.id),
        madre.lugarId,
        ahora,
      ).find((r) => r.id === datos.retoId);
      if (!reto) throw errorRetoNoDisponible();
      if (isRetoSinCupo(reto)) throw errorRetoAgotado();
      const id = uuidv7();
      const [nueva] = await tx
        .insert(pantallas)
        .values({
          id,
          organizacionId: terminal.organizacionId,
          eventoId: terminal.evento.id,
          nombre: `${madre.nombre} · ${reto.nombre}`.slice(0, LARGO_NOMBRE).trim(),
          lugarId: madre.lugarId,
          pinHash: madre.pinHash,
          retoActualId: reto.id,
          pantallaMadreId: madre.id,
          createdBy: null,
        })
        .returning({ nombre: pantallas.nombre });
      const conexion = await createTokensConexion(tx, {
        tipo: 'pantalla',
        id,
        eventoId: terminal.evento.id,
        creadoPor: null,
        motivo: null,
        ahora,
        publicUrl: this.publicUrl,
      });
      await this.bitacora.record(tx, {
        actor: { tipo: 'sistema', nombre: `Pantalla ${madre.numero}` },
        accion: 'pantalla.create',
        organizacionId: terminal.organizacionId,
        eventoId: terminal.evento.id,
        objeto: { tipo: 'pantalla', id, nombre: nueva?.nombre ?? madre.nombre },
        despues: { madre: madre.id, retoId: reto.id },
      });
      return { pantallaId: id, enlace: conexion.enlace };
    });
  }

  /**
   * HU-M207: cerrar una pestaña desde *Mis pantallas*. Usa la desconexión de siempre; no se borra
   * (tiene QR emitidos y escaneos): el panel la oculta. El operador de stand, en las suyas.
   */
  async closePestana(contexto: ContextoEvento, pantallaId: string): Promise<void> {
    const [pestana] = await withOrganizacion(this.db, contexto.organizacionId, (tx) =>
      tx
        .select({ madreId: pantallas.pantallaMadreId, estado: pantallas.estado })
        .from(pantallas)
        .where(and(eq(pantallas.id, pantallaId), eq(pantallas.eventoId, contexto.eventoId))),
    );
    if (!pestana) throw new AppError('NO_ENCONTRADO');
    if (!pestana.madreId) {
      throw new AppError('VALIDACION', {
        detail: 'Solo se cierran aquí las pestañas. Las pantallas se desconectan en Terminales.',
      });
    }
    if (pestana.estado === 'desconectada') return;
    await this.terminales.disconnect(contexto, 'pantalla', pantallaId);
  }

  /** Desde el panel, sin PIN: D y C, y el operador de stand en sus pantallas (lo cuida el guard). */
  controlDesdePanel(contexto: ContextoEvento, pantallaId: string, datos: DatosControl) {
    return withOrganizacion(this.db, contexto.organizacionId, (tx) =>
      this.apply(tx, {
        pantallaId,
        eventoId: contexto.eventoId,
        organizacionId: contexto.organizacionId,
        datos,
        actor: toActor(contexto),
      }),
    );
  }

  /**
   * *Mis pantallas* (HU-315 §4 y HU-M208): el operador de stand ve solo las suyas (y sus pestañas);
   * D, C y F, todas. Al registrador le responde vacío. El reto de cada una sale del reparto entre
   * todas las pantallas del lugar, también las que no ve.
   */
  listPantallas(contexto: ContextoEvento) {
    return withOrganizacion(this.db, contexto.organizacionId, async (tx) => {
      const soloSuyas = contexto.rol === 'operador_stand';
      // El registrador ve solo la asistencia en el panel (Flujos §2.4): ninguna pantalla.
      if (
        contexto.rol === 'registrador' ||
        (soloSuyas && contexto.terminales.pantallas.length === 0)
      ) {
        return { items: [], pagination: { nextCursor: null }, retosPorLugar: {}, claves: [] };
      }
      const filas = await tx
        .select({
          id: pantallas.id,
          numero: pantallas.numero,
          nombre: pantallas.nombre,
          estado: pantallas.estado,
          lugarId: pantallas.lugarId,
          retoFijadoId: pantallas.retoActualId,
          demandaRetoId: pantallas.demandaRetoId,
          demandaVenceAt: pantallas.demandaVenceAt,
          pantallaMadreId: pantallas.pantallaMadreId,
          ultimoContactoAt: pantallas.ultimoContactoAt,
          lugarNombre: lugares.nombre,
          lugarNumeroMapa: lugares.numeroMapa,
        })
        .from(pantallas)
        .leftJoin(lugares, eq(lugares.id, pantallas.lugarId))
        .where(eq(pantallas.eventoId, contexto.eventoId))
        .orderBy(pantallas.numero);
      const filasRetos = await this.listRetos(tx, contexto.eventoId);
      const [evento] = await tx
        .select({ estado: eventos.estado, contratoId: eventos.contratoId })
        .from(eventos)
        .where(eq(eventos.id, contexto.eventoId));
      const ahora = this.reloj.now();
      const elegidos = pickRetosDePantallas(
        filas,
        filasRetos,
        { estado: evento?.estado ?? '', conContrato: !!evento?.contratoId },
        ahora,
      );
      const visibles = soloSuyas
        ? filas.filter((p) => contexto.terminales.pantallas.includes(p.id))
        : filas;
      const lugaresVisibles = [...new Set(visibles.flatMap((p) => (p.lugarId ? [p.lugarId] : [])))];
      return {
        items: visibles.map((p) => {
          const elegido = elegidos.get(p.id);
          const reto = elegido?.reto ?? null;
          return {
            id: p.id,
            numero: p.numero,
            nombre: p.nombre,
            estado: elegido?.estado ?? 'espera',
            conectada: p.estado !== 'desconectada',
            ultimoContactoAt: p.ultimoContactoAt?.toISOString() ?? null,
            lugar: p.lugarId
              ? { id: p.lugarId, nombre: p.lugarNombre ?? '', numeroMapa: p.lugarNumeroMapa }
              : null,
            pantallaMadreId: p.pantallaMadreId,
            reto: reto
              ? {
                  id: reto.id,
                  nombre: reto.nombre,
                  entregados: reto.entregados,
                  tope: reto.topeTotal,
                  modo: reto.modoQr,
                }
              : null,
            // HU-M401: hasta cuándo vale el QR que mostró el operador.
            demandaVenceAt:
              reto && p.demandaRetoId === reto.id && p.demandaVenceAt && p.demandaVenceAt > ahora
                ? p.demandaVenceAt.toISOString()
                : null,
            fijado: p.retoFijadoId !== null,
            opciones: this.getOpciones(filasRetos, p.lugarId, ahora),
          };
        }),
        pagination: { nextCursor: null },
        // HU-M208: los retos en horario de cada lugar, para avisar los que no están en ninguna.
        retosPorLugar: Object.fromEntries(
          lugaresVisibles.map((lugarId) => [lugarId, this.getOpciones(filasRetos, lugarId, ahora)]),
        ),
        // HU-M407 §3: las palabras clave que abre el operador, sin la palabra.
        claves: filasRetos
          .filter(
            (r) =>
              r.varianteCuestionario === 'clave' &&
              r.aperturaClave === 'manual' &&
              r.estado === 'activo' &&
              r.lugarId !== null &&
              lugaresVisibles.includes(r.lugarId) &&
              isEnHorarioDeSala(r, ahora),
          )
          .map((r) => ({
            id: r.id,
            nombre: r.nombre,
            lugarId: r.lugarId,
            conQr: r.candadoQr,
            abiertaHasta:
              r.claveAbiertaHasta && r.claveAbiertaHasta > ahora
                ? r.claveAbiertaHasta.toISOString()
                : null,
          })),
      };
    });
  }

  /**
   * El historial (HU-315 §4, mockup O7): los QR mostrados y los escaneos rechazados por motivo.
   */
  getHistorial(contexto: ContextoEvento, pantallaId: string, desde: Date | undefined) {
    if (contexto.rol === 'registrador') {
      return Promise.resolve({ qr: [], aceptados: 0, conCodigo: 0, rechazos: [] });
    }
    if (contexto.rol === 'operador_stand' && !contexto.terminales.pantallas.includes(pantallaId)) {
      throw new AppError('NO_ENCONTRADO');
    }
    const inicio = desde ?? new Date(this.reloj.now().getTime() - 12 * 60 * 60 * 1000);
    return withOrganizacion(this.db, contexto.organizacionId, async (tx) => {
      const qr = await tx
        .select({
          inicioAt: qrEmitidos.inicioAt,
          finAt: qrEmitidos.finAt,
          modo: qrEmitidos.modo,
          epoca: qrEmitidos.epoca,
          franja: qrEmitidos.franja,
          finMotivo: qrEmitidos.finMotivo,
          reto: retos.nombre,
          invalidadoPor: usuarios.nombre,
        })
        .from(qrEmitidos)
        .innerJoin(retos, eq(retos.id, qrEmitidos.retoId))
        .leftJoin(usuarios, eq(usuarios.id, qrEmitidos.invalidadoPor))
        .where(and(eq(qrEmitidos.pantallaId, pantallaId), gte(qrEmitidos.inicioAt, inicio)))
        .orderBy(desc(qrEmitidos.inicioAt))
        .limit(300);
      const porResultado = await tx
        .select({
          resultado: escaneos.resultado,
          total: count(),
          conCodigo: sql<number>`count(*) filter (where ${escaneos.metodo} = 'codigo_corto')::int`,
        })
        .from(escaneos)
        .where(and(eq(escaneos.pantallaId, pantallaId), gte(escaneos.createdAt, inicio)))
        .groupBy(escaneos.resultado);
      return {
        qr: qr.map((q) => ({
          inicioAt: q.inicioAt.toISOString(),
          finAt: q.finAt?.toISOString() ?? null,
          modo: q.modo,
          epoca: q.epoca,
          franja: q.franja,
          finMotivo: q.finMotivo,
          reto: q.reto,
          invalidadoPor: getNombreCorto(q.invalidadoPor),
        })),
        aceptados: porResultado.find((r) => r.resultado === 'aceptado')?.total ?? 0,
        // HU-M403: de los aceptados, cuántos escribieron el código.
        conCodigo: porResultado.find((r) => r.resultado === 'aceptado')?.conCodigo ?? 0,
        rechazos: porResultado
          .filter((r) => r.resultado !== 'aceptado')
          .sort((a, b) => b.total - a.total)
          .map((r) => ({ resultado: r.resultado, total: r.total })),
      };
    });
  }

  private async apply(
    tx: Tx,
    paso: {
      pantallaId: string;
      eventoId: string;
      organizacionId: string;
      datos: DatosControl;
      actor: ActorBitacora;
    },
  ) {
    const [pantalla] = await tx
      .select({
        id: pantallas.id,
        nombre: pantallas.nombre,
        estado: pantallas.estado,
        epoca: pantallas.epoca,
        lugarId: pantallas.lugarId,
        retoFijadoId: pantallas.retoActualId,
      })
      .from(pantallas)
      .where(and(eq(pantallas.id, paso.pantallaId), eq(pantallas.eventoId, paso.eventoId)))
      .for('update');
    if (!pantalla) throw new AppError('NO_ENCONTRADO');
    if (pantalla.estado === 'desconectada') throw new AppError('TERMINAL_DESCONECTADA');
    const { accion } = paso.datos;
    const ahora = this.reloj.now();
    let cambios: Partial<typeof pantallas.$inferInsert>;
    let retoId = paso.datos.retoId ?? null;
    switch (accion) {
      case 'generar_otro':
        cambios = { ...SIN_DEMANDA, epoca: pantalla.epoca + 1 };
        break;
      case 'pausar':
        cambios = { ...SIN_DEMANDA, estado: 'pausada', epoca: pantalla.epoca + 1 };
        break;
      case 'reanudar':
        cambios = { ...SIN_DEMANDA, estado: 'activa', epoca: pantalla.epoca + 1 };
        break;
      case 'cambiar_reto': {
        if (retoId) {
          // Solo retos con QR del lugar y en horario.
          const opciones = this.getOpciones(
            await this.listRetos(tx, paso.eventoId),
            pantalla.lugarId,
            ahora,
          );
          const opcion = opciones.find((o) => o.id === retoId);
          if (!opcion) throw errorRetoNoDisponible();
          // HU-M209: un reto agotado no se elige (el que ya está fijado puede quedarse).
          if (opcion.agotado && retoId !== pantalla.retoFijadoId) throw errorRetoAgotado();
        }
        cambios = { ...SIN_DEMANDA, retoActualId: retoId, epoca: pantalla.epoca + 1 };
        break;
      }
      case 'mostrar_qr': {
        retoId = await this.getRetoBajoDemanda(tx, paso.eventoId, pantalla, ahora);
        // Tocar otra vez reemplaza el anterior. La época no cambia: el nonce ya es otro.
        cambios = {
          demandaNonce: randomBytes(16).toString('base64url'),
          demandaRetoId: retoId,
          demandaVenceAt: new Date(ahora.getTime() + DEMANDA_SEGUNDOS * 1000),
        };
        break;
      }
    }
    await tx
      .update(pantallas)
      .set({ ...cambios, updatedAt: ahora })
      .where(eq(pantallas.id, pantalla.id));
    // HU-M205: fijar o soltar un reto cambia el reparto de las demás pantallas del lugar.
    if (accion === 'cambiar_reto' && retoId !== pantalla.retoFijadoId) {
      await notifyHermanas(tx, { ...pantalla, eventoId: paso.eventoId });
    }
    await tx.insert(outbox).values({
      id: uuidv7(),
      tipo: OUTBOX_POR_ACCION[accion],
      eventoId: paso.eventoId,
      payload: {
        eventoId: paso.eventoId,
        pantallaId: pantalla.id,
        epoca: cambios.epoca ?? pantalla.epoca,
      },
    });
    await this.bitacora.record(tx, {
      actor: paso.actor,
      accion: 'pantalla.control',
      organizacionId: paso.organizacionId,
      eventoId: paso.eventoId,
      objeto: { tipo: 'pantalla', id: pantalla.id, nombre: pantalla.nombre },
      despues: {
        accion,
        ...(accion === 'cambiar_reto' || accion === 'mostrar_qr' ? { retoId } : {}),
      },
    });
    return {
      id: pantalla.id,
      estado: cambios.estado ?? pantalla.estado,
      epoca: cambios.epoca ?? pantalla.epoca,
    };
  }

  /**
   * HU-M401: el reto que está ahora en la pantalla, si es bajo demanda y puede dar puntos. El mismo
   * reparto que ve la tablet (HU-M205).
   */
  private async getRetoBajoDemanda(
    tx: Tx,
    eventoId: string,
    pantalla: { readonly id: string; readonly lugarId: string | null },
    ahora: Date,
  ): Promise<string> {
    const [evento] = await tx
      .select({ estado: eventos.estado, contratoId: eventos.contratoId })
      .from(eventos)
      .where(eq(eventos.id, eventoId));
    const delLugar = await tx
      .select({
        id: pantallas.id,
        numero: pantallas.numero,
        estado: pantallas.estado,
        lugarId: pantallas.lugarId,
        retoFijadoId: pantallas.retoActualId,
      })
      .from(pantallas)
      .where(
        and(
          eq(pantallas.eventoId, eventoId),
          pantalla.lugarId
            ? eq(pantallas.lugarId, pantalla.lugarId)
            : eq(pantallas.id, pantalla.id),
        ),
      );
    const elegido = pickRetosDePantallas(
      delLugar,
      await this.listRetos(tx, eventoId),
      { estado: evento?.estado ?? '', conContrato: !!evento?.contratoId },
      ahora,
    ).get(pantalla.id);
    switch (elegido?.estado) {
      case 'evento_no_activo':
        throw new AppError('EVENTO_NO_ACTIVO');
      case 'preparando':
        throw new AppError('RETO_EN_PREPARACION');
      case 'agotado':
        throw errorRetoAgotado();
      case 'pausada':
        throw new AppError('VALIDACION', {
          detail: 'La pantalla está en pausa. Reanúdala para mostrar el QR.',
        });
    }
    if (elegido?.reto?.modoQr !== 'bajo_demanda') {
      throw new AppError('VALIDACION', {
        detail: 'El reto que está en la pantalla no usa el QR bajo demanda.',
      });
    }
    return elegido.reto.id;
  }

  /**
   * El PIN de la tablet. `puedeSinPin`: cambiar de reto y abrir otra pestaña, que van sin PIN si el
   * evento no lo pide (T-M202). Sin PIN, la bitácora dice *"Pantalla, sin PIN"*. El PIN se revisa
   * antes de bloquear la fila: así el fallo se guarda en su propia transacción sin esperar a la otra.
   */
  private async checkPin(
    terminal: TerminalConectada,
    pin: string | undefined,
    puedeSinPin: boolean,
  ): Promise<ActorBitacora> {
    const [pantalla] = await withOrganizacion(this.db, terminal.organizacionId, (tx) =>
      tx
        .select({
          pinHash: pantallas.pinHash,
          fallos: pantallas.pinFallos,
          bloqueadaHasta: pantallas.controlesBloqueadosHasta,
          pinCambioReto: eventos.pinCambioReto,
        })
        .from(pantallas)
        .innerJoin(eventos, eq(eventos.id, pantallas.eventoId))
        .where(eq(pantallas.id, terminal.id)),
    );
    if (!pantalla) throw new AppError('TERMINAL_DESCONECTADA');
    if (puedeSinPin && !pantalla.pinCambioReto && pin === undefined) return SIN_PIN;
    const ahora = this.reloj.now();
    if (pantalla.bloqueadaHasta && pantalla.bloqueadaHasta > ahora) {
      throw new AppError('DEMASIADOS_INTENTOS', {
        detail: 'Demasiados PIN incorrectos. Espera 5 minutos.',
        meta: {
          reintentarEnSegundos: Math.ceil(
            (pantalla.bloqueadaHasta.getTime() - ahora.getTime()) / 1000,
          ),
        },
      });
    }
    // Sin PIN no hubo intento: no cuenta como fallo.
    if (pin === undefined) throw new AppError('PIN_INVALIDO');
    if (!pantalla.pinHash || !(await verifyPassword(pantalla.pinHash, pin))) {
      await this.recordFallo(terminal, pantalla.fallos + 1, ahora);
      throw new AppError('PIN_INVALIDO');
    }
    if (pantalla.fallos > 0) {
      await withOrganizacion(this.db, terminal.organizacionId, (tx) =>
        tx.update(pantallas).set({ pinFallos: 0 }).where(eq(pantallas.id, terminal.id)),
      );
    }
    return CON_PIN;
  }

  /** T-M202: que nadie "juegue" con la pantalla sin PIN: un cambio de reto cada 2 s. */
  private checkRitmo(pantallaId: string): void {
    const espera = this.cambiosDeReto.hit(pantallaId);
    if (espera > 0) {
      throw new AppError('DEMASIADOS_INTENTOS', {
        detail: 'Espera un momento antes de cambiar de reto otra vez.',
        meta: { reintentarEnSegundos: espera },
      });
    }
  }

  private async recordFallo(terminal: TerminalConectada, fallos: number, ahora: Date) {
    await withOrganizacion(this.db, terminal.organizacionId, (tx) =>
      tx
        .update(pantallas)
        .set(
          fallos >= FALLOS_PIN
            ? {
                pinFallos: 0,
                controlesBloqueadosHasta: new Date(ahora.getTime() + BLOQUEO_PIN_MS),
              }
            : { pinFallos: sql`${pantallas.pinFallos} + 1` },
        )
        .where(eq(pantallas.id, terminal.id)),
    );
  }

  private listRetos(tx: Tx, eventoId: string) {
    return tx
      .select({
        id: retos.id,
        numero: retos.numero,
        nombre: retos.nombre,
        lugarId: retos.lugarId,
        tipo: retos.tipo,
        estado: retos.estado,
        modoQr: retos.modoQr,
        disponibleDesde: retos.disponibleDesde,
        disponibleHasta: retos.disponibleHasta,
        entregados: retos.entregados,
        topeTotal: retos.topeTotal,
        topeEnStellar: retos.topeEnStellar,
        candadoQr: retos.candadoQr,
        varianteCuestionario: retos.varianteCuestionario,
        aperturaClave: retos.aperturaClave,
        claveAbiertaHasta: retos.claveAbiertaHasta,
        encuestaCerradaAt: retos.encuestaCerradaAt,
      })
      .from(retos)
      .where(eq(retos.eventoId, eventoId));
  }

  /** Los retos que se pueden elegir con *Cambiar de reto* (la regla vive en `libs/dominio`). */
  private getOpciones(
    filas: Awaited<ReturnType<ControlesPantallaService['listRetos']>>,
    lugarId: string | null,
    ahora: Date,
  ): { id: string; nombre: string; agotado: boolean }[] {
    return listRetosElegibles(filas, lugarId, ahora).map((r) => ({
      id: r.id,
      nombre: r.nombre,
      agotado: isRetoSinCupo(r),
    }));
  }
}

function errorRetoNoDisponible(): AppError {
  return new AppError('VALIDACION', {
    errors: [
      {
        field: 'retoId',
        code: 'NO_DISPONIBLE',
        message: 'Ese reto no es de este lugar o no está en horario.',
      },
    ],
  });
}

/** HU-M209: el reto llegó a su tope. */
function errorRetoAgotado(): AppError {
  return new AppError('VALIDACION', {
    errors: [{ field: 'retoId', code: 'AGOTADO', message: 'Ese reto ya llegó a su límite.' }],
  });
}
