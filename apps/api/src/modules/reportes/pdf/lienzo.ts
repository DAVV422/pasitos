import { getModulos, getTramos, toTextoPdf } from '../../registro/imprimible';
import { fitTitulo } from '../../registro/titulo';

/** Medidas y piezas de dibujo del PDF A4 en blanco y negro (T-M104 §1). */
export const ANCHO = 595;
export const ALTO = 842;
export const MARGEN = 40;

export const f = (n: number): string => n.toFixed(2);

/**
 * Texto en Helvetica (`/F1` normal, `/F2` negrita). Reemplaza la raya `—` por `-` para que nunca
 * salga `?` en WinAnsi (HU-M102 §2).
 */
export function texto(
  x: number,
  y: number,
  tamano: number,
  valor: string,
  negrita = false,
): string {
  const limpio = valor.replaceAll('—', '-');
  return `BT /${negrita ? 'F2' : 'F1'} ${tamano} Tf ${f(x)} ${f(y)} Td (${toTextoPdf(limpio)}) Tj ET`;
}

/** Corta un texto para que entre en `ancho` puntos (≈ 0,5 del tamaño por letra). */
export function cortar(valor: string, tamano: number, ancho: number): string {
  const max = Math.floor(ancho / (tamano * 0.5));
  return valor.length > max ? `${valor.slice(0, max - 3)}...` : valor;
}

/** El título de la página 1, entero: en más líneas y con letra más chica si es largo. */
export function buildTitulo(
  valor: string,
  ancho: number,
  tamanos: readonly number[],
): { readonly extra: number; readonly dibujar: (x: number, y: number) => readonly string[] } {
  const { lineas, tamano, interlineado } = fitTitulo(valor, ancho, tamanos);
  return {
    extra: (lineas.length - 1) * interlineado,
    dibujar: (x, y) => lineas.map((l, i) => texto(x, y - i * interlineado, tamano, l, true)),
  };
}

export const gris = (nivel: number): string => `${nivel} ${nivel} ${nivel} rg`;

export function linea(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  grosor = 0.5,
): readonly string[] {
  return [`0 0 0 RG ${grosor} w`, `${x1} ${f(y1)} m ${x2} ${f(y2)} l S`];
}

export function caja(
  x: number,
  y: number,
  ancho: number,
  alto: number,
  grosor = 0.8,
): readonly string[] {
  return [`0 0 0 RG ${grosor} w`, `${f(x)} ${f(y)} ${f(ancho)} ${alto} re S`];
}

export function barra(
  x: number,
  y: number,
  ancho: number,
  alto: number,
  nivelGris = 0.45,
): readonly string[] {
  return [gris(nivelGris), `${f(x)} ${f(y)} ${f(ancho)} ${alto} re f`];
}

export function qr(enlace: string, x0: number, yArriba: number, lado: number): readonly string[] {
  const modulos = getModulos(enlace);
  const celda = lado / modulos.length;
  return [
    '0 0 0 rg',
    getTramos(modulos)
      .map(
        (t) =>
          `${f(x0 + t.desde * celda)} ${f(yArriba - (t.fila + 1) * celda)} ${f(t.largo * celda)} ${f(celda)} re`,
      )
      .join('\n'),
    'f',
  ];
}

export interface Lienzo {
  readonly ancho: number;
  readonly alto: number;
  readonly margen: number;
  readonly texto: typeof texto;
  readonly cortar: typeof cortar;
  readonly gris: typeof gris;
  readonly linea: typeof linea;
  readonly caja: typeof caja;
  readonly barra: typeof barra;
  readonly qr: typeof qr;
}

export const LIENZO_A4: Lienzo = {
  ancho: ANCHO,
  alto: ALTO,
  margen: MARGEN,
  texto,
  cortar,
  gris,
  linea,
  caja,
  barra,
  qr,
};
