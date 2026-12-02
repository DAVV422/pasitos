/**
 * Ayudante de pruebas (T-M101 §2): lee el texto y las páginas de un PDF sin comprimir armado por
 * `wrapPdf`. Solo se usa en pruebas.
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
  readonly rectangulos: readonly RectanguloPdf[];
  readonly flujos: readonly string[];
}

function unescapePdf(valor: string): string {
  return valor.replace(/\\([()\\])/g, '$1');
}

export function readPdf(pdf: Buffer): ContenidoPdf {
  const crudo = pdf.toString('latin1');
  const cuentaMatch = /\/Count\s+(\d+)/.exec(crudo);
  const paginas = cuentaMatch ? Number(cuentaMatch[1]) : 0;

  const flujos: string[] = [];
  const regexFlujo = /stream\n([\s\S]*?)\nendstream/g;
  let matchFlujo: RegExpExecArray | null;
  while ((matchFlujo = regexFlujo.exec(crudo)) !== null) {
    flujos.push(matchFlujo[1] ?? '');
  }

  const textos: TextoPdf[] = [];
  const rectangulos: RectanguloPdf[] = [];
  const regexTexto =
    /BT \/F([12]) (\d+(?:\.\d+)?) Tf (-?\d+(?:\.\d+)?) (-?\d+(?:\.\d+)?) Td \(([^)\\]*(?:\\.[^)\\]*)*)\) Tj ET/g;
  const regexRect = /(-?\d+(?:\.\d+)?) (-?\d+(?:\.\d+)?) (-?\d+(?:\.\d+)?) (-?\d+(?:\.\d+)?) re\b/g;

  for (const flujo of flujos) {
    let matchTexto: RegExpExecArray | null;
    while ((matchTexto = regexTexto.exec(flujo)) !== null) {
      textos.push({
        negrita: matchTexto[1] === '2',
        tamano: Number(matchTexto[2]),
        x: Number(matchTexto[3]),
        y: Number(matchTexto[4]),
        texto: unescapePdf(matchTexto[5] ?? ''),
      });
    }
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

  return { paginas, textos, rectangulos, flujos };
}
