import qrcode from 'qrcode-generator';
import sharp from 'sharp';
import { fitTitulo, getAnchoTexto } from './titulo';

/**
 * El QR fijo para imprimir (HU-319 §2): el nombre del evento arriba (en hasta tres líneas), el QR grande y el **nombre del
 * QR en chico debajo**, para saber cuál es cada cartel. En PNG (con `sharp`) o en un PDF A4 armado
 * a mano: es un dibujo de rectángulos y dos líneas de texto, no hace falta otra librería.
 */
export interface Imprimible {
  readonly evento: string;
  readonly nombreQr: string;
  readonly url: string;
}

export function getModulos(texto: string): boolean[][] {
  const codigo = qrcode(0, 'M');
  codigo.addData(texto);
  codigo.make();
  const n = codigo.getModuleCount();
  return Array.from({ length: n }, (_, fila) =>
    Array.from({ length: n }, (_, columna) => codigo.isDark(fila, columna)),
  );
}

/** Los módulos oscuros de cada fila, juntos en tramos (menos rectángulos). */
export function getTramos(modulos: boolean[][]): { fila: number; desde: number; largo: number }[] {
  const tramos: { fila: number; desde: number; largo: number }[] = [];
  modulos.forEach((fila, y) => {
    let x = 0;
    while (x < fila.length) {
      if (!fila[x]) {
        x += 1;
        continue;
      }
      const desde = x;
      while (x < fila.length && fila[x]) x += 1;
      tramos.push({ fila: y, desde, largo: x - desde });
    }
  });
  return tramos;
}

function escapeXml(texto: string): string {
  return texto
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

const ANCHO_PNG = 1200;
const ALTO_PNG = 1500;
const LADO_QR_PNG = 1000;
/** La fuente del texto en el PNG: la imagen del API instala DejaVu; las demás, por si corre en otra máquina. */
const FUENTE_PNG = "'DejaVu Sans', 'Liberation Sans', Arial, sans-serif";
/** DejaVu Sans Bold es más ancha que Helvetica Bold, según la letra: esto las cubre con margen. */
const FACTOR_DEJAVU = 1.3;

export function buildSvg(datos: Imprimible): string {
  const modulos = getModulos(datos.url);
  const celda = LADO_QR_PNG / modulos.length;
  const x0 = (ANCHO_PNG - LADO_QR_PNG) / 2;
  const titulo = fitTitulo(datos.evento, 1040, [64, 52, 44], FACTOR_DEJAVU);
  // Cada línea de más alarga la imagen: el QR no se achica ni pierde su margen blanco.
  const extra = (titulo.lineas.length - 1) * titulo.interlineado;
  const alto = ALTO_PNG + extra;
  const y0 = 230 + extra;
  const camino = getTramos(modulos)
    .map(
      (t) =>
        `M${x0 + t.desde * celda},${y0 + t.fila * celda}h${t.largo * celda}v${celda}h${-t.largo * celda}z`,
    )
    .join('');
  const lineas = titulo.lineas
    .map(
      (linea, i) =>
        `<text x="50%" y="${140 + i * titulo.interlineado}" text-anchor="middle" font-family="${FUENTE_PNG}" font-size="${titulo.tamano}" font-weight="700" fill="#0f172a">${escapeXml(linea)}</text>`,
    )
    .join('\n');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${ANCHO_PNG}" height="${alto}">
<rect width="100%" height="100%" fill="#ffffff"/>
${lineas}
<path d="${camino}" fill="#000000" shape-rendering="crispEdges"/>
<text x="50%" y="${y0 + LADO_QR_PNG + 110}" text-anchor="middle" font-family="${FUENTE_PNG}" font-size="40" fill="#0f172a">Escanea para entrar</text>
<text x="50%" y="${y0 + LADO_QR_PNG + 180}" text-anchor="middle" font-family="${FUENTE_PNG}" font-size="28" fill="#475569">${escapeXml(datos.nombreQr)}</text>
</svg>`;
}

export function renderPng(datos: Imprimible): Promise<Buffer> {
  return sharp(Buffer.from(buildSvg(datos)))
    .png()
    .toBuffer();
}

/** Texto para Helvetica (WinAnsi ≈ Latin-1): los acentos del español entran; lo demás, `?`. */
export function toTextoPdf(texto: string): string {
  let salida = '';
  for (const caracter of texto) {
    const codigo = caracter.codePointAt(0) ?? 63;
    const latino = codigo >= 32 && codigo <= 255 && !(codigo >= 127 && codigo < 160);
    const c = latino ? String.fromCharCode(codigo) : '?';
    salida += c === '(' || c === ')' || c === '\\' ? `\\${c}` : c;
  }
  return salida;
}

/** El ancho aproximado de un texto en Helvetica, para centrarlo (0,55 del tamaño por letra). */
function centrar(texto: string, tamano: number, anchoPagina: number): number {
  return Math.max(36, (anchoPagina - [...texto].length * tamano * 0.55) / 2);
}

export function renderPdf(datos: Imprimible): Buffer {
  const ANCHO = 595;
  const ALTO = 842;
  const LADO = 440;
  const modulos = getModulos(datos.url);
  const celda = LADO / modulos.length;
  const x0 = (ANCHO - LADO) / 2;
  const yArriba = 660;
  const f = (n: number) => n.toFixed(2);
  const rectangulos = getTramos(modulos)
    .map(
      (t) =>
        `${f(x0 + t.desde * celda)} ${f(yArriba - (t.fila + 1) * celda)} ${f(t.largo * celda)} ${f(celda)} re`,
    )
    .join('\n');
  // La última línea queda siempre en su lugar; las otras suben.
  const titulo = fitTitulo(datos.evento, ANCHO - 72, [26, 22, 18]);
  const lineas = titulo.lineas.map((linea, i) => {
    const x = (ANCHO - getAnchoTexto(linea) * titulo.tamano) / 2;
    const y = 730 + (titulo.lineas.length - 1 - i) * titulo.interlineado;
    return `BT /F2 ${titulo.tamano} Tf ${f(x)} ${f(y)} Td (${toTextoPdf(linea)}) Tj ET`;
  });
  const nombre = datos.nombreQr.slice(0, 60);
  const contenido = [
    '0 0 0 rg',
    ...lineas,
    rectangulos,
    'f',
    `BT /F1 18 Tf ${f(centrar('Escanea para entrar', 18, ANCHO))} 180 Td (Escanea para entrar) Tj ET`,
    '0.28 0.33 0.41 rg',
    `BT /F1 12 Tf ${f(centrar(nombre, 12, ANCHO))} 150 Td (${toTextoPdf(nombre)}) Tj ET`,
  ].join('\n');
  return wrapPdf(contenido, ANCHO, ALTO);
}

/** Un PDF de una página con Helvetica y Helvetica-Bold (`/F1`, `/F2`) y el dibujo dado. */
export function wrapPdf(contenido: string, ancho: number, alto: number): Buffer {
  const flujo = Buffer.from(contenido, 'latin1');
  const objetos = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${ancho} ${alto}] /Resources << /Font << /F1 5 0 R /F2 6 0 R >> >> /Contents 4 0 R >>`,
    `<< /Length ${flujo.length} >>\nstream\n${contenido}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>',
  ];
  let pdf = '%PDF-1.4\n';
  const posiciones: number[] = [];
  objetos.forEach((objeto, i) => {
    posiciones.push(Buffer.byteLength(pdf, 'latin1'));
    pdf += `${i + 1} 0 obj\n${objeto}\nendobj\n`;
  });
  const inicioXref = Buffer.byteLength(pdf, 'latin1');
  pdf += `xref\n0 ${objetos.length + 1}\n0000000000 65535 f \n`;
  for (const posicion of posiciones) pdf += `${String(posicion).padStart(10, '0')} 00000 n \n`;
  pdf += `trailer\n<< /Size ${objetos.length + 1} /Root 1 0 R >>\nstartxref\n${inicioXref}\n%%EOF\n`;
  return Buffer.from(pdf, 'latin1');
}

export interface ImagenPdf {
  readonly jpeg: Buffer;
  readonly ancho: number;
  readonly alto: number;
}

/**
 * Un PDF de varias páginas (HU-M107 §4 y §1.1) con Helvetica (`/F1`, `/F2`) y una imagen JPEG
 * opcional (`/Im1`) en los recursos de la página 1. `wrapPdf` queda intacto para HU-319.
 */
export function wrapPdfPaginas(
  contenidos: readonly string[],
  ancho: number,
  alto: number,
  imagenPagina1?: ImagenPdf | null,
): Buffer {
  const paginas = contenidos.length > 0 ? contenidos : [''];
  const idImagen = imagenPagina1 ? 5 : null;
  const primerIdPagina = idImagen ? 6 : 5;
  const idsPaginas = paginas.map((_, i) => primerIdPagina + i * 2);

  const objetos: Buffer[] = [
    Buffer.from('<< /Type /Catalog /Pages 2 0 R >>', 'latin1'),
    Buffer.from(
      `<< /Type /Pages /Kids [${idsPaginas.map((id) => `${id} 0 R`).join(' ')}] /Count ${paginas.length} >>`,
      'latin1',
    ),
    Buffer.from(
      '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
      'latin1',
    ),
    Buffer.from(
      '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>',
      'latin1',
    ),
  ];

  if (imagenPagina1) {
    const cabeceraImg = Buffer.from(
      `<< /Type /XObject /Subtype /Image /Width ${imagenPagina1.ancho} /Height ${imagenPagina1.alto} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${imagenPagina1.jpeg.length} >>\nstream\n`,
      'latin1',
    );
    objetos.push(
      Buffer.concat([cabeceraImg, imagenPagina1.jpeg, Buffer.from('\nendstream', 'latin1')]),
    );
  }

  paginas.forEach((contenido, i) => {
    const idContenido = primerIdPagina + i * 2 + 1;
    const xobject = i === 0 && idImagen ? ` /XObject << /Im1 ${idImagen} 0 R >>` : '';
    objetos.push(
      Buffer.from(
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${ancho} ${alto}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >>${xobject} >> /Contents ${idContenido} 0 R >>`,
        'latin1',
      ),
    );
    const flujo = Buffer.from(contenido, 'latin1');
    objetos.push(
      Buffer.concat([
        Buffer.from(`<< /Length ${flujo.length} >>\nstream\n`, 'latin1'),
        flujo,
        Buffer.from('\nendstream', 'latin1'),
      ]),
    );
  });

  const partes: Buffer[] = [Buffer.from('%PDF-1.4\n', 'latin1')];
  let offset = partes[0]?.length ?? 0;
  const posiciones: number[] = [];

  objetos.forEach((objeto, i) => {
    posiciones.push(offset);
    const inicio = Buffer.from(`${i + 1} 0 obj\n`, 'latin1');
    const fin = Buffer.from('\nendobj\n', 'latin1');
    partes.push(inicio, objeto, fin);
    offset += inicio.length + objeto.length + fin.length;
  });

  const inicioXref = offset;
  let cola = `xref\n0 ${objetos.length + 1}\n0000000000 65535 f \n`;
  for (const pos of posiciones) cola += `${String(pos).padStart(10, '0')} 00000 n \n`;
  cola += `trailer\n<< /Size ${objetos.length + 1} /Root 1 0 R >>\nstartxref\n${inicioXref}\n%%EOF\n`;
  partes.push(Buffer.from(cola, 'latin1'));
  return Buffer.concat(partes);
}
