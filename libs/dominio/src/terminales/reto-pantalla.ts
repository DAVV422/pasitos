import { isClaveAbierta } from '../cuestionarios/claves';
import { isEnPreparacion } from '../retos/preparacion';
import { hasQr, MODOS_QR } from '../retos/tipos';

/**
 * Qué reto muestra una pantalla (HU-314 §2 y HU-M205). Puro: lo usan `GET /sala/estado` y *Mis
 * pantallas*.
 *
 * 1. El reto fijado por el operador (HU-315), si sigue disponible.
 * 2. Si no, los retos activos con QR del lugar en horario, sin los fijados en otra pantalla del
 *    lugar, del de inicio más reciente al más viejo. Las pantallas sin reto fijado del lugar se
 *    reparten esos retos por su número: la primera, el primero; la segunda, el segundo… y si hay
 *    más pantallas que retos se vuelve a empezar (HU-M205).
 * 3. Si todos están fijados en otras pantallas, el primero de la agenda.
 * 4. Si ninguno está en horario, *En espera*, con el próximo.
 *
 * El tope no cuenta para el reparto: un reto agotado se queda en su pantalla (HU-M209).
 */
export type EstadoSala =
  | 'activa'
  | 'pausada'
  | 'agotado'
  /** T-M402: el reto todavía no entró en el contrato, o espera que suba su tope. */
  | 'preparando'
  /** HU-M407 §3: con candado, el QR aparece cuando el operador abre la palabra clave. */
  | 'por_abrir'
  | 'espera'
  | 'evento_no_activo';

export interface RetoDeSala {
  readonly id: string;
  /** Desempata el reparto entre retos que empiezan a la misma hora (HU-M205). */
  readonly numero?: number;
  readonly lugarId: string | null;
  readonly tipo: string;
  readonly estado: string;
  readonly modoQr: string;
  readonly disponibleDesde: Date | null;
  readonly disponibleHasta: Date | null;
  readonly entregados: number;
  readonly topeTotal: number;
  readonly topeEnStellar?: number | null;
  /** T-M405 y HU-M407 a HU-M409, en los cuestionarios. */
  readonly candadoQr?: boolean;
  readonly varianteCuestionario?: string | null;
  readonly aperturaClave?: string;
  readonly claveAbiertaHasta?: Date | null;
  readonly encuestaCerradaAt?: Date | null;
}

/** El evento de la pantalla. */
export interface EventoDeSala {
  readonly estado: string;
  readonly conContrato?: boolean;
}

export interface PantallaParaReto {
  /** Su lugar en el reparto entre las pantallas del lugar (HU-M205). */
  readonly numero?: number;
  readonly estado: string;
  readonly lugarId: string | null;
  /** El reto que fijó el operador (*Cambiar de reto*, HU-315). */
  readonly retoFijadoId: string | null;
}

/** Otra pantalla conectada del mismo lugar (HU-M205). */
export interface PantallaHermana {
  readonly numero: number;
  readonly retoFijadoId: string | null;
}

export interface RetoElegido<T extends RetoDeSala> {
  readonly estado: EstadoSala;
  readonly reto: T | null;
  readonly proximo: T | null;
}

function isMostrable(reto: RetoDeSala): boolean {
  return (
    reto.estado === 'activo' &&
    hasQr(reto) &&
    !reto.encuestaCerradaAt &&
    (MODOS_QR as readonly string[]).includes(reto.modoQr)
  );
}

export function isEnHorarioDeSala(reto: RetoDeSala, ahora: Date): boolean {
  return (
    (reto.disponibleDesde === null || reto.disponibleDesde <= ahora) &&
    (reto.disponibleHasta === null || reto.disponibleHasta > ahora)
  );
}

/** Ya no da puntos. Una encuesta agotada se sigue respondiendo (HU-M409): su QR no se quita. */
export function isRetoSinCupo(reto: RetoDeSala): boolean {
  return reto.varianteCuestionario !== 'encuesta' && reto.entregados >= reto.topeTotal;
}

/** Los que se pueden elegir con *Cambiar de reto* (HU-315): con QR, del lugar y en horario. */
export function listRetosElegibles<T extends RetoDeSala>(
  retos: readonly T[],
  lugarId: string | null,
  ahora: Date,
): T[] {
  return retos.filter(
    (r) =>
      lugarId !== null && r.lugarId === lugarId && isMostrable(r) && isEnHorarioDeSala(r, ahora),
  );
}

/** De inicio más reciente al más viejo; a la misma hora, por número. */
function compareAgenda(a: RetoDeSala, b: RetoDeSala): number {
  return (
    (b.disponibleDesde?.getTime() ?? 0) - (a.disponibleDesde?.getTime() ?? 0) ||
    (a.numero ?? 0) - (b.numero ?? 0)
  );
}

export function pickRetoDePantalla<T extends RetoDeSala>(
  pantalla: PantallaParaReto,
  retos: readonly T[],
  evento: EventoDeSala,
  ahora: Date,
  hermanas: readonly PantallaHermana[] = [],
): RetoElegido<T> {
  const mostrables = retos.filter(isMostrable);
  const delLugar = mostrables.filter(
    (r) => pantalla.lugarId !== null && r.lugarId === pantalla.lugarId,
  );
  const enHorario = delLugar.filter((r) => isEnHorarioDeSala(r, ahora)).sort(compareAgenda);
  const getFijado = (retoFijadoId: string | null) =>
    mostrables.find((r) => r.id === retoFijadoId && isEnHorarioDeSala(r, ahora));
  const fijado = getFijado(pantalla.retoFijadoId);
  const reto = fijado ?? pickDelReparto(pantalla, enHorario, hermanas, getFijado) ?? null;
  const proximo =
    delLugar
      .filter((r) => r.disponibleDesde !== null && r.disponibleDesde > ahora && r.id !== reto?.id)
      .sort(
        (a, b) => (a.disponibleDesde?.getTime() ?? 0) - (b.disponibleDesde?.getTime() ?? 0),
      )[0] ?? null;

  if (evento.estado !== 'en_curso') return { estado: 'evento_no_activo', reto, proximo };
  if (pantalla.estado === 'pausada') return { estado: 'pausada', reto, proximo };
  if (!reto) return { estado: 'espera', reto: null, proximo };
  if (isRetoSinCupo(reto)) return { estado: 'agotado', reto, proximo };
  const enRed = { ...reto, topeEnStellar: reto.topeEnStellar ?? null };
  if (isEnPreparacion(enRed, evento.conContrato ?? false)) {
    return { estado: 'preparando', reto, proximo };
  }
  const apertura = {
    aperturaClave: reto.aperturaClave ?? 'horario',
    claveAbiertaHasta: reto.claveAbiertaHasta ?? null,
  };
  if (!isClaveAbierta(apertura, ahora)) return { estado: 'por_abrir', reto, proximo };
  return { estado: 'activa', reto, proximo };
}

/**
 * HU-M205: el reto que le toca a una pantalla sin reto fijado. Una hermana cuenta como fijada solo
 * si su reto sigue disponible (si no, sigue la agenda como las demás).
 */
function pickDelReparto<T extends RetoDeSala>(
  pantalla: PantallaParaReto,
  enHorario: readonly T[],
  hermanas: readonly PantallaHermana[],
  getFijado: (retoFijadoId: string | null) => T | undefined,
): T | undefined {
  const fijadosEnHermanas = new Set(
    hermanas.flatMap((h) => {
      const reto = getFijado(h.retoFijadoId);
      return reto ? [reto.id] : [];
    }),
  );
  const candidatos = enHorario.filter((r) => !fijadosEnHermanas.has(r.id));
  if (candidatos.length === 0) return enHorario[0];
  const numero = pantalla.numero ?? 0;
  const posicion = hermanas.filter(
    (h) => getFijado(h.retoFijadoId) === undefined && h.numero < numero,
  ).length;
  return candidatos[posicion % candidatos.length];
}

/** Qué reto muestra cada pantalla de una lista (todas las del evento, cada una con sus hermanas). */
export function pickRetosDePantallas<
  T extends RetoDeSala,
  P extends PantallaParaReto & { readonly id: string; readonly numero: number },
>(
  pantallas: readonly P[],
  retos: readonly T[],
  evento: EventoDeSala,
  ahora: Date,
): Map<string, RetoElegido<T>> {
  return new Map(
    pantallas.map((p) => [
      p.id,
      pickRetoDePantalla(p, retos, evento, ahora, getHermanas(p, pantallas)),
    ]),
  );
}

/** Las demás pantallas conectadas del mismo lugar (HU-M205). */
export function getHermanas<P extends PantallaParaReto & { readonly id: string }>(
  pantalla: P,
  pantallas: readonly (P & { readonly numero: number })[],
): PantallaHermana[] {
  if (pantalla.lugarId === null) return [];
  return pantallas
    .filter(
      (p) => p.id !== pantalla.id && p.lugarId === pantalla.lugarId && p.estado !== 'desconectada',
    )
    .map((p) => ({ numero: p.numero, retoFijadoId: p.retoFijadoId }));
}
