import { outbox, type Tx } from '@pasitos/db';
import {
  AppError,
  describeFueraDeOrden,
  getFechaCompletada,
  getRutaPendiente,
  isOcultoDescubierto,
  isRutaPerdida,
  listAnterioresPendientes,
  resolveRuta,
  type Cumplidos,
  type ReglaRuta,
  type RetoConCupo,
} from '@pasitos/dominio';
import { and, eq, inArray, isNull } from 'drizzle-orm';
import { uuidv7 } from 'uuidv7';
import { LibroService } from './libro.service';
import { RutasRepository, type RutaDelEvento } from './rutas.repository';

/** Los avisos de `outbox` que procesa el evaluador de rutas del trabajador (T-M403 §3 y §5). */
export const AVISOS_RUTA = ['reto.cumplido', 'ruta.cambiada'] as const;

/** Con el evento en estos estados se acredita: el reto que la completó fue válido. */
const ESTADOS_QUE_ACREDITAN = new Set(['en_curso', 'pausado']);

/** Lo que cierra el aviso sin reintentar. */
const DEFINITIVOS = new Set([
  'RETO_YA_COMPLETADO',
  'TOPE_ALCANZADO',
  'TOPE_PUNTOS_PERSONA',
  'RETO_NO_DISPONIBLE',
]);

const NINGUNO: ReadonlySet<string> = new Set();
const SIN_CUMPLIR: Cumplidos = new Map();

/** Una persona que ya cumple una ruta y todavía no la tiene. */
export interface RutaPorDar {
  readonly ruta: RutaDelEvento;
  readonly asistenteId: string;
  readonly completadaAt: Date;
}

export interface RutaGanada {
  readonly movimientoId: string;
  readonly nombre: string;
}

export interface VistaRutas {
  readonly rutas: readonly { readonly ruta: RutaDelEvento; readonly regla: ReglaRuta }[];
  readonly retos: readonly RetoConCupo[];
  readonly cumplidos: Cumplidos;
  /** HU-M409: con las encuestas que respondió y esperan un cupo. Solo para saber si perdió el orden. */
  readonly hechosEnOrden: Cumplidos;
  /** HU-M404: los que esta persona todavía no puede ver. */
  readonly ocultos: ReadonlySet<string>;
}

export interface ProgresoRuta {
  readonly ruta: { readonly id: string; readonly nombre: string };
  /** Cuántas personas la completaron. */
  readonly completaron: number;
  /** Cuántas personas tienen exactamente `sellos` retos, de 1 al total. */
  readonly embudo: readonly { readonly sellos: number; readonly personas: number }[];
  readonly retos: readonly {
    readonly id: string;
    readonly nombre: string;
    readonly personas: number;
  }[];
}

/**
 * Las rutas (T-M403): quién las cumple, a quién se le acreditan y qué pasa con el orden. Solo
 * decide *cuándo*: los puntos, el tope y el sellado siguen siendo de `LibroService`.
 */
export class RutasService {
  constructor(
    private readonly libro: LibroService = new LibroService(),
    readonly repositorio: RutasRepository = new RutasRepository(),
  ) {}

  /**
   * Quienes cumplen alguna ruta y no la tienen, por la hora en que la completaron. Con
   * `asistenteId`, solo esa persona; con `rutaId`, solo esa ruta.
   */
  async findPorDar(
    tx: Tx,
    eventoId: string,
    ahora: Date,
    filtros: { asistenteId?: string | undefined; rutaId?: string | undefined } = {},
  ): Promise<RutaPorDar[]> {
    const rutas = (await this.repositorio.listRutas(tx, eventoId)).filter(
      (r) =>
        (!filtros.rutaId || r.id === filtros.rutaId) &&
        !(r.disponibleDesde && r.disponibleDesde > ahora),
    );
    if (rutas.length === 0) return [];
    const { asistenteId } = filtros;
    const cumplidos = await this.repositorio.listCumplidos(tx, eventoId, asistenteId);
    if (cumplidos.size === 0) return [];
    const retos = await this.repositorio.listRetos(tx, eventoId);
    const grupos = await this.repositorio.listGrupos(tx, eventoId, asistenteId);
    const vigentes = await this.repositorio.listVigentes(tx, eventoId, asistenteId);
    const porDar: RutaPorDar[] = [];
    for (const ruta of rutas) {
      const yaLaTienen = await this.repositorio.listConRuta(tx, ruta.id, asistenteId);
      const resolver = createResolver(ruta, retos);
      for (const [persona, suyos] of cumplidos) {
        if (yaLaTienen.has(persona) || !vigentes.has(persona)) continue;
        const susGrupos = grupos.get(persona) ?? NINGUNO;
        if (ruta.grupoId && !susGrupos.has(ruta.grupoId)) continue;
        const completadaAt = getFechaCompletada(resolver(susGrupos), suyos);
        // Fuera de horario cuenta la hora en que la completó, no la de esta revisión.
        const aTiempo = !(
          ruta.disponibleHasta &&
          completadaAt &&
          completadaAt > ruta.disponibleHasta
        );
        if (completadaAt && aTiempo) porDar.push({ ruta, asistenteId: persona, completadaAt });
      }
    }
    return porDar.sort((a, b) => a.completadaAt.getTime() - b.completadaAt.getTime());
  }

  /**
   * Acredita la ruta en la transacción de quien llama. `false` si no corresponde (ya la tiene, se
   * agotó, llegó a su tope de puntos). Otro error se lanza: quien llama lo reintenta. Una ruta
   * anulada no se vuelve a dar: su participación queda.
   */
  async grant(tx: Tx, { ruta, asistenteId }: RutaPorDar): Promise<boolean> {
    try {
      await tx.transaction(async (punto) => {
        const { movimiento, saldo } = await this.libro.addMovimiento(punto, {
          eventoId: ruta.eventoId,
          asistenteId,
          tipo: 'reto',
          origen: 'sistema',
          retoId: ruta.id,
        });
        await punto.insert(outbox).values({
          id: uuidv7(),
          tipo: 'ruta.completada',
          eventoId: ruta.eventoId,
          payload: {
            eventoId: ruta.eventoId,
            asistenteId,
            rutaId: ruta.id,
            nombre: ruta.nombre,
            puntos: movimiento.puntos,
            saldo,
          },
        });
      });
      return true;
    } catch (error) {
      if (error instanceof AppError && DEFINITIVOS.has(error.code)) return false;
      throw error;
    }
  }

  /** Como `grant`, pero sin dejar que el evento se cierre mientras acredita. */
  async grantSiAbierto(tx: Tx, porDar: RutaPorDar): Promise<boolean> {
    const estado = await this.repositorio.lockEstadoEvento(tx, porDar.ruta.eventoId);
    return ESTADOS_QUE_ACREDITAN.has(estado ?? '') ? this.grant(tx, porDar) : false;
  }

  /**
   * Al cerrar el evento, antes de vencer los saldos: las rutas ya completadas que esperaban su
   * turno. Quien llama ya bloqueó el evento. Los avisos quedan sin marcar: el trabajador ve el
   * evento cerrado y los descarta (marcarlos aquí podría trabarse con él).
   */
  async grantPendientes(tx: Tx, eventoId: string, ahora: Date): Promise<number> {
    const avisos = await tx
      .select({ tipo: outbox.tipo, payload: outbox.payload })
      .from(outbox)
      .where(
        and(
          eq(outbox.eventoId, eventoId),
          inArray(outbox.tipo, [...AVISOS_RUTA]),
          isNull(outbox.procesadoAt),
        ),
      );
    if (avisos.length === 0) return 0;
    const personas = new Set(
      avisos.map((a) =>
        a.tipo === 'reto.cumplido'
          ? String((a.payload as { asistenteId?: unknown }).asistenteId)
          : null,
      ),
    );
    const porDar = await this.findPorDar(tx, eventoId, ahora);
    let dadas = 0;
    for (const una of porDar) {
      if (!personas.has(null) && !personas.has(una.asistenteId)) continue;
      try {
        if (await this.grant(tx, una)) dadas += 1;
      } catch (error) {
        // Una ruta que todavía no entró en Stellar no puede frenar el cierre.
        if (!(error instanceof AppError)) throw error;
      }
    }
    return dadas;
  }

  /**
   * T-M403 §6: un reto antes de su turno en una ruta en orden. Lanza `RETO_FUERA_DE_ORDEN` y no
   * gasta nada, salvo que la persona acepte perder la ruta. No pregunta si ya cumplió el reto, si
   * ya perdió la ruta o si ya la tiene.
   */
  async checkOrden(
    tx: Tx,
    datos: {
      eventoId: string;
      asistenteId: string;
      retoId: string;
      acepta?: boolean;
      meta?: () => Record<string, unknown>;
    },
  ): Promise<void> {
    const { eventoId, asistenteId, retoId } = datos;
    if (datos.acepta || !(await this.repositorio.isEnRutaEnOrden(tx, retoId))) return;
    const suyos = await this.withEspera(
      tx,
      eventoId,
      asistenteId,
      await this.getCumplidosDe(tx, eventoId, asistenteId),
    );
    if (suyos.has(retoId)) return;
    const rutas = (await this.repositorio.listRutas(tx, eventoId)).filter(
      (r) => r.enOrden && r.items.some((i) => i.retoId === retoId),
    );
    const retos = await this.repositorio.listRetos(tx, eventoId);
    const grupos = await this.getGruposDe(tx, eventoId, asistenteId);
    const pierde: RutaDelEvento[] = [];
    const anteriores: string[] = [];
    for (const ruta of rutas) {
      if (ruta.grupoId && !grupos.has(ruta.grupoId)) continue;
      const regla = resolveRuta(ruta, retos, grupos);
      const faltan = listAnterioresPendientes(regla, suyos, retoId);
      if (faltan.length === 0 || isRutaPerdida(regla, suyos)) continue;
      if ((await this.repositorio.listConRuta(tx, ruta.id, asistenteId)).size > 0) continue;
      pierde.push(ruta);
      anteriores.push(...faltan);
    }
    if (pierde.length === 0) return;
    const { puntos, nombrePuntos } = await this.repositorio.getPuntosReto(tx, retoId);
    const enRevision = await this.repositorio.hasFotoEnRevision(tx, asistenteId, anteriores);
    const pregunta = describeFueraDeOrden(puntos, nombrePuntos, pierde);
    throw new AppError('RETO_FUERA_DE_ORDEN', {
      detail: enRevision
        ? `${pregunta} Tu foto de un reto anterior está en revisión: puedes esperar a que la aprueben.`
        : pregunta,
      meta: {
        puntos,
        rutas: pierde.map((r) => ({ nombre: r.nombre, puntos: r.puntos })),
        ...datos.meta?.(),
      },
    });
  }

  /**
   * HU-M406 §2: por cada movimiento de la persona, las rutas que ganó con él y que **sin él ya no
   * cumpliría**. Una ruta dada a mano sin cumplirla no depende de ninguno.
   */
  async mapDependientes(
    tx: Tx,
    eventoId: string,
    asistenteId: string,
  ): Promise<ReadonlyMap<string, readonly RutaGanada[]>> {
    const dependientes = new Map<string, readonly RutaGanada[]>();
    const rutas = await this.repositorio.listRutas(tx, eventoId, { soloActivas: false });
    if (rutas.length === 0) return dependientes;
    const vigentes = await this.repositorio.listVigentesDe(tx, eventoId, asistenteId);
    const suyas = rutas.flatMap((ruta) => {
      const ganada = vigentes.find((m) => m.retoId === ruta.id);
      return ganada ? [{ ruta, movimientoId: ganada.id }] : [];
    });
    if (suyas.length === 0) return dependientes;
    const cumplidos = await this.getCumplidosDe(tx, eventoId, asistenteId);
    const retos = await this.repositorio.listRetos(tx, eventoId);
    const grupos = await this.getGruposDe(tx, eventoId, asistenteId);
    const conRegla = suyas
      .map((s) => ({ ...s, regla: resolveRuta(s.ruta, retos, grupos) }))
      .filter((s) => getRutaPendiente(s.regla, cumplidos) === null);
    for (const { id, retoId } of vigentes) {
      // Con varias veces por persona, el reto sigue cumplido aunque se anule una.
      if (!retoId || vigentes.filter((m) => m.retoId === retoId).length > 1) continue;
      const sinEl = new Map([...cumplidos].filter(([otro]) => otro !== retoId));
      const pierde = conRegla.filter(
        (s) => s.regla.cuentan.includes(retoId) && getRutaPendiente(s.regla, sinEl) !== null,
      );
      if (pierde.length === 0) continue;
      dependientes.set(
        id,
        pierde.map(({ movimientoId, ruta }) => ({ movimientoId, nombre: ruta.nombre })),
      );
    }
    return dependientes;
  }

  async listDependientes(tx: Tx, movimientoId: string): Promise<readonly RutaGanada[]> {
    const original = await this.repositorio.getMovimiento(tx, movimientoId);
    if (!original) return [];
    const todas = await this.mapDependientes(tx, original.eventoId, original.asistenteId);
    return todas.get(movimientoId) ?? [];
  }

  /**
   * Las rutas activas como las ve una persona (HU-M405) y los retos ocultos que todavía no
   * descubrió. Sin rutas ni ocultos, casi no consulta nada.
   */
  async getVista(tx: Tx, eventoId: string, asistenteId: string): Promise<VistaRutas> {
    const delEvento = await this.repositorio.listRutas(tx, eventoId, { soloActivas: false });
    if (delEvento.length === 0 && !(await this.repositorio.hasOcultos(tx, eventoId))) {
      return {
        rutas: [],
        retos: [],
        cumplidos: SIN_CUMPLIR,
        hechosEnOrden: SIN_CUMPLIR,
        ocultos: NINGUNO,
      };
    }
    const retos = await this.repositorio.listRetos(tx, eventoId);
    const cumplidos = await this.getCumplidosDe(tx, eventoId, asistenteId);
    const grupos = await this.getGruposDe(tx, eventoId, asistenteId);
    const hechos = await this.repositorio.listHechos(tx, asistenteId);
    const rutas = delEvento
      .filter((r) => !r.grupoId || grupos.has(r.grupoId))
      .map((ruta) => ({ ruta, regla: resolveRuta(ruta, retos, grupos) }));
    const activas = rutas.filter((r) => r.ruta.estado === 'activo');
    const hechosEnOrden = await this.withEspera(tx, eventoId, asistenteId, cumplidos);
    const ocultos = retos.filter(
      (r) =>
        r.oculto &&
        !hechos.has(r.id) &&
        !activas.some(({ regla }) => isOcultoDescubierto(regla, hechosEnOrden, r.id)),
    );
    return { rutas, retos, cumplidos, hechosEnOrden, ocultos: new Set(ocultos.map((r) => r.id)) };
  }

  /** HU-M406 §1: el embudo, sin anulados ni personas sacadas. */
  async getProgreso(tx: Tx, eventoId: string, rutaId: string): Promise<ProgresoRuta | null> {
    const ruta = (await this.repositorio.listRutas(tx, eventoId, { soloActivas: false })).find(
      (r) => r.id === rutaId,
    );
    if (!ruta) return null;
    const retos = await this.repositorio.listRetos(tx, eventoId);
    const cumplidos = await this.repositorio.listCumplidos(tx, eventoId);
    const grupos = await this.repositorio.listGrupos(tx, eventoId);
    const vigentes = await this.repositorio.listVigentes(tx, eventoId);
    const resolver = createResolver(ruta, retos);
    // Lo que puede contar para alguien, en el orden de la ruta.
    const todos = resolveRuta(
      ruta,
      retos,
      new Set(retos.flatMap((r) => (r.grupoId ? [r.grupoId] : []))),
    ).cuentan;
    const porSellos = new Map<number, number>();
    const porReto = new Map<string, number>();
    let completaron = 0;
    for (const [persona, suyos] of cumplidos) {
      if (!vigentes.has(persona)) continue;
      if (suyos.has(ruta.id)) completaron += 1;
      const susGrupos = grupos.get(persona) ?? NINGUNO;
      if (ruta.grupoId && !susGrupos.has(ruta.grupoId)) continue;
      const sellos = resolver(susGrupos).cuentan.filter((id) => suyos.has(id));
      if (sellos.length > 0) porSellos.set(sellos.length, (porSellos.get(sellos.length) ?? 0) + 1);
      for (const id of sellos) porReto.set(id, (porReto.get(id) ?? 0) + 1);
    }
    const nombres = new Map(retos.map((r) => [r.id, r.nombre]));
    return {
      ruta: { id: ruta.id, nombre: ruta.nombre },
      completaron,
      embudo: todos.map((_, i) => ({ sellos: i + 1, personas: porSellos.get(i + 1) ?? 0 })),
      retos: todos.map((id) => ({
        id,
        nombre: nombres.get(id) ?? '',
        personas: porReto.get(id) ?? 0,
      })),
    };
  }

  async getCumplidosDe(tx: Tx, eventoId: string, asistenteId: string): Promise<Cumplidos> {
    const todos = await this.repositorio.listCumplidos(tx, eventoId, asistenteId);
    return todos.get(asistenteId) ?? SIN_CUMPLIR;
  }

  /** Responder una encuesta agotada cuenta para el orden, aunque los puntos no hayan llegado. */
  private async withEspera(
    tx: Tx,
    eventoId: string,
    asistenteId: string,
    cumplidos: Cumplidos,
  ): Promise<Cumplidos> {
    const esperando = await this.repositorio.listEsperandoCupo(tx, eventoId, asistenteId);
    return esperando.size === 0 ? cumplidos : new Map([...cumplidos, ...esperando]);
  }

  async getGruposDe(tx: Tx, eventoId: string, asistenteId: string): Promise<ReadonlySet<string>> {
    const todos = await this.repositorio.listGrupos(tx, eventoId, asistenteId);
    return todos.get(asistenteId) ?? NINGUNO;
  }
}

/** Resuelve la ruta una vez por combinación de grupos: hay pocas y muchas personas. */
function createResolver(ruta: RutaDelEvento, retos: readonly RetoConCupo[]) {
  const guardadas = new Map<string, ReglaRuta>();
  return (grupos: ReadonlySet<string>): ReglaRuta => {
    const clave = [...grupos].sort().join(',');
    let regla = guardadas.get(clave);
    if (!regla) {
      regla = resolveRuta(ruta, retos, grupos);
      guardadas.set(clave, regla);
    }
    return regla;
  };
}

/** Algo cambió sin que nadie escanee: el trabajador vuelve a revisar (T-M403 §5). */
export async function notifyRutaCambiada(
  tx: Tx,
  eventoId: string,
  filtros: { rutaId?: string; asistenteId?: string } = {},
): Promise<void> {
  await tx.insert(outbox).values({
    id: uuidv7(),
    tipo: 'ruta.cambiada',
    eventoId,
    payload: { eventoId, ...filtros },
  });
}
