import type { MovimientoPublico } from '@pasitos/dominio';
import type { PasoPrueba } from '@pasitos/firmas';
import type { HojaFicha, ReporteSellado, RetoFicha } from './sellado';

/** `lote-NNN.json`: lo que se selló en un lote, sin nombres (HU-403 §1). No cambia después de escrito. */
export interface ArchivoLote {
  readonly version: 1;
  readonly versionContenido: number;
  readonly contrato: string;
  readonly lote: number;
  readonly huellaAnterior: string;
  readonly raiz: string;
  readonly huella: string;
  readonly conteos: readonly (readonly [reto: number, total: number])[];
  /** Los movimientos tal como se hashearon. */
  readonly movimientos?: readonly MovimientoPublico[];
  /** En un evento de menos de 30 personas, solo sus hashes (D60). */
  readonly hojas?: readonly string[];
  readonly tx: string | null;
}

/** `completo`: con los movimientos. `hojas`: solo sus hashes, por ser un evento pequeño (D60). */
export type DetalleLotes = 'completo' | 'hojas';

export interface RetoManifiesto {
  readonly numero: number;
  /** Solo de los retos que ese reporte muestra: el de un sponsor no nombra los de otros. */
  readonly nombre?: string;
  readonly vecesPorPersona: number;
  /** HU-M418 §7: sus identificadores son de un solo uso. No se sabe cuántas personas distintas hubo. */
  readonly conexion: boolean;
}

/** Los números del reporte que se comprueban. */
export interface ReporteManifiesto {
  readonly retos: readonly {
    readonly numero: number;
    readonly nombre: string;
    readonly participaciones: number;
    readonly personas?: number;
  }[];
  readonly anuladas: readonly { readonly numero: number; readonly total: number }[];
  /** Solo en el reporte del evento completo. */
  readonly puntos: {
    readonly ganados: number;
    readonly canjeados: number;
    readonly ajustados: number;
    readonly vencidos: number;
  } | null;
  readonly huellaFinal: string | null;
}

/** Lo de la ficha que le toca a este reporte (T-M416): sus retos y nada de los demás. */
export interface FichaManifiesto {
  /** Cuántas veces se selló, según Pasitos. Se compara con la cuenta del contrato. */
  readonly versiones: number;
  /** La transacción de la última, por si la red ya archivó el contrato. */
  readonly tx: string | null;
  readonly retos: readonly {
    readonly hoja: HojaFicha;
    readonly prueba: readonly PasoPrueba[];
    /** Desde qué versión está así, con su propia prueba. */
    readonly desde: {
      readonly version: number;
      readonly tx: string | null;
      readonly prueba: readonly PasoPrueba[];
    };
  }[];
  /** Los que cambiaron después de sellarse por primera vez. */
  readonly correcciones: readonly {
    readonly nombre: string;
    readonly selladaAt: string;
    /** Qué cambió: *el nombre*, *la marca*. Nunca los datos anteriores: podrían ser de otro sponsor. */
    readonly cambios: readonly string[];
    readonly participaciones: number;
  }[];
  /** Cómo están hoy en la base. */
  readonly actuales: readonly RetoFicha[];
}

/** El reporte sellado al cerrar (T-M417) y si el que se muestra se corrigió después. */
export interface SelladoManifiesto extends ReporteSellado {
  readonly corregidoAt: string | null;
  /** HU-M513 §4.1: las secciones que el reporte suma al simple, cada una con su sello. */
  readonly partes?: readonly ReporteSellado[];
}

/** Lo que hace falta para verificar un reporte, además de los lotes (HU-403 §2). */
export interface ManifiestoVerificacion {
  readonly version: 1;
  readonly red: 'local' | 'testnet';
  readonly contrato: string;
  /** SHA-256 del id del evento, el que guarda el contrato: con él empieza la cadena. */
  readonly idHash: string;
  readonly txCierre: string | null;
  readonly lotes: number;
  /** `null`: los lotes todavía no están publicados. */
  readonly detalle: DetalleLotes | null;
  readonly conEvidencia: boolean;
  /** `null`: la regla cambió con el evento en curso, y no se puede exigir a todos. */
  readonly requiereCheckIn: boolean | null;
  readonly retos: readonly RetoManifiesto[];
  readonly reporte: ReporteManifiesto;
  /** Desde T-M416 y T-M417. Los eventos piloto no los tienen (D61). */
  readonly zona?: string;
  readonly ficha?: FichaManifiesto | null;
  readonly sellado?: SelladoManifiesto | null;
  /** Se selló en una sola pieza y este reporte no lo muestra entero: no se puede comparar. */
  readonly selladoEnUnaPieza?: boolean;
}

/** Lo que se usa de `evidencia-stellar.json` (HU-105): la copia que guardó Pasitos al cerrar. */
export interface EvidenciaMinima {
  readonly contrato: string;
  readonly estado: {
    readonly retos: Readonly<Record<string, { tope: number; entregados: number }>>;
    readonly pantallas: Readonly<Record<string, { llavePublica: string; registradaAt: number }>>;
    readonly cierre: {
      readonly nFinal: number;
      readonly huellaFinal: string;
      readonly cerradoAt: number;
      readonly totales: {
        readonly participaciones: Readonly<Record<string, number>>;
        readonly ganados: string;
        readonly canjeados: string;
        readonly ajustados: string;
        readonly vencidos: string;
      };
      readonly reporte?: string;
    } | null;
    readonly evento?: { readonly inicio: number };
    readonly ficha?: {
      readonly raiz: string;
      readonly version: number;
      readonly selladaAt: number;
    };
  };
  readonly transacciones: readonly {
    readonly operacion: string;
    readonly lote?: number;
    readonly txHash: string;
  }[];
}

/** De dónde salen los archivos: el API, una carpeta o el disco del servidor. */
export interface FuenteArchivos {
  getManifiesto(): Promise<ManifiestoVerificacion>;
  /** `null`: no está. Lanza si no se pudo leer. */
  getLote(numero: number): Promise<ArchivoLote | null>;
  getEvidencia(): Promise<EvidenciaMinima | null>;
  /** Los datos que muestra el reporte, para compararlos con los sellados (T-M417). */
  getDatosReporte?(): Promise<unknown>;
}

/** `lote-037.json`. */
export function getNombreLote(numero: number): string {
  return `lote-${String(numero).padStart(3, '0')}.json`;
}

/** Los nombres de los archivos en una carpeta descargada con `pasitos-verificar --guardar`. */
export const NOMBRE_MANIFIESTO = 'verificacion.json';
export const NOMBRE_EVIDENCIA = 'evidencia-stellar.json';
export const NOMBRE_REPORTE = 'reporte.json';

/**
 * Los archivos, leídos por nombre: del disco en Node. `leer` devuelve `null` si no existe. Aquí no se
 * lee el disco, para que la librería siga sirviendo en el navegador.
 */
export function createFuenteArchivos(
  leer: (nombre: string) => Promise<string | null>,
  manifiesto?: ManifiestoVerificacion,
): FuenteArchivos {
  const leerJson = async (nombre: string): Promise<unknown> => {
    const texto = await leer(nombre);
    return texto === null ? null : JSON.parse(texto);
  };
  return {
    async getManifiesto() {
      const leido = manifiesto ?? (await leerJson(NOMBRE_MANIFIESTO));
      if (!leido) throw new Error(`Falta ${NOMBRE_MANIFIESTO}`);
      return leido as ManifiestoVerificacion;
    },
    getLote: async (numero) => (await leerJson(getNombreLote(numero))) as ArchivoLote | null,
    getEvidencia: async () => (await leerJson(NOMBRE_EVIDENCIA)) as EvidenciaMinima | null,
    getDatosReporte: () => leerJson(NOMBRE_REPORTE),
  };
}
