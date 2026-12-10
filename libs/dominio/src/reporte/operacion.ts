import { FORMAS_DE_ENTRAR, type FormaDeEntrar } from './reporte';

/**
 * Reporte de operación interno para el equipo (HU-M110): solo D y C (`reporte.operacion.read`).
 * Nunca lleva nombres ni datos de asistentes; los motivos de texto libre se muestran agrupados
 * solo en el panel y nunca salen en el CSV.
 */

export interface MotivoAgrupado {
  readonly motivo: string;
  readonly total: number;
}

export interface DatosOperacion {
  readonly evento: {
    readonly nombre: string;
    readonly slug: string;
    readonly zonaHoraria: string;
    readonly cerradoAt: string | null;
  };
  readonly puerta: {
    readonly porForma: readonly { readonly forma: FormaDeEntrar; readonly total: number }[];
    readonly porRegistrador: readonly { readonly nombre: string; readonly total: number }[];
    readonly checkInsAnulados: number;
    /** HU-M204: personas sacadas del evento (siguen contando como presentes). */
    readonly personasSacadas?: number;
    /** Top 10 motivos de texto libre agrupados; solo para el panel, nunca en CSV. */
    readonly motivosAnulacion: readonly MotivoAgrupado[];
  };
  readonly ajustes: {
    readonly porCategoria: readonly {
      readonly categoria: string;
      readonly cantidad: number;
      readonly puntos: number;
    }[];
    readonly porAutor: readonly {
      readonly nombre: string;
      readonly cantidad: number;
      readonly puntos: number;
    }[];
    readonly anulacionesPorTipo: readonly { readonly tipo: string; readonly total: number }[];
  };
  readonly retos: {
    readonly agotados: readonly {
      readonly numero: number;
      readonly nombre: string;
      readonly tope: number;
      readonly agotadoAt: string;
    }[];
    readonly sinParticipaciones: readonly { readonly numero: number; readonly nombre: string }[];
    /**
     * T-M201: los retos con participaciones anuladas. Cada anulación subió el tope en 1: el tope
     * que se ve es el nuevo.
     */
    readonly conAnulados: readonly {
      readonly numero: number;
      readonly nombre: string;
      readonly tope: number;
      readonly anulados: number;
    }[];
  };
  readonly premios: {
    readonly inventario: readonly {
      readonly nombre: string;
      readonly stockTotal: number;
      readonly entregado: number;
      readonly anulado: number;
      /** Tendría que ser 0 al cierre; si es > 0, el panel lo marca en rojo. */
      readonly reservado: number;
      readonly sobrante: number;
      readonly agotadoAt: string | null;
    }[];
    readonly canjesAnulados: number;
    /** Top 10 motivos de texto libre agrupados; solo para el panel, nunca en CSV. */
    readonly motivosAnulacion: readonly MotivoAgrupado[];
  };
  readonly fotos: {
    readonly enviadas: number;
    readonly aprobadas: number;
    readonly rechazadasSistema: number;
    readonly rechazadasPorMotivo: readonly { readonly motivo: string; readonly total: number }[];
    readonly pendientesAlCierre: number;
    /** Segundos (mediana y máximo) entre `created_at` y `revisada_at`; `null` sin revisadas. */
    readonly tiempoRevisionSeg: { readonly mediana: number; readonly maximo: number } | null;
  };
  readonly alertas: readonly {
    readonly tipo: string;
    readonly prioridad: string;
    readonly estado: string;
    readonly resolucion: string | null;
    readonly total: number;
  }[];
}

/** Agrupa motivos de texto libre por texto exacto y devuelve los `limite` (10) más frecuentes. */
export function groupMotivosTexto(
  motivos: readonly (string | null | undefined)[],
  limite = 10,
): MotivoAgrupado[] {
  const mapa = new Map<string, number>();
  for (const raw of motivos) {
    const limpio = (raw ?? '').trim();
    const clave = limpio || 'Sin motivo';
    mapa.set(clave, (mapa.get(clave) ?? 0) + 1);
  }
  return [...mapa]
    .map(([motivo, total]) => ({ motivo, total }))
    .sort((a, b) => b.total - a.total || a.motivo.localeCompare(b.motivo))
    .slice(0, limite);
}

function toCeldaCsvOp(valor: string | number): string {
  const texto = String(valor);
  const seguro = /^[=+\-@]/.test(texto) && typeof valor === 'string' ? `'${texto}` : texto;
  return /[",\n\r]/.test(seguro) ? `"${seguro.replace(/"/g, '""')}"` : seguro;
}

/**
 * CSV de operación (HU-M110 §2): UTF-8 con BOM, `seccion,indicador,detalle,valor`.
 * No incluye motivos de texto libre (decidido el 02/12: solo en el panel para D y C).
 */
export function buildCsvOperacion(datos: DatosOperacion): string {
  const filas: (string | number)[][] = [['seccion', 'indicador', 'detalle', 'valor']];
  const fila = (seccion: string, indicador: string, detalle: string, valor: string | number) =>
    filas.push([seccion, indicador, detalle, valor]);

  for (const f of datos.puerta.porForma) {
    fila('puerta', 'por_forma', FORMAS_DE_ENTRAR[f.forma], f.total);
  }
  for (const r of datos.puerta.porRegistrador) {
    fila('puerta', 'por_registrador', r.nombre, r.total);
  }
  fila('puerta', 'check_ins_anulados', '', datos.puerta.checkInsAnulados);
  fila('puerta', 'personas_sacadas', '', datos.puerta.personasSacadas ?? 0);

  for (const c of datos.ajustes.porCategoria) {
    fila('ajustes', 'cantidad', c.categoria, c.cantidad);
    fila('ajustes', 'puntos', c.categoria, c.puntos);
  }
  for (const a of datos.ajustes.porAutor) {
    fila('ajustes', 'por_autor_cantidad', a.nombre, a.cantidad);
    fila('ajustes', 'por_autor_puntos', a.nombre, a.puntos);
  }
  for (const an of datos.ajustes.anulacionesPorTipo) {
    fila('ajustes', 'anulaciones', an.tipo, an.total);
  }

  for (const r of datos.retos.agotados) {
    fila('retos', 'agotado_at', r.nombre, r.agotadoAt);
  }
  for (const r of datos.retos.sinParticipaciones) {
    fila('retos', 'sin_participaciones', r.nombre, 0);
  }
  for (const r of datos.retos.conAnulados) {
    fila('retos', 'anulados', r.nombre, r.anulados);
  }

  for (const p of datos.premios.inventario) {
    fila('premios', 'stock_total', p.nombre, p.stockTotal);
    fila('premios', 'entregado', p.nombre, p.entregado);
    fila('premios', 'anulado', p.nombre, p.anulado);
    fila('premios', 'reservado', p.nombre, p.reservado);
    fila('premios', 'sobrante', p.nombre, p.sobrante);
    if (p.agotadoAt) fila('premios', 'agotado_at', p.nombre, p.agotadoAt);
  }
  fila('premios', 'canjes_anulados', '', datos.premios.canjesAnulados);

  fila('fotos', 'enviadas', '', datos.fotos.enviadas);
  fila('fotos', 'aprobadas', '', datos.fotos.aprobadas);
  fila('fotos', 'rechazadas_sistema', '', datos.fotos.rechazadasSistema);
  for (const m of datos.fotos.rechazadasPorMotivo) {
    fila('fotos', 'rechazada_motivo', m.motivo, m.total);
  }
  fila('fotos', 'pendientes_al_cierre', '', datos.fotos.pendientesAlCierre);
  if (datos.fotos.tiempoRevisionSeg) {
    fila('fotos', 'tiempo_revision_mediana_seg', '', datos.fotos.tiempoRevisionSeg.mediana);
    fila('fotos', 'tiempo_revision_maximo_seg', '', datos.fotos.tiempoRevisionSeg.maximo);
  }

  for (const al of datos.alertas) {
    const detalle = [al.tipo, al.prioridad, al.estado, al.resolucion].filter(Boolean).join(' · ');
    fila('alertas', 'total', detalle, al.total);
  }

  return '\uFEFF' + filas.map((f) => f.map(toCeldaCsvOp).join(',')).join('\r\n') + '\r\n';
}
