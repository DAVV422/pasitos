import { randomBytes } from 'node:crypto';
import { and, eq, inArray, isNull, ne } from 'drizzle-orm';
import {
  eventos,
  lugares,
  pantallas,
  qrEmitidos,
  qrRegistro,
  retos,
  withOrganizacion,
  type Cifrador,
  type Db,
} from '@pasitos/db';
import {
  AppError,
  listRetosElegibles,
  isEnHorarioDeSala,
  isRetoSinCupo,
  pickRetosDePantallas,
  isModoPorFranja,
  type EstadoSala,
  type ModoQr,
  type RetoDeSala,
} from '@pasitos/dominio';
import { getFranjaQr } from '@pasitos/firmas';
import { uuidv7 } from 'uuidv7';
import type { Reloj } from '../auth/sesiones.service';
import type { TerminalConectada } from '../terminales/conexion.service';
import { buildCodigoCorto, FRANJAS_ADELANTE } from './codigos';
import { countTanda } from './tanda';

/** `GET /sala/estado` (HU-314 §2): todo lo que la tablet necesita para armar su QR. */
export interface EstadoSalaApi {
  readonly pantalla: {
    readonly id: string;
    readonly numero: number;
    readonly nombre: string;
    readonly lugar: string | null;
  };
  readonly estado: EstadoSala;
  readonly reto: {
    readonly id: string;
    readonly numero: number;
    readonly nombre: string;
    readonly puntos: number;
    readonly modo: string;
    readonly rotacionSegundos: number;
    readonly entregados: number;
    readonly tope: number;
    /** HU-M402: cuántos entran en esta tanda y cuántos ya entraron. */
    readonly tanda: { readonly limite: number; readonly usados: number } | null;
    /** HU-M403: si muestra el código para escribir (se pide a `/sala/codigos`). */
    readonly codigoCorto: boolean;
    /** T-M405: el QR abre el reto para responder, no da los puntos. */
    readonly candado: boolean;
    /** HU-M407 §3: hasta cuándo está abierta, para volver a pedir el estado a esa hora. */
    readonly claveAbiertaHasta: string | null;
  } | null;
  /**
   * HU-M407 §3: un reto del lugar, sin QR, que el operador abrió: *"¡Ya puedes escribir la palabra
   * clave!"*. Nunca la palabra.
   */
  readonly claveAbierta: { readonly nombre: string; readonly hasta: string } | null;
  /** HU-M401: el QR que mostró el operador, mientras vale. */
  readonly demanda: { readonly nonce: string; readonly venceAt: number } | null;
  readonly proximo: { readonly nombre: string; readonly desde: string } | null;
  readonly epoca: number;
  /** Para que la tablet calcule la franja con la hora del servidor. */
  readonly horaServidor: number;
  readonly evento: { readonly estado: string; readonly nombre: string };
  /**
   * HU-319: con un QR de registro asignado, la tablet muestra ese QR en vez del de los retos (la
   * franja la pide aparte, a `/sala/registro/franja`).
   */
  readonly modo: 'reto' | 'registro';
  readonly registro: { readonly nombre: string; readonly registros: number } | null;
  /**
   * HU-315: los retos que se pueden elegir con *Cambiar de reto*. HU-M206: con la pantalla que lo
   * muestra (esta u otra del lugar) y si se agotó.
   */
  readonly opciones: readonly OpcionReto[];
  /** Si el operador fijó un reto (si no, sigue la agenda). */
  readonly fijado: boolean;
  /** T-M202: si cambiar de reto (y abrir otra pestaña) pide el PIN. */
  readonly pinCambioReto: boolean;
  /** HU-M207: si es una pestaña abierta desde otra pantalla. */
  readonly pestana: boolean;
}

/** `GET /sala/codigos` (HU-M403). */
export interface CodigosSala {
  readonly reto: string | null;
  readonly epoca: number;
  readonly items: readonly { readonly franja: number; readonly codigo: string }[];
}

export interface OpcionReto {
  readonly id: string;
  readonly nombre: string;
  readonly enPantalla: { readonly numero: number; readonly nombre: string } | null;
  readonly agotado: boolean;
}

export interface QrEmitido {
  readonly reto: string;
  readonly modo: ModoQr;
  readonly epoca: number;
  readonly franja?: number | undefined;
  readonly nonce?: string | undefined;
  readonly inicioAt: string;
  readonly finAt?: string | undefined;
  readonly finMotivo?: 'vencio' | 'usado' | 'invalidado' | 'pausa' | undefined;
}

/** La pantalla de sala (HU-314): qué reto muestra y qué QR mostró. */
export class SalaService {
  constructor(
    private readonly db: Db,
    private readonly reloj: Reloj,
    private readonly cifrador: Cifrador,
  ) {}

  getEstado(terminal: TerminalConectada): Promise<EstadoSalaApi> {
    if (terminal.tipo !== 'pantalla') throw new AppError('TERMINAL_DESCONECTADA');
    return withOrganizacion(this.db, terminal.organizacionId, async (tx) => {
      const [pantalla] = await tx
        .select({
          id: pantallas.id,
          numero: pantallas.numero,
          nombre: pantallas.nombre,
          estado: pantallas.estado,
          epoca: pantallas.epoca,
          lugarId: pantallas.lugarId,
          retoFijadoId: pantallas.retoActualId,
          demandaNonce: pantallas.demandaNonce,
          demandaRetoId: pantallas.demandaRetoId,
          demandaVenceAt: pantallas.demandaVenceAt,
          pantallaMadreId: pantallas.pantallaMadreId,
          lugar: lugares.nombre,
          eventoEstado: eventos.estado,
          eventoNombre: eventos.nombre,
          contratoId: eventos.contratoId,
          pinCambioReto: eventos.pinCambioReto,
        })
        .from(pantallas)
        .innerJoin(eventos, eq(eventos.id, pantallas.eventoId))
        .leftJoin(lugares, eq(lugares.id, pantallas.lugarId))
        .where(eq(pantallas.id, terminal.id));
      if (!pantalla) throw new AppError('TERMINAL_DESCONECTADA');
      const filas = await tx
        .select({
          id: retos.id,
          numero: retos.numero,
          nombre: retos.nombre,
          puntos: retos.puntos,
          lugarId: retos.lugarId,
          tipo: retos.tipo,
          estado: retos.estado,
          modoQr: retos.modoQr,
          rotacionSegundos: retos.rotacionSegundos,
          usosLimite: retos.usosLimite,
          codigoCorto: retos.codigoCorto,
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
        .where(eq(retos.eventoId, terminal.evento.id));
      const [registro] = await tx
        .select({ nombre: qrRegistro.nombre, registros: qrRegistro.registros })
        .from(qrRegistro)
        .where(and(eq(qrRegistro.pantallaId, pantalla.id), eq(qrRegistro.estado, 'activo')));
      // HU-M205: las demás pantallas conectadas del lugar, para repartirse los retos.
      const hermanas = pantalla.lugarId
        ? await tx
            .select({
              id: pantallas.id,
              numero: pantallas.numero,
              nombre: pantallas.nombre,
              estado: pantallas.estado,
              lugarId: pantallas.lugarId,
              retoFijadoId: pantallas.retoActualId,
            })
            .from(pantallas)
            .where(
              and(
                eq(pantallas.eventoId, terminal.evento.id),
                eq(pantallas.lugarId, pantalla.lugarId),
                ne(pantallas.id, pantalla.id),
                ne(pantallas.estado, 'desconectada'),
              ),
            )
        : [];
      const ahora = this.reloj.now();
      const delLugar = [pantalla, ...hermanas];
      const elegidos = pickRetosDePantallas(
        delLugar,
        filas,
        { estado: pantalla.eventoEstado, conContrato: pantalla.contratoId !== null },
        ahora,
      );
      const elegido = elegidos.get(pantalla.id) ?? {
        estado: 'espera' as const,
        reto: null,
        proximo: null,
      };
      const reto = elegido.reto;
      const tanda =
        reto?.modoQr === 'usos_limitados' && reto.usosLimite !== null
          ? {
              limite: reto.usosLimite,
              usados: await countTanda(tx, {
                pantallaId: pantalla.id,
                retoId: reto.id,
                epoca: pantalla.epoca,
              }),
            }
          : null;
      // HU-M206: qué pantalla muestra cada reto (esta primero).
      const enPantalla = (retoId: string) => {
        const p = delLugar.find((d) => elegidos.get(d.id)?.reto?.id === retoId);
        return p ? { numero: p.numero, nombre: p.nombre } : null;
      };
      return {
        pantalla: {
          id: pantalla.id,
          numero: pantalla.numero,
          nombre: pantalla.nombre,
          lugar: pantalla.lugar,
        },
        estado: elegido.estado,
        reto: reto
          ? {
              id: reto.id,
              numero: reto.numero,
              nombre: reto.nombre,
              puntos: reto.puntos,
              modo: reto.modoQr,
              rotacionSegundos: reto.rotacionSegundos,
              entregados: reto.entregados,
              tope: reto.topeTotal,
              tanda,
              codigoCorto: reto.codigoCorto && reto.modoQr === 'por_tiempo',
              candado: reto.candadoQr,
              claveAbiertaHasta:
                reto.aperturaClave === 'manual' &&
                reto.claveAbiertaHasta &&
                reto.claveAbiertaHasta > ahora
                  ? reto.claveAbiertaHasta.toISOString()
                  : null,
            }
          : null,
        claveAbierta: toClaveAbierta(filas, pantalla, ahora),
        demanda:
          reto?.modoQr === 'bajo_demanda' &&
          pantalla.demandaRetoId === reto.id &&
          pantalla.demandaNonce &&
          pantalla.demandaVenceAt &&
          pantalla.demandaVenceAt > ahora
            ? { nonce: pantalla.demandaNonce, venceAt: pantalla.demandaVenceAt.getTime() }
            : null,
        proximo: elegido.proximo?.disponibleDesde
          ? {
              nombre: elegido.proximo.nombre,
              desde: elegido.proximo.disponibleDesde.toISOString(),
            }
          : null,
        epoca: pantalla.epoca,
        horaServidor: ahora.getTime(),
        evento: { estado: pantalla.eventoEstado, nombre: pantalla.eventoNombre },
        modo: registro ? 'registro' : 'reto',
        registro: registro ?? null,
        opciones: listRetosElegibles(filas, pantalla.lugarId, ahora).map((r) => ({
          id: r.id,
          nombre: r.nombre,
          enPantalla: enPantalla(r.id),
          agotado: isRetoSinCupo(r),
        })),
        fijado: pantalla.retoFijadoId !== null,
        pinCambioReto: pantalla.pinCambioReto,
        pestana: pantalla.pantallaMadreId !== null,
      };
    });
  }

  /**
   * HU-M403: los códigos para escribir de las próximas franjas. Vacío si el reto que está en la
   * pantalla no los usa.
   */
  async getCodigos(terminal: TerminalConectada): Promise<CodigosSala> {
    const { estado, reto, epoca, horaServidor } = await this.getEstado(terminal);
    if (estado !== 'activa' || !reto?.codigoCorto) {
      return { reto: reto?.id ?? null, epoca, items: [] };
    }
    const secreto = await withOrganizacion(this.db, terminal.organizacionId, async (tx) => {
      const leer = async () => {
        const [fila] = await tx
          .select({ cifrado: pantallas.codigoSecretoCifrado })
          .from(pantallas)
          .where(eq(pantallas.id, terminal.id));
        return fila?.cifrado ?? null;
      };
      const guardado = await leer();
      if (guardado) return this.cifrador.decrypt(guardado);
      // La primera vez. Si otro pedido lo creó a la vez, vale el suyo.
      await tx
        .update(pantallas)
        .set({ codigoSecretoCifrado: this.cifrador.encrypt(randomBytes(32)) })
        .where(and(eq(pantallas.id, terminal.id), isNull(pantallas.codigoSecretoCifrado)));
      const creado = await leer();
      if (!creado) throw new AppError('TERMINAL_DESCONECTADA');
      return this.cifrador.decrypt(creado);
    });
    const actual = getFranjaQr(horaServidor, reto.rotacionSegundos);
    return {
      reto: reto.id,
      epoca,
      items: Array.from({ length: FRANJAS_ADELANTE }, (_, i) => {
        const franja = actual + i;
        return { franja, codigo: buildCodigoCorto(secreto, { reto: reto.numero, epoca, franja }) };
      }),
    };
  }

  /**
   * Lo que mostró la tablet, en tandas (HU-314 §3.6). Los retos tienen que ser del evento de la
   * pantalla; lo demás se descarta.
   */
  recordEmitidos(
    terminal: TerminalConectada,
    items: readonly QrEmitido[],
  ): Promise<{ guardados: number }> {
    if (terminal.tipo !== 'pantalla') throw new AppError('TERMINAL_DESCONECTADA');
    return withOrganizacion(this.db, terminal.organizacionId, async (tx) => {
      const ids = [...new Set(items.map((i) => i.reto))];
      const validos = new Set(
        ids.length === 0
          ? []
          : (
              await tx
                .select({ id: retos.id })
                .from(retos)
                .where(and(eq(retos.eventoId, terminal.evento.id), inArray(retos.id, ids)))
            ).map((r) => r.id),
      );
      const filas = items
        .filter((i) => validos.has(i.reto))
        .map((i) => ({
          id: uuidv7(),
          organizacionId: terminal.organizacionId,
          eventoId: terminal.evento.id,
          pantallaId: terminal.id,
          retoId: i.reto,
          modo: i.modo,
          epoca: i.epoca,
          franja: isModoPorFranja(i.modo) ? (i.franja ?? null) : null,
          nonce: isModoPorFranja(i.modo) ? null : (i.nonce ?? null),
          inicioAt: new Date(i.inicioAt),
          finAt: i.finAt ? new Date(i.finAt) : null,
          finMotivo: i.finMotivo ?? null,
        }))
        .filter((f) => (f.franja === null) !== (f.nonce === null));
      if (filas.length > 0) await tx.insert(qrEmitidos).values(filas);
      return { guardados: filas.length };
    });
  }
}

/** El reto de palabra clave **sin candado** que está abierto ahora en el lugar de la pantalla. */
function toClaveAbierta(
  filas: readonly (RetoDeSala & { readonly nombre: string })[],
  pantalla: { readonly lugarId: string | null; readonly eventoEstado: string },
  ahora: Date,
): { nombre: string; hasta: string } | null {
  if (pantalla.eventoEstado !== 'en_curso' || pantalla.lugarId === null) return null;
  const reto = filas.find(
    (r) =>
      r.varianteCuestionario === 'clave' &&
      !r.candadoQr &&
      r.aperturaClave === 'manual' &&
      r.lugarId === pantalla.lugarId &&
      r.estado === 'activo' &&
      isEnHorarioDeSala(r, ahora) &&
      !!r.claveAbiertaHasta &&
      r.claveAbiertaHasta > ahora,
  );
  return reto?.claveAbiertaHasta
    ? { nombre: reto.nombre, hasta: reto.claveAbiertaHasta.toISOString() }
    : null;
}
