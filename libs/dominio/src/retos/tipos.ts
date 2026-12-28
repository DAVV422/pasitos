/** Lo mínimo de un reto para decir cómo se completa. */
export interface RetoComoSeCompleta {
  readonly tipo: string;
  /** El nombre del lugar. */
  readonly lugar?: string | null;
  readonly instruccionFoto?: string | null;
  /** En los cuestionarios (HU-M407 a HU-M409). */
  readonly variante?: string | null;
  readonly candadoQr?: boolean;
  /** A quién hay que escanear (HU-M420). */
  readonly personas?: readonly string[];
}

interface FichaReto {
  /** Cómo se llama en el panel. */
  readonly nombre: string;
  /** Qué es, para elegirlo en *Nuevo reto*. */
  readonly detalle: string;
  readonly icono: string;
  /** Si aparece en *Nuevo reto*. El del carnet lo crea la configuración del evento (HU-321). */
  readonly creable: boolean;
  /** Si las pantallas de su lugar muestran su QR. */
  readonly muestraQr: boolean;
  /** `foto`: quienes revisan (HU-323). `otorgado`: quienes lo dan desde su celular (HU-415). */
  readonly conResponsables: boolean;
  /** Si D y C lo pueden dar por cumplido a mano (HU-412). El carnet tiene su flujo. */
  readonly manual: boolean;
  /** Cómo se completa, en una frase, para la app y la vista previa. */
  readonly como: (reto: RetoComoSeCompleta) => string;
}

/**
 * La ficha de cada tipo de reto (T-M402): **lo que cambia según el tipo se pregunta aquí**, en vez de
 * comparar `tipo === 'qr'` por el código. Sumar un tipo empieza por su fila; el compilador avisa si
 * le falta un dato.
 */
export const FICHAS_RETO = {
  qr: {
    nombre: 'Con QR',
    detalle: 'La persona escanea el QR que muestran las pantallas del lugar del reto.',
    icono: 'scan',
    creable: true,
    muestraQr: true,
    conResponsables: false,
    manual: true,
    como: (reto) => (reto.lugar ? `Escanea el QR en ${reto.lugar}` : 'Escanea el QR del reto'),
  },
  otorgado: {
    nombre: 'Otorgado',
    detalle:
      'Sin QR: no aparece en las pantallas. Lo dan sus responsables desde el celular (Dar un reto), o el organizador en Ajustes.',
    icono: 'user',
    creable: true,
    muestraQr: false,
    conResponsables: true,
    manual: true,
    // HU-415: lo da el equipo escaneando *Mi entrada*.
    como: (reto) =>
      reto.lugar
        ? `Te lo dan en ${reto.lugar}: muestra Mi entrada`
        : 'Te lo da el equipo: muéstrale Mi entrada',
  },
  foto: {
    nombre: 'Con foto',
    detalle: 'La persona manda una foto y el equipo la revisa.',
    icono: 'image',
    creable: true,
    muestraQr: false,
    conResponsables: true,
    manual: true,
    como: (reto) => reto.instruccionFoto || 'Saca una foto',
  },
  ruta: {
    nombre: 'Ruta',
    detalle:
      'Se cumple sola cuando la persona completa otros retos. Nadie escanea nada para la ruta.',
    icono: 'pin',
    creable: true,
    muestraQr: false,
    conResponsables: false,
    // HU-M406: a mano queda cumplida sin puntos.
    manual: true,
    como: () => 'Completa sus retos: los puntos llegan solos',
  },
  cuestionario: {
    nombre: 'Cuestionario',
    detalle: 'Se responde en la app: una palabra clave, preguntas o una encuesta.',
    icono: 'clipboard-list',
    creable: true,
    // Con candado, la pantalla del lugar muestra el QR que lo abre (T-M405).
    muestraQr: false,
    conResponsables: false,
    manual: true,
    como: (reto) => {
      const que =
        reto.variante === 'clave'
          ? 'escribe la palabra clave'
          : reto.variante === 'encuesta'
            ? 'responde la encuesta'
            : 'responde las preguntas';
      if (!reto.candadoQr) return `${que.charAt(0).toUpperCase()}${que.slice(1)}`;
      return `Escanea el QR${reto.lugar ? ` en ${reto.lugar}` : ''} y ${que}`;
    },
  },
  conexion: {
    nombre: 'Conexión',
    detalle: 'Dos personas se conectan: una escanea el QR de la otra, que tiene que aceptar.',
    icono: 'users',
    creable: true,
    // El QR está en el celular de cada persona, no en una pantalla.
    muestraQr: false,
    conResponsables: false,
    manual: true,
    como: () => 'Escanea el QR de otra persona en Conectar, o muestra el tuyo',
  },
  persona: {
    nombre: 'Persona',
    detalle: 'Encontrar a un mentor o a una speaker y escanear la entrada que tiene en su celular.',
    icono: 'user',
    creable: true,
    // El QR es el de *Mi entrada* de esa persona.
    muestraQr: false,
    conResponsables: false,
    manual: true,
    como: (reto) =>
      reto.personas?.length === 1
        ? `Encuentra a ${reto.personas[0] ?? ''} y escanea su entrada`
        : 'Encuentra a una de estas personas y escanea su entrada',
  },
  verificacion_ci: {
    nombre: 'Verificación de carnet',
    detalle: 'Se configura en el evento.',
    icono: 'badge',
    creable: false,
    muestraQr: false,
    conResponsables: false,
    manual: false,
    como: () => 'Pasa por la puerta o el stand de Pasitos con tu carnet',
  },
} as const satisfies Readonly<Record<string, FichaReto>>;

export type TipoReto = keyof typeof FICHAS_RETO;
export const TIPOS_RETO = Object.keys(FICHAS_RETO) as readonly TipoReto[];

export type TipoCreable = {
  [T in TipoReto]: (typeof FICHAS_RETO)[T]['creable'] extends true ? T : never;
}[TipoReto];
/** Los que se eligen en *Nuevo reto*. */
export const TIPOS_RETO_CREABLES = TIPOS_RETO.filter(
  (tipo): tipo is TipoCreable => FICHAS_RETO[tipo].creable,
);

/** La ficha, o `null` si el tipo no se conoce (una app vieja con un tipo nuevo). */
export function getFichaReto(tipo: string): (typeof FICHAS_RETO)[TipoReto] | null {
  return Object.hasOwn(FICHAS_RETO, tipo) ? FICHAS_RETO[tipo as TipoReto] : null;
}

/** Si las pantallas muestran su QR: el que da los puntos, o el que abre un reto con candado. */
export function hasQr(reto: { readonly tipo: string; readonly candadoQr?: boolean }): boolean {
  return reto.candadoQr === true || (getFichaReto(reto.tipo)?.muestraQr ?? false);
}

export function hasResponsables(tipo: string): boolean {
  return getFichaReto(tipo)?.conResponsables ?? false;
}

export function isRetoManual(tipo: string): boolean {
  return getFichaReto(tipo)?.manual ?? false;
}

/**
 * Cómo se completa, en una frase (*"Escanea el QR en Sala A"*). Lo usan la app del asistente y la
 * vista previa del panel (*Ver como asistente*), para que digan lo mismo.
 */
export function getComoSeCompleta(reto: RetoComoSeCompleta): string {
  return (getFichaReto(reto.tipo) ?? FICHAS_RETO.otorgado).como(reto);
}

/** Cómo se renueva el QR de un reto (D28). */
export const MODOS_QR = ['por_tiempo', 'un_uso', 'bajo_demanda', 'usos_limitados'] as const;
export type ModoQr = (typeof MODOS_QR)[number];

/** Los que cambian cada tantos segundos (llevan la franja); los demás son de un solo uso (nonce). */
export function isModoPorFranja(modo: string): boolean {
  return modo === 'por_tiempo' || modo === 'usos_limitados';
}

/** HU-M401: cuánto dura el QR que muestra el operador. */
export const DEMANDA_SEGUNDOS = 60;

/** HU-M401: lo que dice la pantalla mientras espera. */
export const TEXTO_QR_BAJO_DEMANDA = 'El equipo muestra el QR cuando te lo ganas';

/** HU-M402: *"Quedan 3 de 10"* o, con la tanda llena, *"¡Ya entraron los primeros 10!"*. */
export function getTextoTanda({ limite, usados }: { limite: number; usados: number }): string {
  if (usados < limite) {
    const quedan = limite - usados;
    return `${quedan === 1 ? 'Queda' : 'Quedan'} ${quedan} de ${limite}`;
  }
  return limite === 1 ? '¡Ya entró el primero!' : `¡Ya entraron los primeros ${limite}!`;
}
