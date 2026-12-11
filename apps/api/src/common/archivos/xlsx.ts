import { buildZip, type EntradaZip } from './zip';

/**
 * Un `.xlsx` mínimo en memoria, sin librerías (HU-M210 §4): un ZIP con el XML de SpreadsheetML.
 *
 * - El texto va como `inlineStr`: **nunca es una fórmula**, aunque empiece con `=`, y Excel no le
 *   quita los ceros a la izquierda a un carnet ni pone `7,12E+07` en un celular.
 * - Los números van como números; las fechas, como número de serie de Excel con formato
 *   `dd/mm/aaaa hh:mm`, en la hora local que se pida (la del evento).
 * - Encabezado en negrita, fijo y con filtros, si la hoja lo pide.
 */

export type CeldaXlsx = string | number | Date | null;

export interface ColumnaXlsx {
  readonly titulo: string;
  /** En caracteres, como lo mide Excel. */
  readonly ancho: number;
}

export interface HojaXlsx {
  readonly nombre: string;
  readonly columnas: readonly ColumnaXlsx[];
  readonly filas: readonly (readonly CeldaXlsx[])[];
  /** Encabezado fijo y con filtros. Por defecto, sí. */
  readonly tabla?: boolean;
}

/** Lo máximo que guarda una celda de Excel. */
const MAXIMO_TEXTO_CELDA = 32_767;
/** El largo máximo del nombre de una hoja. */
const MAXIMO_NOMBRE_HOJA = 31;

const XMLNS_MAIN = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const XMLNS_REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const XMLNS_PKG_REL = 'http://schemas.openxmlformats.org/package/2006/relationships';
const CABECERA = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';

/** Los estilos de `styles.xml`, por su índice en `cellXfs`. */
const ESTILO = { normal: 0, encabezado: 1, fecha: 2, texto: 3 } as const;

/** Quita lo que XML 1.0 no admite (controles, sustitutos sueltos, `U+FFFE`/`U+FFFF`). */
// eslint-disable-next-line no-control-regex -- justamente, para quitarlos
const NO_XML = /[^\x09\x0A\x0D\x20-퟿-�\u{10000}-\u{10FFFF}]/gu;

export function escapeXml(texto: string): string {
  return texto
    .replace(NO_XML, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/** `0` → `A`, `25` → `Z`, `26` → `AA`. */
export function getLetraColumna(indice: number): string {
  let letra = '';
  for (let n = indice + 1; n > 0; n = Math.floor((n - 1) / 26)) {
    letra = String.fromCharCode(65 + ((n - 1) % 26)) + letra;
  }
  return letra;
}

/** El nombre de una hoja como lo acepta Excel: sin `[]:*?/\`, máximo 31 y sin repetirse. */
export function toNombresHoja(nombres: readonly string[]): string[] {
  const usados = new Set<string>();
  return nombres.map((nombre, i) => {
    const limpio =
      nombre
        .replace(NO_XML, '')
        .replace(/[[\]:*?/\\]/g, ' ')
        .replace(/^'+|'+$/g, '')
        .trim()
        .slice(0, MAXIMO_NOMBRE_HOJA) || `Hoja ${String(i + 1)}`;
    let candidato = limpio;
    for (let n = 2; usados.has(candidato.toLowerCase()); n++) {
      const sufijo = ` (${String(n)})`;
      candidato = limpio.slice(0, MAXIMO_NOMBRE_HOJA - sufijo.length) + sufijo;
    }
    usados.add(candidato.toLowerCase());
    return candidato;
  });
}

const formatos = new Map<string, Intl.DateTimeFormat>();

function getFormato(zonaHoraria: string): Intl.DateTimeFormat {
  let formato = formatos.get(zonaHoraria);
  if (!formato) {
    formato = new Intl.DateTimeFormat('en-US', {
      timeZone: zonaHoraria,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    });
    formatos.set(zonaHoraria, formato);
  }
  return formato;
}

/**
 * El número de serie de Excel (días desde el 30/12/1899) de la hora local de `fecha` en
 * `zonaHoraria`. Con `Intl`, así vale también en las zonas con cambio de horario.
 */
export function toFechaExcel(fecha: Date, zonaHoraria: string): number {
  const partes = Object.fromEntries(
    getFormato(zonaHoraria)
      .formatToParts(fecha)
      .map((p) => [p.type, Number(p.value)]),
  ) as Record<string, number>;
  const local = Date.UTC(
    partes['year'] ?? 1970,
    (partes['month'] ?? 1) - 1,
    partes['day'] ?? 1,
    partes['hour'] ?? 0,
    partes['minute'] ?? 0,
    partes['second'] ?? 0,
  );
  return local / 86_400_000 + 25_569;
}

function buildCelda(ref: string, valor: CeldaXlsx, zonaHoraria: string, estilo?: number): string {
  if (valor === null) return '';
  if (valor instanceof Date) {
    return `<c r="${ref}" s="${String(ESTILO.fecha)}"><v>${String(toFechaExcel(valor, zonaHoraria))}</v></c>`;
  }
  if (typeof valor === 'number') {
    return Number.isFinite(valor) ? `<c r="${ref}"><v>${String(valor)}</v></c>` : '';
  }
  const texto = escapeXml(valor.slice(0, MAXIMO_TEXTO_CELDA));
  return `<c r="${ref}" t="inlineStr" s="${String(estilo ?? ESTILO.texto)}"><is><t xml:space="preserve">${texto}</t></is></c>`;
}

function getRango(hoja: HojaXlsx): string {
  const ultima = getLetraColumna(Math.max(hoja.columnas.length - 1, 0));
  return `A1:${ultima}${String(hoja.filas.length + 1)}`;
}

function buildHoja(hoja: HojaXlsx, indice: number, zonaHoraria: string): string {
  const tabla = hoja.tabla ?? true;
  const vista = tabla
    ? '<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A2" sqref="A2"/>'
    : '';
  const columnas = hoja.columnas
    .map(
      (c, i) =>
        `<col min="${String(i + 1)}" max="${String(i + 1)}" width="${String(c.ancho)}" customWidth="1"/>`,
    )
    .join('');
  const encabezado = hoja.columnas
    .map((c, i) => buildCelda(`${getLetraColumna(i)}1`, c.titulo, zonaHoraria, ESTILO.encabezado))
    .join('');
  const filas = hoja.filas
    .map((fila, f) => {
      const numero = String(f + 2);
      const celdas = fila
        .map((valor, i) => buildCelda(`${getLetraColumna(i)}${numero}`, valor, zonaHoraria))
        .join('');
      return `<row r="${numero}">${celdas}</row>`;
    })
    .join('');
  return (
    `${CABECERA}<worksheet xmlns="${XMLNS_MAIN}" xmlns:r="${XMLNS_REL}">` +
    `<sheetViews><sheetView workbookViewId="0"${indice === 0 ? ' tabSelected="1"' : ''}>${vista}</sheetView></sheetViews>` +
    '<sheetFormatPr defaultRowHeight="15"/>' +
    (columnas ? `<cols>${columnas}</cols>` : '') +
    `<sheetData><row r="1">${encabezado}</row>${filas}</sheetData>` +
    (tabla && hoja.columnas.length > 0 ? `<autoFilter ref="${getRango(hoja)}"/>` : '') +
    '</worksheet>'
  );
}

const ESTILOS =
  `${CABECERA}<styleSheet xmlns="${XMLNS_MAIN}">` +
  '<numFmts count="1"><numFmt numFmtId="164" formatCode="dd/mm/yyyy hh:mm"/></numFmts>' +
  '<fonts count="2"><font><sz val="11"/><name val="Calibri"/><family val="2"/></font>' +
  '<font><b/><sz val="11"/><name val="Calibri"/><family val="2"/></font></fonts>' +
  '<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>' +
  '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>' +
  '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
  '<cellXfs count="4">' +
  '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' +
  '<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>' +
  '<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>' +
  '<xf numFmtId="49" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>' +
  '</cellXfs>' +
  '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>' +
  '</styleSheet>';

/** El libro completo. Las fechas se escriben en la hora local de `zonaHoraria`. */
export function buildXlsx(
  hojas: readonly HojaXlsx[],
  opciones: { readonly zonaHoraria: string; readonly fecha?: Date },
): Buffer {
  if (hojas.length === 0) throw new Error('Un libro necesita al menos una hoja');
  const fecha = opciones.fecha ?? new Date();
  const nombres = toNombresHoja(hojas.map((h) => h.nombre));
  const n = hojas.length;

  const tiposHojas = nombres
    .map(
      (_, i) =>
        `<Override PartName="/xl/worksheets/sheet${String(i + 1)}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`,
    )
    .join('');
  const tipos =
    `${CABECERA}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
    '<Default Extension="xml" ContentType="application/xml"/>' +
    '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
    tiposHojas +
    '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
    '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>' +
    '<Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/>' +
    '</Types>';

  const relaciones =
    `${CABECERA}<Relationships xmlns="${XMLNS_PKG_REL}">` +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
    '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>' +
    '<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/>' +
    '</Relationships>';

  const creado = `${fecha.toISOString().slice(0, 19)}Z`;
  const core =
    `${CABECERA}<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">` +
    '<dc:creator>Pasitos</dc:creator>' +
    `<dcterms:created xsi:type="dcterms:W3CDTF">${creado}</dcterms:created>` +
    `<dcterms:modified xsi:type="dcterms:W3CDTF">${creado}</dcterms:modified>` +
    '</cp:coreProperties>';
  const app =
    `${CABECERA}<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties">` +
    '<Application>Pasitos</Application></Properties>';

  const hojasLibro = nombres
    .map(
      (nombre, i) =>
        `<sheet name="${escapeXml(nombre)}" sheetId="${String(i + 1)}" r:id="rId${String(i + 1)}"/>`,
    )
    .join('');
  // Excel guarda el rango de los filtros como un nombre oculto; sin él, algunas versiones avisan.
  const filtros = hojas
    .map((hoja, i) => {
      if (!(hoja.tabla ?? true) || hoja.columnas.length === 0) return '';
      const [desde, hasta] = getRango(hoja).split(':');
      const hojaRef = `'${(nombres[i] ?? '').replace(/'/g, "''")}'`;
      const absoluta = (ref = '') => ref.replace(/^([A-Z]+)(\d+)$/, '$$$1$$$2');
      return `<definedName name="_xlnm._FilterDatabase" localSheetId="${String(i)}" hidden="1">${escapeXml(`${hojaRef}!${absoluta(desde)}:${absoluta(hasta)}`)}</definedName>`;
    })
    .join('');
  const libro =
    `${CABECERA}<workbook xmlns="${XMLNS_MAIN}" xmlns:r="${XMLNS_REL}">` +
    '<bookViews><workbookView activeTab="0"/></bookViews>' +
    `<sheets>${hojasLibro}</sheets>` +
    (filtros ? `<definedNames>${filtros}</definedNames>` : '') +
    '</workbook>';
  const relacionesLibro =
    `${CABECERA}<Relationships xmlns="${XMLNS_PKG_REL}">` +
    nombres
      .map(
        (_, i) =>
          `<Relationship Id="rId${String(i + 1)}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${String(i + 1)}.xml"/>`,
      )
      .join('') +
    `<Relationship Id="rId${String(n + 1)}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>` +
    '</Relationships>';

  const texto = (nombre: string, contenido: string): EntradaZip => ({
    nombre,
    datos: Buffer.from(contenido, 'utf8'),
  });
  return buildZip(
    [
      texto('[Content_Types].xml', tipos),
      texto('_rels/.rels', relaciones),
      texto('docProps/core.xml', core),
      texto('docProps/app.xml', app),
      texto('xl/workbook.xml', libro),
      texto('xl/_rels/workbook.xml.rels', relacionesLibro),
      texto('xl/styles.xml', ESTILOS),
      ...hojas.map((hoja, i) =>
        texto(`xl/worksheets/sheet${String(i + 1)}.xml`, buildHoja(hoja, i, opciones.zonaHoraria)),
      ),
    ],
    fecha,
  );
}
