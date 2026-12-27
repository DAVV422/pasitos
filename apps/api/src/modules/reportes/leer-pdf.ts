/**
 * Ayudante de pruebas (T-M101 §2, HU-M107): lee el texto, rectángulos, páginas e imágenes de un
 * PDF armado por `wrapPdf` o `wrapPdfPaginas`. Solo se usa en pruebas.
 */

export interface TextoPdf {
  readonly texto: string;
  readonly x: number;
  readonly y: number;
  readonly tamano: number;
  readonly negrita: boolean;
}

export interface RectanguloPdf {
  readonly x: number;
  readonly y: number;
  readonly ancho: number;
  readonly alto: number;
}

export interface ContenidoPdf {
  readonly paginas: number;
  readonly textos: readonly TextoPdf[];
  readonly porPagina: readonly (readonly TextoPdf[])[];
  readonly rectangulos: readonly RectanguloPdf[];
  readonly flujos: readonly string[];
  readonly tieneImagenDct: boolean;
  readonly paginasConImagen: readonly number[];
}

function unescapePdf(valor: string): string {
  return valor.replace(/\\([()\\])/g, '$1');
}

export function readPdf(pdf: Buffer): ContenidoPdf {
  const crudo = pdf.toString('latin1');
  const cuentaMatch = /\/Count\s+(\d+)/.exec(crudo);
  const paginas = cuentaMatch ? Number(cuentaMatch[1]) : 0;
  const tieneImagenDct = /\/Subtype\s+\/Image[\s\S]*?\/Filter\s+\/DCTDecode/.test(crudo);

  // Qué páginas (1-based) declaran `/XObject << /Im1`.
  const paginasConImagen: number[] = [];
  const regexPagina = /\/Type\s+\/Page\b[\s\S]*?\/Contents\s+\d+\s+0\s+R\s*>>/g;
  let matchPagina: RegExpExecArray | null;
  let numPagina = 0;
  while ((matchPagina = regexPagina.exec(crudo)) !== null) {
    numPagina += 1;
    if (/\/XObject\s*<<\s*\/Im1\b/.test(matchPagina[0])) {
      paginasConImagen.push(numPagina);
    }
  }

  // Extrae solo los streams de contenido (omite streams binarios `/DCTDecode`).
  const flujos: string[] = [];
  const regexObjeto = /(\d+)\s+0\s+obj\n([\s\S]*?)\nendobj/g;
  let matchObj: RegExpExecArray | null;
  while ((matchObj = regexObjeto.exec(crudo)) !== null) {
    const cuerpo = matchObj[2] ?? '';
    if (cuerpo.includes('/DCTDecode')) continue;
    const matchStream = /stream\n([\s\S]*?)\nendstream/.exec(cuerpo);
    if (matchStream) {
      flujos.push(matchStream[1] ?? '');
    }
  }

  const textos: TextoPdf[] = [];
  const porPagina: TextoPdf[][] = [];
  const rectangulos: RectanguloPdf[] = [];
  const regexTexto =
    /BT \/F([12]) (\d+(?:\.\d+)?) Tf (-?\d+(?:\.\d+)?) (-?\d+(?:\.\d+)?) Td \(([^)\\]*(?:\\.[^)\\]*)*)\) Tj ET/g;
  const regexRect = /(-?\d+(?:\.\d+)?) (-?\d+(?:\.\d+)?) (-?\d+(?:\.\d+)?) (-?\d+(?:\.\d+)?) re\b/g;

  for (const flujo of flujos) {
    const textosPagina: TextoPdf[] = [];
    let matchTexto: RegExpExecArray | null;
    while ((matchTexto = regexTexto.exec(flujo)) !== null) {
      const item: TextoPdf = {
        negrita: matchTexto[1] === '2',
        tamano: Number(matchTexto[2]),
        x: Number(matchTexto[3]),
        y: Number(matchTexto[4]),
        texto: unescapePdf(matchTexto[5] ?? ''),
      };
      textos.push(item);
      textosPagina.push(item);
    }
    porPagina.push(textosPagina);

    let matchRect: RegExpExecArray | null;
    while ((matchRect = regexRect.exec(flujo)) !== null) {
      rectangulos.push({
        x: Number(matchRect[1]),
        y: Number(matchRect[2]),
        ancho: Number(matchRect[3]),
        alto: Number(matchRect[4]),
      });
    }
  }

  return { paginas, textos, porPagina, rectangulos, flujos, tieneImagenDct, paginasConImagen };
}
