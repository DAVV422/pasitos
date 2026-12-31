import { wrapPdfPaginas, type ImagenPdf } from '../../registro/imprimible';
import { LIENZO_A4, type Lienzo } from './lienzo';

/** Máximo de páginas del PDF del reporte (HU-M107 §4): 1 de resumen + hasta 2 de detalle. */
export const MAX_PAGINAS_PDF = 3;

export interface FilaDetallePdf {
  readonly nombre: string;
  readonly valor: string;
  readonly sello?: string | null;
}

export interface SeccionDetallePdf {
  readonly clave: 'retos' | 'sponsors' | 'premios' | 'lugares' | 'cuestionarios';
  readonly titulo: string;
  readonly filas: readonly FilaDetallePdf[];
}

/**
 * Un bloque del PDF del reporte (T-M104 §2, HU-M107 §3): sabe cuánto alto necesita con `filas`
 * visibles, su mínimo y su prioridad para crecer con el espacio libre.
 */
export interface Bloque {
  readonly clave:
    | 'encabezado'
    | 'hasta-el-final'
    | 'grupos'
    | 'numeros'
    | 'retos'
    | 'sponsors'
    | 'franjas'
    | 'puntos-premios'
    | 'embudo'
    | 'lugares'
    | string;
  /** Alto (en puntos) con `filas` filas visibles. Sin filas recortables, `filas` se ignora. */
  alto(filas: number): number;
  /** Cuántas filas tiene en total y cuántas como mínimo (si se recorta). */
  readonly filas: { readonly total: number; readonly minimo: number };
  /** Prioridad para crecer en el reparto (menor número = mayor prioridad). Sin prioridad = fijo. */
  readonly prioridad?: number;
  /** Si es `true`, entra solo si cabe con su mínimo; si no cabe, se omite. */
  readonly opcional?: boolean;
  /** Dibuja desde `y` (arriba) con `filas` visibles; devuelve las órdenes PDF. */
  dibujar(lienzo: Lienzo, y: number, filas: number, hayDetalle?: boolean): string[];
  /** Si se recortó en la página 1, qué sección completa va a las páginas de detalle. */
  detalle?(): SeccionDetallePdf | null;
}

export interface PiePagina {
  /** Alto reservado desde `MARGEN` hacia arriba (la línea divisoria va en `MARGEN + alto + 8`). */
  readonly alto: number;
  dibujar(lienzo: Lienzo): string[];
}

export interface PosicionBloque {
  readonly clave: string;
  readonly y: number;
  readonly yFin: number;
  readonly filas: number;
  readonly recortado: boolean;
}

export interface ResultadoReparto {
  readonly posiciones: readonly PosicionBloque[];
  readonly incluidos: readonly Bloque[];
  readonly recortados: readonly Bloque[];
  readonly espacioLibre: number;
}

/**
 * Reparte el espacio disponible de la página 1 entre los bloques por prioridad (HU-M107 §3).
 */
export function repartirBloques(
  bloques: readonly Bloque[],
  pieAlto: number,
  lienzo: Lienzo = LIENZO_A4,
): ResultadoReparto {
  const yInicio = lienzo.alto - lienzo.margen - 18;
  // 8 puntos libres arriba de la línea divisoria del pie (`MARGEN + pieAlto + 8`).
  const yLimite = lienzo.margen + pieAlto + 16;
  const espacioTotal = Math.max(0, yInicio - yLimite);

  const filasAsignadas = new Map<Bloque, number>();
  const activos = new Set<Bloque>();

  // 1. Poner fijos y obligatorios con su mínimo.
  for (const b of bloques) {
    if (b.opcional) continue;
    activos.add(b);
    const inicial = b.filas.total > 0 ? Math.min(b.filas.total, Math.max(1, b.filas.minimo)) : 0;
    filasAsignadas.set(b, inicial);
  }

  const altoActual = () => {
    let suma = 0;
    for (const b of bloques) {
      if (!activos.has(b)) continue;
      suma += b.alto(filasAsignadas.get(b) ?? 0);
    }
    return suma;
  };

  // 2. Si con los mínimos ya no entra, bajar mínimos de abajo hacia arriba hasta 1.
  if (altoActual() > espacioTotal) {
    const reducibles = [...bloques].filter((b) => activos.has(b) && b.filas.total > 0).reverse();
    for (const b of reducibles) {
      while (altoActual() > espacioTotal) {
        const cur = filasAsignadas.get(b) ?? 0;
        if (cur <= 1) break;
        filasAsignadas.set(b, cur - 1);
      }
    }
  }

  // 3. Repartir el espacio libre en orden de prioridad.
  const conPrioridad = [...bloques]
    .filter((b) => b.prioridad !== undefined)
    .sort((a, b) => (a.prioridad ?? 99) - (b.prioridad ?? 99));

  for (const b of conPrioridad) {
    let libre = espacioTotal - altoActual();
    if (libre <= 0) break;

    if (b.opcional) {
      const minFilas = b.filas.total > 0 ? Math.min(b.filas.total, Math.max(1, b.filas.minimo)) : 0;
      const costoMin = b.alto(minFilas);
      if (costoMin > libre) continue;
      activos.add(b);
      filasAsignadas.set(b, minFilas);
      libre = espacioTotal - altoActual();
    }

    if (b.filas.total === 0) continue;

    // Crecer filas mientras entren (probando también completar toda la lista, que quita "y N más").
    let actual = filasAsignadas.get(b) ?? 0;
    if (actual < b.filas.total) {
      const costoCompleto = b.alto(b.filas.total) - b.alto(actual);
      if (costoCompleto <= libre) {
        filasAsignadas.set(b, b.filas.total);
        continue;
      }
      while (actual < b.filas.total) {
        const siguiente = actual + 1;
        const costo = b.alto(siguiente) - b.alto(actual);
        if (costo > espacioTotal - altoActual()) break;
        actual = siguiente;
        filasAsignadas.set(b, actual);
      }
    }
  }

  // 4. Calcular posiciones finales en orden.
  const posiciones: PosicionBloque[] = [];
  const incluidos: Bloque[] = [];
  const recortados: Bloque[] = [];
  let y = yInicio;

  for (const b of bloques) {
    if (!activos.has(b)) continue;
    const filas = filasAsignadas.get(b) ?? 0;
    const alto = b.alto(filas);
    const recortado = b.filas.total > 0 && filas < b.filas.total;
    posiciones.push({ clave: b.clave, y, yFin: y - alto, filas, recortado });
    incluidos.push(b);
    if (recortado) recortados.push(b);
    y -= alto;
  }

  return {
    posiciones,
    incluidos,
    recortados,
    espacioLibre: Math.max(0, y - yLimite),
  };
}

/** Compatibilidad para pruebas que inspeccionan las posiciones de bloques. */
export function layoutBloques(
  bloques: readonly Bloque[],
  lienzo: Lienzo = LIENZO_A4,
  pieAlto = 56,
): PosicionBloque[] {
  return [...repartirBloques(bloques, pieAlto, lienzo).posiciones];
}

const ALTO_FILA_DETALLE = 12;
const MIN_FILAS_SIN_PARTIR = 4; // No deja 3 filas o menos sueltas al final de una página (HU-M107 §4).

function buildPaginasDetalle(
  secciones: readonly SeccionDetallePdf[],
  nombreEvento: string,
  lienzo: Lienzo,
): string[] {
  if (secciones.length === 0) return [];
  const maxPaginasDetalle = MAX_PAGINAS_PDF - 1;
  const paginas: string[][] = [];
  const yPieNumero = lienzo.margen + 14;
  const anchoUtil = lienzo.ancho - 2 * lienzo.margen;
  const anchoValor = 135;
  const anchoNombre = anchoUtil - anchoValor - 10;
  const xValor = lienzo.margen + anchoNombre + 10;

  let paginaActual: string[] = [];
  let y = 0;

  const abrirPagina = (primeraDetalle: boolean) => {
    paginaActual = ['0 0 0 rg'];
    y = lienzo.alto - lienzo.margen - 10;
    paginaActual.push(
      lienzo.gris(0.3),
      lienzo.texto(lienzo.margen, y, 9, lienzo.cortar(nombreEvento, 9, anchoUtil)),
    );
    y -= 18;
    if (primeraDetalle) {
      paginaActual.push(lienzo.gris(0), lienzo.texto(lienzo.margen, y, 14, 'Detalle', true));
      y -= 20;
    }
    paginas.push(paginaActual);
  };

  abrirPagina(true);

  const filasDisponibles = () => Math.floor((y - yPieNumero) / ALTO_FILA_DETALLE);

  for (let sIdx = 0; sIdx < secciones.length; sIdx++) {
    const seccion = secciones[sIdx];
    if (!seccion || seccion.filas.length === 0) continue;

    let indice = 0;
    let continuacion = false;

    while (indice < seccion.filas.length) {
      // Necesitamos espacio para el título (16pt) + al menos 4 filas (o las que queden si son <= 3).
      const restantes = seccion.filas.length - indice;
      const filasNecesarias = Math.min(restantes, MIN_FILAS_SIN_PARTIR);
      const altoTitulo = 16;
      const cabenTrasTitulo = Math.floor((y - altoTitulo - yPieNumero) / ALTO_FILA_DETALLE);

      if (cabenTrasTitulo < filasNecesarias) {
        if (paginas.length < maxPaginasDetalle) {
          abrirPagina(false);
        } else if (cabenTrasTitulo < 2) {
          // Última página de detalle y no cabe ni 1 fila + aviso: se avisa lo que queda afuera
          // (esta sección y las siguientes) en vez de omitirlo sin decirlo. El aviso va donde
          // estaba el espacio entre secciones, justo debajo de la última fila escrita.
          const afuera = secciones.slice(sIdx).filter((s) => s.filas.length > 0);
          const faltan = restantes + afuera.slice(1).reduce((n, s) => n + s.filas.length, 0);
          const titulos = afuera.map((s) => s.titulo).join(', ');
          paginaActual.push(
            lienzo.gris(0.3),
            lienzo.texto(
              lienzo.margen,
              y + 8,
              9,
              lienzo.cortar(
                `y ${faltan} más (${titulos}): la lista completa está en el CSV.`,
                9,
                anchoUtil,
              ),
            ),
          );
          return paginas.map((p) => p.join('\n'));
        }
      }

      const esUltimaPagina = paginas.length >= maxPaginasDetalle;
      const titulo = continuacion ? `${seccion.titulo} (sigue)` : seccion.titulo;
      paginaActual.push(lienzo.gris(0), lienzo.texto(lienzo.margen, y, 11, titulo, true));
      y -= altoTitulo;

      let caben = filasDisponibles();
      // Si es la última página y no caben todas las filas (de esta sección o quedan secciones), reservar 1 fila para el aviso CSV.
      const quedanOtrasSecciones = sIdx < secciones.length - 1;
      const necesitaCorteCsv =
        esUltimaPagina && (restantes > caben || (restantes === caben && quedanOtrasSecciones));
      if (necesitaCorteCsv) {
        caben = Math.max(0, caben - 1);
      }

      const tomar = Math.min(restantes, caben);
      for (let i = 0; i < tomar; i++) {
        const fila = seccion.filas[indice + i];
        if (!fila) continue;
        const valorCompleto = fila.sello ? `${fila.valor}  ${fila.sello}` : fila.valor;
        paginaActual.push(
          lienzo.gris(0),
          lienzo.texto(lienzo.margen, y, 9, lienzo.cortar(fila.nombre, 9, anchoNombre)),
          lienzo.texto(xValor, y, 9, lienzo.cortar(valorCompleto, 9, anchoValor)),
        );
        y -= ALTO_FILA_DETALLE;
      }
      indice += tomar;

      if (indice < seccion.filas.length) {
        if (esUltimaPagina) {
          const faltan = seccion.filas.length - indice;
          paginaActual.push(
            lienzo.gris(0.3),
            lienzo.texto(lienzo.margen, y, 9, `y ${faltan} más: la lista completa está en el CSV.`),
          );
          return paginas.map((p) => p.join('\n'));
        }
        continuacion = true;
        abrirPagina(false);
      } else {
        y -= 8;
      }
    }
  }

  return paginas.map((p) => p.join('\n'));
}

export interface OpcionesPaginaPdf {
  readonly nombreEvento?: string;
  readonly imagenPagina1?: ImagenPdf | null;
}

/**
 * Arma el PDF (1 a 3 páginas): reparte la página 1, dibuja el pie abajo y agrega páginas de
 * detalle si alguna lista se recortó (HU-M107 §3 y §4).
 */
export function buildPagina(
  bloques: readonly Bloque[],
  pie: PiePagina,
  lienzo: Lienzo = LIENZO_A4,
  opciones: OpcionesPaginaPdf = {},
): Buffer {
  const reparto = repartirBloques(bloques, pie.alto, lienzo);

  const ordenDetalle: readonly SeccionDetallePdf['clave'][] = [
    'retos',
    'sponsors',
    'cuestionarios',
    'premios',
    'lugares',
  ];
  const seccionesDetalle: SeccionDetallePdf[] = [];
  for (const clave of ordenDetalle) {
    for (const bloque of reparto.recortados) {
      const sec = bloque.detalle?.();
      if (sec && sec.clave === clave) seccionesDetalle.push(sec);
    }
  }

  const hayDetalle = seccionesDetalle.length > 0;
  const partesP1: string[] = ['0 0 0 rg'];
  reparto.incluidos.forEach((bloque, i) => {
    const pos = reparto.posiciones[i];
    if (!pos) return;
    partesP1.push(...bloque.dibujar(lienzo, pos.y, pos.filas, hayDetalle));
  });
  partesP1.push(...pie.dibujar(lienzo));

  const paginasDetalle = hayDetalle
    ? buildPaginasDetalle(seccionesDetalle, opciones.nombreEvento ?? '', lienzo)
    : [];

  const contenidos = [partesP1.join('\n'), ...paginasDetalle];
  const totalPaginas = contenidos.length;

  if (totalPaginas > 1) {
    const conNumeracion = contenidos.map((contenido, idx) => {
      const etiqueta = `${idx + 1} de ${totalPaginas}`;
      const x = lienzo.ancho - lienzo.margen - etiqueta.length * 4.2;
      const num = [lienzo.gris(0.3), lienzo.texto(x, lienzo.margen - 2, 8, etiqueta)].join('\n');
      return `${contenido}\n${num}`;
    });
    return wrapPdfPaginas(conNumeracion, lienzo.ancho, lienzo.alto, opciones.imagenPagina1);
  }

  return wrapPdfPaginas(contenidos, lienzo.ancho, lienzo.alto, opciones.imagenPagina1);
}
