/**
 * Condiciones de un plan (T-M501 §1). En los números, `null` es **sin límite**; `0` es ninguno.
 * Sumar una condición es agregar un campo aquí, con su valor en `CONDICIONES_POR_DEFECTO`.
 */
export const MODULOS_PLAN = [
  'estadisticas_avanzadas',
  'reportes_sponsor',
  'comparar_eventos',
] as const;
export type ModuloPlan = (typeof MODULOS_PLAN)[number];

export const NOMBRES_MODULO_PLAN: Readonly<Record<ModuloPlan, string>> = {
  estadisticas_avanzadas: 'Estadísticas avanzadas',
  reportes_sponsor: 'Reportes por sponsor',
  comparar_eventos: 'Comparar eventos',
};

/** `mes`: tantos por mes de la suscripción. `vigencia`: tantos en total (un paquete). */
export const VENTANAS_EVENTOS = ['mes', 'vigencia'] as const;
export type VentanaEventos = (typeof VENTANAS_EVENTOS)[number];

/** El tope del sistema: 7 días por evento, para cualquier plan. */
export const DURACION_MAXIMA_HORAS = 168;

/** Los límites que se cuentan con un número o *sin límite*. */
export const LIMITES_PLAN = [
  'borradores',
  'asistentesPorEvento',
  'colaboradoresPorEvento',
  'pantallasPorEvento',
  'mesasPorEvento',
  'retosPorEvento',
  'correosPorEvento',
] as const;
export type LimitePlan = (typeof LIMITES_PLAN)[number];

export type Condiciones = {
  readonly eventos: { readonly cantidad: number | null; readonly ventana: VentanaEventos };
  readonly duracionMaximaHoras: number;
  readonly modulos: readonly ModuloPlan[];
  /** Cuánto valen los módulos desde que cierra el evento (HU-M513 §2). `null`: sin límite. */
  readonly modulosDias: number | null;
  /** Eventos que el dueño puede desbloquear sin pagar (HU-M514). */
  readonly cortesias: number;
} & { readonly [limite in LimitePlan]: number | null };

export type ClaveCondicion = keyof Condiciones;
/** Lo que un cliente tiene distinto de su plan. */
export type AjustesCondiciones = {
  readonly [clave in ClaveCondicion]?: Condiciones[clave] | undefined;
};

export const CLAVES_CONDICION = [
  'eventos',
  'borradores',
  'duracionMaximaHoras',
  'asistentesPorEvento',
  'colaboradoresPorEvento',
  'pantallasPorEvento',
  'mesasPorEvento',
  'retosPorEvento',
  'correosPorEvento',
  'modulos',
  'modulosDias',
  'cortesias',
] as const satisfies readonly ClaveCondicion[];

export const NOMBRES_CONDICION: Readonly<Record<ClaveCondicion, string>> = {
  eventos: 'Eventos',
  borradores: 'Borradores a la vez',
  duracionMaximaHoras: 'Duración máxima del evento',
  asistentesPorEvento: 'Asistentes por evento',
  colaboradoresPorEvento: 'Colaboradores por evento',
  pantallasPorEvento: 'Pantallas por evento',
  mesasPorEvento: 'Mesas por evento',
  retosPorEvento: 'Retos por evento',
  correosPorEvento: 'Correos por evento',
  modulos: 'Módulos',
  modulosDias: 'Acceso a los módulos',
  cortesias: 'Desbloqueos de cortesía',
};

/** Lo que vale una condición que una versión vieja no tiene: *sin límite* o *no incluido*. */
export const CONDICIONES_POR_DEFECTO: Condiciones = {
  eventos: { cantidad: null, ventana: 'mes' },
  borradores: null,
  duracionMaximaHoras: DURACION_MAXIMA_HORAS,
  asistentesPorEvento: null,
  colaboradoresPorEvento: null,
  pantallasPorEvento: null,
  mesasPorEvento: null,
  retosPorEvento: null,
  correosPorEvento: null,
  modulos: [],
  modulosDias: null,
  cortesias: 0,
};

/** Lo guardado en la base, con lo que le falte. Nunca rompe con una versión anterior. */
export function completeCondiciones(guardadas: AjustesCondiciones): Condiciones {
  return applyAjustes(CONDICIONES_POR_DEFECTO, guardadas);
}

/** Un ajuste reemplaza el valor del plan: puede ser mayor o menor. */
export function applyAjustes(plan: Condiciones, ajustes: AjustesCondiciones): Condiciones {
  const propios = Object.entries(ajustes).filter(([, valor]) => valor !== undefined);
  return { ...plan, ...(Object.fromEntries(propios) as Partial<Condiciones>) };
}

export interface ExtraPlan {
  readonly tipo: 'eventos' | 'limite' | 'modulo';
  /** El límite o el módulo que amplía; `null` en los eventos. */
  readonly condicion: string | null;
  readonly cantidad: number | null;
}

/**
 * Un extra solo suma, y sobre *sin límite* no hace nada. Los eventos extra no cambian las
 * condiciones: se cuentan aparte, porque se gastan después del cupo del período.
 */
export function applyExtras(condiciones: Condiciones, extras: readonly ExtraPlan[]): Condiciones {
  return extras.reduce<Condiciones>((actual, { tipo, condicion, cantidad }) => {
    if (tipo === 'modulo') {
      const modulo = MODULOS_PLAN.find((m) => m === condicion);
      return modulo && !actual.modulos.includes(modulo)
        ? { ...actual, modulos: [...actual.modulos, modulo] }
        : actual;
    }
    const suma = Math.max(0, cantidad ?? 0);
    if (tipo !== 'limite') return actual;
    if (condicion === 'duracionMaximaHoras') {
      return {
        ...actual,
        duracionMaximaHoras: Math.min(DURACION_MAXIMA_HORAS, actual.duracionMaximaHoras + suma),
      };
    }
    const limite = LIMITES_PLAN.find((l) => l === condicion);
    const valor = limite ? actual[limite] : null;
    return limite && valor !== null ? { ...actual, [limite]: valor + suma } : actual;
  }, condiciones);
}

export function isCondicionIgual<C extends ClaveCondicion>(
  clave: C,
  a: Condiciones[C],
  b: Condiciones[C],
): boolean {
  if (clave === 'eventos') {
    const x = a as Condiciones['eventos'];
    const y = b as Condiciones['eventos'];
    // Sin límite, la ventana da lo mismo.
    return x.cantidad === y.cantidad && (x.cantidad === null || x.ventana === y.ventana);
  }
  if (clave === 'modulos') {
    const x = a as Condiciones['modulos'];
    const y = b as Condiciones['modulos'];
    return x.length === y.length && x.every((m) => y.includes(m));
  }
  return a === b;
}

/** Las condiciones que cambian de una a otra, en el orden en que se muestran. */
export function getCambiosCondiciones(antes: Condiciones, despues: Condiciones): ClaveCondicion[] {
  return CLAVES_CONDICION.filter((c) => !isCondicionIgual(c, antes[c], despues[c]));
}

/** Solo lo que difiere del plan: es lo que se guarda en `ajustes`. */
export function getAjustes(plan: Condiciones, deseadas: AjustesCondiciones): AjustesCondiciones {
  const completas = applyAjustes(plan, deseadas);
  return Object.fromEntries(getCambiosCondiciones(plan, completas).map((c) => [c, completas[c]]));
}

/** *"1 por mes"*, *"Sin límite"*, *"24 horas"*: cómo se lee una condición. */
export function getTextoCondicion(clave: ClaveCondicion, condiciones: Condiciones): string {
  if (clave === 'eventos') {
    const { cantidad, ventana } = condiciones.eventos;
    if (cantidad === null) return 'Sin límite';
    return `${String(cantidad)} ${ventana === 'mes' ? 'por mes' : 'en toda la vigencia'}`;
  }
  if (clave === 'modulos') {
    const { modulos } = condiciones;
    return modulos.length === 0
      ? 'Ninguno'
      : MODULOS_PLAN.filter((m) => modulos.includes(m))
          .map((m) => NOMBRES_MODULO_PLAN[m])
          .join(', ');
  }
  if (clave === 'duracionMaximaHoras') {
    return `${String(condiciones.duracionMaximaHoras)} horas`;
  }
  if (clave === 'modulosDias') {
    const dias = condiciones.modulosDias;
    if (dias === null) return 'Sin límite';
    return `${String(dias)} ${dias === 1 ? 'día' : 'días'} desde el cierre`;
  }
  const valor = condiciones[clave];
  return valor === null ? 'Sin límite' : String(valor);
}
