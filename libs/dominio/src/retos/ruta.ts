/**
 * Rutas (T-M403): un reto que **se cumple solo** cuando la persona cumple otros. La regla es pura y
 * la usan el trabajador (para acreditar), el API (para el progreso), la app y el panel (la frase).
 */
export const REGLAS_RUTA = ['seleccion', 'todos', 'cualquiera'] as const;
export type TipoReglaRuta = (typeof REGLAS_RUTA)[number];

export const MINIMO_RETOS_RUTA = 2;
export const MAXIMO_RETOS_RUTA = 30;
/** En *Todos los retos* y *Cualquier reto*. */
export const MAXIMO_OBLIGATORIOS_RUTA = 10;
export const MAXIMO_CUALQUIERA_RUTA = 50;

export const NOMBRES_REGLA_RUTA: Readonly<
  Record<TipoReglaRuta, { readonly titulo: string; readonly cuando: string }>
> = {
  seleccion: {
    titulo: 'Estos retos',
    cuando: 'Los eliges uno por uno. Sirve para recorrer stands o para una búsqueda del tesoro.',
  },
  todos: {
    titulo: 'Todos los retos',
    cuando: 'Todos los del evento o los de un filtro. Los que agregues después entran solos.',
  },
  cualquiera: {
    titulo: 'Cualquier reto',
    cuando: 'La persona elige cuáles: solo importa cuántos.',
  },
};

/** El filtro de *Todos los retos* y *Cualquier reto*. Vacío = todo el evento. */
export interface FiltroRuta {
  readonly sponsorId?: string | null | undefined;
  readonly lugarIds?: readonly string[] | undefined;
  readonly tipos?: readonly string[] | undefined;
}

export interface ItemRuta {
  readonly retoId: string;
  readonly obligatorio: boolean;
}

/** Lo que hace falta de una ruta para saber qué retos cuentan. `items`, en el orden elegido. */
export interface RutaConfigurada {
  readonly regla: TipoReglaRuta;
  readonly minimo: number | null;
  readonly enOrden: boolean;
  readonly filtro: FiltroRuta;
  readonly items: readonly ItemRuta[];
}

export interface RetoDeRuta {
  readonly id: string;
  readonly tipo: string;
  readonly estado: string;
  readonly sponsorId: string | null;
  readonly lugarId: string | null;
  readonly grupoId: string | null;
  readonly oculto: boolean;
  /** T-M405. */
  readonly candadoQr?: boolean;
}

/** La regla ya resuelta para una persona. */
export interface ReglaRuta {
  readonly regla: TipoReglaRuta;
  readonly cuentan: readonly string[];
  readonly obligatorios: readonly string[];
  /** `null` = todos los que cuentan. */
  readonly minimo: number | null;
  readonly enOrden: boolean;
}

/** Los retos que ya cumplió, con la primera vez que cumplió cada uno (sin los anulados). */
export type Cumplidos = ReadonlyMap<string, Date>;

export interface RutaPendiente {
  /** Cuántos de los que cuentan ya cumplió. */
  readonly cumplidos: number;
  readonly necesarios: number;
  readonly obligatoriosPendientes: readonly string[];
  /** En orden: cumplió un reto antes que uno anterior. Ya no la puede completar. */
  readonly perdida: boolean;
}

/** Los retos que cuentan para una persona (Ruta §2.2). Con `inactivos`, también los que no se activaron. */
export function resolveRuta(
  ruta: RutaConfigurada,
  retos: readonly RetoDeRuta[],
  grupoIds: ReadonlySet<string>,
  { inactivos = false }: { readonly inactivos?: boolean } = {},
): ReglaRuta {
  const porId = new Map(
    retos
      .filter(
        (r) =>
          r.tipo !== 'ruta' &&
          (inactivos || r.estado === 'activo') &&
          (r.grupoId === null || grupoIds.has(r.grupoId)),
      )
      .map((r) => [r.id, r]),
  );
  const elegidos = ruta.items.filter((i) => porId.has(i.retoId));
  const obligatorios = elegidos.filter((i) => i.obligatorio).map((i) => i.retoId);
  const base = {
    regla: ruta.regla,
    obligatorios,
    minimo: ruta.regla === 'todos' ? null : ruta.minimo,
    enOrden: ruta.regla === 'seleccion' && ruta.enOrden,
  };
  if (ruta.regla === 'seleccion') return { ...base, cuentan: elegidos.map((i) => i.retoId) };
  const { sponsorId, lugarIds = [], tipos = [] } = ruta.filtro;
  const filtrados = [...porId.values()]
    .filter(
      (r) =>
        !r.oculto &&
        r.tipo !== 'verificacion_ci' &&
        (!sponsorId || r.sponsorId === sponsorId) &&
        (lugarIds.length === 0 || (r.lugarId !== null && lugarIds.includes(r.lugarId))) &&
        (tipos.length === 0 || tipos.includes(r.tipo)),
    )
    .map((r) => r.id);
  // Un obligatorio elegido a mano cuenta aunque quede fuera del filtro.
  return { ...base, cuentan: [...new Set([...filtrados, ...obligatorios])] };
}

/** Lo que le falta para completar la ruta; `null` si ya la cumple. */
export function getRutaPendiente(regla: ReglaRuta, cumplidos: Cumplidos): RutaPendiente | null {
  const hechos = regla.cuentan.filter((id) => cumplidos.has(id));
  const necesarios = getNecesarios(regla);
  const obligatoriosPendientes = regla.obligatorios.filter((id) => !cumplidos.has(id));
  const perdida = isRutaPerdida(regla, cumplidos);
  // Sin retos que cuenten no se cumple nunca: si no, un filtro vacío daría puntos a todo el mundo.
  const completa =
    regla.cuentan.length > 0 &&
    hechos.length >= necesarios &&
    obligatoriosPendientes.length === 0 &&
    !perdida;
  return completa
    ? null
    : { cumplidos: hechos.length, necesarios, obligatoriosPendientes, perdida };
}

export function getNecesarios(
  regla: Pick<ReglaRuta, 'cuentan' | 'obligatorios' | 'minimo'>,
): number {
  return Math.max(regla.minimo ?? regla.cuentan.length, regla.obligatorios.length);
}

/** Cuándo la completó: decide quién va primero si se libera un cupo. `null` si no la cumple. */
export function getFechaCompletada(regla: ReglaRuta, cumplidos: Cumplidos): Date | null {
  if (getRutaPendiente(regla, cumplidos)) return null;
  const fechas = regla.cuentan
    .flatMap((id) => cumplidos.get(id) ?? [])
    .sort((a, b) => a.getTime() - b.getTime());
  const alLlegar = fechas[getNecesarios(regla) - 1] ?? null;
  return regla.obligatorios
    .flatMap((id) => cumplidos.get(id) ?? [])
    .reduce<Date | null>((ultima, f) => (ultima && ultima > f ? ultima : f), alLlegar);
}

/** En orden: hay un reto cumplido antes que uno anterior. No se guarda: se calcula. */
export function isRutaPerdida(regla: ReglaRuta, cumplidos: Cumplidos): boolean {
  if (!regla.enOrden) return false;
  let falta = false;
  let ultima: Date | null = null;
  for (const id of regla.cuentan) {
    const fecha = cumplidos.get(id);
    if (!fecha) {
      falta = true;
      continue;
    }
    if (falta || (ultima && fecha < ultima)) return true;
    ultima = fecha;
  }
  return false;
}

/** En orden: los retos anteriores que le faltan. Vacío = le toca, o la ruta no es en orden. */
export function listAnterioresPendientes(
  regla: ReglaRuta,
  cumplidos: Cumplidos,
  retoId: string,
): readonly string[] {
  if (!regla.enOrden) return [];
  const posicion = regla.cuentan.indexOf(retoId);
  return regla.cuentan.slice(0, Math.max(posicion, 0)).filter((id) => !cumplidos.has(id));
}

/**
 * Si la persona ya puede ver un reto **oculto** de esta ruta: cuando lo cumplió, cuando le toca (en
 * orden) o cuando perdió la ruta y ya no hay nada que descubrir.
 */
export function isOcultoDescubierto(
  regla: ReglaRuta,
  cumplidos: Cumplidos,
  retoId: string,
): boolean {
  if (cumplidos.has(retoId)) return true;
  if (!regla.enOrden || !regla.cuentan.includes(retoId)) return false;
  return (
    isRutaPerdida(regla, cumplidos) ||
    listAnterioresPendientes(regla, cumplidos, retoId).length === 0
  );
}

const contar = (n: number, uno: string, varios: string) => `${String(n)} ${n === 1 ? uno : varios}`;

function joinCitados(nombres: readonly string[]): string {
  const ultimo = nombres[nombres.length - 1] ?? '';
  return nombres.length <= 1 ? ultimo : `${nombres.slice(0, -1).join(', ')} y ${ultimo}`;
}

/**
 * La regla en una frase, la misma en la app y en el panel: *"Se cumple con «Bienvenida» y 3 más de
 * estos 6."*. `getNombre` devuelve `null` para un reto que la persona todavía no descubrió.
 */
export function describeRuta(regla: ReglaRuta, getNombre: (id: string) => string | null): string {
  const total = regla.cuentan.length;
  if (total === 0) return 'Todavía no tiene retos.';
  const necesarios = getNecesarios(regla);
  if (regla.enOrden) {
    return total === 1
      ? 'Se cumple con 1 reto.'
      : `Se cumple con estos ${String(total)} retos, en orden.`;
  }
  if (necesarios >= total) {
    if (total === 1) return 'Se cumple con 1 reto.';
    return regla.regla === 'seleccion'
      ? `Se cumple con estos ${String(total)} retos.`
      : `Se cumple con todos los retos: hoy son ${String(total)}.`;
  }
  const obligatorios = regla.obligatorios.map((id) => {
    const nombre = getNombre(id);
    return nombre ? `«${nombre}»` : 'un reto oculto';
  });
  const resto = necesarios - obligatorios.length;
  const de =
    regla.regla === 'seleccion' ? `de estos ${String(total)}` : `de los ${String(total)} que hay`;
  if (obligatorios.length === 0) return `Se cumple con ${contar(resto, 'reto', 'retos')} ${de}.`;
  return resto === 0
    ? `Se cumple con ${joinCitados(obligatorios)}.`
    : `Se cumple con ${joinCitados([...obligatorios, `${String(resto)} más ${de}`])}.`;
}

/** *"3 de 5 · falta 1 obligatorio"*. */
export function describeProgresoRuta(progreso: {
  readonly cumplidos: number;
  readonly necesarios: number;
  readonly obligatoriosPendientes: number;
}): string {
  const hechos = `${String(Math.min(progreso.cumplidos, progreso.necesarios))} de ${String(progreso.necesarios)}`;
  const faltan = progreso.obligatoriosPendientes;
  if (faltan === 0) return hechos;
  return `${hechos} · ${faltan === 1 ? 'falta' : 'faltan'} ${contar(faltan, 'obligatorio', 'obligatorios')}`;
}

export interface AvisoRuta {
  /** `error` no deja guardar. */
  readonly nivel: 'info' | 'advertencia' | 'error';
  readonly texto: string;
}

export interface RetoConCupo extends RetoDeRuta {
  readonly nombre: string;
  readonly entregados: number;
  readonly topeTotal: number;
}

/** Lo que el panel avisa mientras se arma la ruta (HU-M404 §2). */
export function getAvisosRuta(
  ruta: RutaConfigurada & { readonly grupoId: string | null },
  retos: readonly RetoConCupo[],
): readonly AvisoRuta[] {
  const grupos = new Set(ruta.grupoId ? [ruta.grupoId] : []);
  const posible = resolveRuta(ruta, retos, grupos, { inactivos: true });
  const hoy = resolveRuta(ruta, retos, grupos);
  const avisos: AvisoRuta[] = [];
  const total = posible.cuentan.length;
  if (ruta.regla !== 'seleccion') {
    avisos.push({
      nivel: 'info',
      texto: `Con este filtro ${total === 1 ? 'cuenta 1 reto' : `cuentan ${String(total)} retos`}.`,
    });
  }
  if (ruta.regla === 'todos' && total > 0) {
    const activos = hoy.cuentan.length;
    avisos.push({
      nivel: 'advertencia',
      texto: `Hoy se completa con ${contar(activos, 'reto activo', 'retos activos')}. Carga y activa los demás antes de activarla: quien la complete antes, la conserva.`,
    });
  }
  const imposible = getMotivoImposible(ruta, posible);
  if (imposible) avisos.push({ nivel: 'error', texto: imposible });
  const porId = new Map(retos.map((r) => [r.id, r]));
  for (const id of posible.cuentan) {
    const reto = porId.get(id);
    if (!reto || reto.entregados < reto.topeTotal) continue;
    // Con *al menos N*, uno agotado solo importa si es obligatorio.
    if (posible.minimo !== null && !posible.obligatorios.includes(id)) continue;
    avisos.push({
      nivel: 'advertencia',
      texto: `«${reto.nombre}» ya entregó todos sus premios: quien no lo hizo no podrá completarla.`,
    });
  }
  return avisos;
}

/** Por qué nadie podría completarla, o `null`. `regla`, resuelta para quien no tiene más grupos. */
export function getMotivoImposible(
  ruta: Pick<RutaConfigurada, 'regla'>,
  regla: ReglaRuta,
): string | null {
  const total = regla.cuentan.length;
  if (total === 0) {
    return ruta.regla === 'seleccion'
      ? 'Elige los retos de la ruta.'
      : 'Nadie puede completarla: ningún reto cumple el filtro.';
  }
  const pide = regla.minimo ?? 0;
  return pide > total
    ? `Nadie puede completarla: pide ${String(pide)} y ${total === 1 ? 'cuenta 1' : `cuentan ${String(total)}`}.`
    : null;
}

/** HU-M405: lo que se le pregunta a quien hace un reto antes de su turno. */
export function describeFueraDeOrden(
  puntos: number,
  nombrePuntos: string,
  rutas: readonly { readonly nombre: string; readonly puntos: number }[],
): string {
  const nombres = joinCitados(rutas.map((r) => `«${r.nombre}» (+${String(r.puntos)})`));
  return `Todavía no te toca este reto. Si aceptas los ${String(puntos)} ${nombrePuntos} ahora, pierdes ${
    rutas.length === 1 ? 'la ruta' : 'las rutas'
  } ${nombres}.`;
}
