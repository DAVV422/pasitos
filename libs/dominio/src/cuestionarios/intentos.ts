/** Los segundos de gracia al enviar: por si la red tardó (HU-M408 §3). */
export const GRACIA_ENVIO_MS = 5_000;

export interface TiempoCuestionario {
  readonly tiempoLimiteSegundos: number | null;
  readonly candadoQr: boolean;
  readonly minutosParaResponder: number | null;
}

/** Si *Necesito más tiempo* sirve de algo: hay un límite que duplicar. */
export function hasLimiteDeTiempo(reto: TiempoCuestionario): boolean {
  return (
    reto.tiempoLimiteSegundos !== null || (reto.candadoQr && reto.minutosParaResponder !== null)
  );
}

/**
 * Cuándo vence un intento que empieza ahora (HU-M408 §2). Con tiempo límite, desde *Empezar*; sin
 * él y con candado, cuando se acaba el tiempo del desbloqueo, que corre desde que escaneó. `null`:
 * hasta que termine el reto. *Necesito más tiempo* duplica lo que corresponda.
 */
export function getVenceIntento(
  reto: TiempoCuestionario,
  datos: { ahora: Date; masTiempo: boolean; desbloqueoVenceAt: Date | null },
): Date | null {
  const { ahora, masTiempo, desbloqueoVenceAt } = datos;
  if (reto.tiempoLimiteSegundos !== null) {
    return new Date(ahora.getTime() + reto.tiempoLimiteSegundos * 1000 * (masTiempo ? 2 : 1));
  }
  if (!reto.candadoQr || reto.minutosParaResponder === null || !desbloqueoVenceAt) return null;
  return new Date(
    desbloqueoVenceAt.getTime() + (masTiempo ? reto.minutosParaResponder * 60_000 : 0),
  );
}

export function isIntentoVencido(venceAt: Date | null, ahora: Date, gracia = 0): boolean {
  return venceAt !== null && ahora.getTime() > venceAt.getTime() + gracia;
}

export interface IntentoHecho {
  /** `abierto`, `enviado`, `vencido` o `anulado` (por una pausa del evento: no se gasta). */
  readonly estado: string;
  readonly aprobado: boolean;
  readonly venceAt: Date | null;
  readonly enviadoAt: Date | null;
}

export interface ResumenIntentos {
  readonly fallidos: number;
  readonly restantes: number;
  /** Desde cuándo puede volver a intentar; `null` si ya puede. */
  readonly puedeReintentarAt: Date | null;
}

/**
 * Los intentos que ya gastó. Uno abierto que venció cuenta como usado: abrir para mirar las
 * preguntas tiene un costo.
 */
export function getResumenIntentos(
  intentos: readonly IntentoHecho[],
  reto: { readonly intentosMax: number; readonly esperaEntreIntentosSegundos: number },
  ahora: Date,
): ResumenIntentos {
  const fallidos = intentos.filter(
    (i) =>
      !i.aprobado &&
      (i.estado === 'enviado' ||
        i.estado === 'vencido' ||
        (i.estado === 'abierto' && isIntentoVencido(i.venceAt, ahora, GRACIA_ENVIO_MS))),
  );
  const ultimo = Math.max(0, ...fallidos.map((i) => (i.enviadoAt ?? i.venceAt)?.getTime() ?? 0));
  const desde = ultimo + reto.esperaEntreIntentosSegundos * 1000;
  return {
    fallidos: fallidos.length,
    restantes: Math.max(0, reto.intentosMax - fallidos.length),
    puedeReintentarAt: ultimo > 0 && desde > ahora.getTime() ? new Date(desde) : null,
  };
}

/** Lo que se le muestra a una persona: qué preguntas y en qué orden van las opciones. */
export interface PreguntaDelIntento {
  readonly preguntaId: string;
  readonly opciones: readonly string[];
}

/** Fisher-Yates. `azar` entre 0 y 1; en el servidor, uno que no se pueda adivinar. */
export function shuffle<T>(lista: readonly T[], azar: () => number): T[] {
  const mezcla = [...lista];
  for (let i = mezcla.length - 1; i > 0; i--) {
    const j = Math.floor(azar() * (i + 1));
    [mezcla[i], mezcla[j]] = [mezcla[j] as T, mezcla[i] as T];
  }
  return mezcla;
}

export function pickPreguntas(
  banco: readonly {
    readonly id: string;
    readonly tipo: string;
    readonly opciones: readonly { id: string }[];
  }[],
  cuantas: number | null,
  azar: () => number,
): PreguntaDelIntento[] {
  return shuffle(banco, azar)
    .slice(0, cuantas ?? banco.length)
    .map((p) => {
      const ids = p.opciones.map((o) => o.id);
      // *Sí* y *No* van siempre en su orden.
      return { preguntaId: p.id, opciones: p.tipo === 'si_no' ? ids : shuffle(ids, azar) };
    });
}
