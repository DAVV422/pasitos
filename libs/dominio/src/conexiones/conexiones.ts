/**
 * Conexiones entre asistentes (HU-M418 y HU-M419): las reglas puras. Las usan el API (para validar),
 * la app y el panel (para decir lo mismo antes de intentar).
 */
export const FORMAS_PUNTOS_CONEXION = ['por_conexion', 'al_completar'] as const;
export type FormaPuntosConexion = (typeof FORMAS_PUNTOS_CONEXION)[number];

export const CON_QUIEN_CONECTAR = ['cualquiera', 'de_otro_grupo', 'fuera_de_mi_grupo'] as const;
export type ConQuienConectar = (typeof CON_QUIEN_CONECTAR)[number];

/** En `por_conexion` la meta es `vecesPorPersona`, que llega hasta 10. */
export const META_MAXIMA_CONEXION: Readonly<Record<FormaPuntosConexion, number>> = {
  por_conexion: 10,
  al_completar: 50,
};

/** Están frente a frente: la solicitud vence pronto. */
export const SOLICITUD_CONEXION_MS = 2 * 60 * 1000;
/** Lo que espera quien escanea entre una solicitud y otra. */
export const ESPERA_ENTRE_CONEXIONES_MS = 20 * 1000;
/** Cuántas veces una persona le puede pedir a la misma conectarse, si no se completa. */
export const INTENTOS_POR_PERSONA_CONEXION = 2;

export interface ReglaConexion {
  readonly forma: FormaPuntosConexion;
  readonly meta: number;
}

/** Cuántas veces da puntos el reto a una persona (`retos.veces_por_persona`). */
export function getVecesConexion(regla: ReglaConexion): number {
  return regla.forma === 'por_conexion' ? regla.meta : 1;
}

/** Cuántas conexiones que le pidieron otras puede aceptar una persona. */
export function getMaximoRecibidas(meta: number): number {
  return meta * 2;
}

/** El par sin orden: Valeria–Carla es el mismo que Carla–Valeria. */
export function getParConexion(uno: string, otro: string): readonly [a: string, b: string] {
  return uno < otro ? [uno, otro] : [otro, uno];
}

export interface GruposConexion {
  readonly conQuien: ConQuienConectar;
  readonly grupoOrigenId: string | null;
  readonly grupoDestinoId: string | null;
}

function comparten(a: ReadonlySet<string>, b: ReadonlySet<string>): boolean {
  return [...a].some((g) => b.has(g));
}

/** HU-M419: si a estas dos personas les vale el reto. Da lo mismo quién escanea. */
export function isParValido(
  regla: GruposConexion,
  a: ReadonlySet<string>,
  b: ReadonlySet<string>,
): boolean {
  if (regla.conQuien === 'cualquiera') return true;
  if (regla.conQuien === 'fuera_de_mi_grupo') return !comparten(a, b);
  const { grupoOrigenId: origen, grupoDestinoId: destino } = regla;
  if (!origen || !destino) return false;
  return (a.has(origen) && b.has(destino)) || (b.has(origen) && a.has(destino));
}

/** HU-M419: para el total *entre grupos*. Las dos tienen grupo y no comparten ninguno. */
export function isEntreGrupos(
  regla: GruposConexion,
  a: ReadonlySet<string>,
  b: ReadonlySet<string>,
): boolean {
  return regla.conQuien === 'de_otro_grupo' || (a.size > 0 && b.size > 0 && !comparten(a, b));
}

/** Cómo va una persona en un reto de conexión. */
export interface AvanceConexion {
  /** Las conexiones que valen (sin las anuladas). */
  readonly hechas: number;
  /** Las veces que ya recibió puntos, también si se anularon: no se vuelven a ganar. */
  readonly ganadas: number;
  /** Las que le pidieron otras. */
  readonly recibidas: number;
}

/** Si ya llegó a la meta: lo que conecte después ayuda a la otra persona. */
export function isMetaConexion(regla: ReglaConexion, persona: AvanceConexion): boolean {
  return regla.forma === 'por_conexion'
    ? persona.ganadas >= regla.meta
    : persona.hechas >= regla.meta || persona.ganadas > 0;
}

/** Si con esta conexión le tocan puntos (antes de mirar los cupos). */
function isGanadora(regla: ReglaConexion, persona: AvanceConexion): boolean {
  return regla.forma === 'por_conexion'
    ? persona.ganadas < regla.meta
    : persona.ganadas === 0 && persona.hechas + 1 >= regla.meta;
}

export type ResultadoConexion =
  | { readonly vale: false; readonly motivo: 'META_ALCANZADA' | 'TOPE_ALCANZADO' }
  | {
      readonly vale: true;
      /** A quién le tocan puntos. En `al_completar`, a nadie si el reto se agotó. */
      readonly gana: { readonly solicitante: boolean; readonly solicitado: boolean };
    };

/**
 * Qué pasa si estas dos personas se conectan (HU-M418 §3). El tope cuenta entregas: si ganan las
 * dos, usa dos cupos. En `por_conexion`, si no alcanzan no se conecta nadie; en `al_completar` la
 * conexión vale igual, sin puntos.
 */
export function resolveConexion(
  regla: ReglaConexion,
  cupos: number,
  solicitante: AvanceConexion,
  solicitado: AvanceConexion,
): ResultadoConexion {
  if (isMetaConexion(regla, solicitante) && isMetaConexion(regla, solicitado)) {
    return { vale: false, motivo: 'META_ALCANZADA' };
  }
  if (solicitado.recibidas >= getMaximoRecibidas(regla.meta)) {
    return { vale: false, motivo: 'META_ALCANZADA' };
  }
  const gana = {
    solicitante: isGanadora(regla, solicitante),
    solicitado: isGanadora(regla, solicitado),
  };
  const faltan = Number(gana.solicitante) + Number(gana.solicitado);
  if (cupos >= faltan) return { vale: true, gana };
  if (regla.forma === 'por_conexion') return { vale: false, motivo: 'TOPE_ALCANZADO' };
  // Un solo cupo para dos que llegan juntas a la meta: a quien escaneó.
  return {
    vale: true,
    gana: { solicitante: cupos > 0 && gana.solicitante, solicitado: false },
  };
}

/** Para el formulario: *"Cada persona gana hasta 50 puntos (5 × 10). Alcanza para 200 conexiones."* */
export function describeAlcanceConexion(
  regla: ReglaConexion,
  puntos: number,
  topeTotal: number,
  nombrePuntos = 'puntos',
): string {
  if (regla.forma === 'al_completar') {
    const personas = topeTotal === 1 ? '1 persona' : `${String(topeTotal)} personas`;
    return `Cada persona gana ${String(puntos)} ${nombrePuntos} una sola vez, al llegar a ${describeMeta(regla.meta)}. Alcanza para ${personas}.`;
  }
  const conexiones = Math.floor(topeTotal / 2);
  return (
    `Cada persona gana hasta ${String(puntos * regla.meta)} ${nombrePuntos} (${String(regla.meta)} × ${String(puntos)}). ` +
    `Cada conexión usa dos entregas del tope, una por persona: alcanza para ${describeMeta(conexiones)}.`
  );
}

function describeMeta(n: number): string {
  return n === 1 ? '1 conexión' : `${String(n)} conexiones`;
}
