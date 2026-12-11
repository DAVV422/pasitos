import { JSDOM } from 'jsdom';
import {
  buildXlsx,
  escapeXml,
  getLetraColumna,
  toFechaExcel,
  toNombresHoja,
  type HojaXlsx,
} from './xlsx';
import { readZip } from './zip';

/** Parsea como XML: con XML mal formado, `JSDOM` lanza. */
function parseXml(texto: string): Document {
  return new JSDOM(texto, { contentType: 'application/xml' }).window.document;
}

function getArchivos(libro: Buffer): Map<string, string> {
  return new Map(readZip(libro).map((e) => [e.nombre, e.datos.toString('utf8')]));
}

const HOJA: HojaXlsx = {
  nombre: 'Cumplieron',
  columnas: [
    { titulo: 'Código', ancho: 10 },
    { titulo: 'Nombre', ancho: 30 },
    { titulo: 'Carnet', ancho: 14 },
    { titulo: 'Veces', ancho: 8 },
    { titulo: 'Primera vez', ancho: 18 },
  ],
  filas: [
    ['A-0001', 'Ana Prueba', '0123456', 2, new Date('2026-12-01T14:30:00Z')],
    ['A-0002', '=SUMA(1;2) & <b>"Bo"</b>', null, 1, new Date('2026-12-01T15:00:00Z')],
  ],
};

describe('xlsx (HU-M210 §4)', () => {
  it('arma un libro con todas sus partes, y cada XML está bien formado', () => {
    const archivos = getArchivos(buildXlsx([HOJA], { zonaHoraria: 'America/La_Paz' }));
    expect([...archivos.keys()]).toEqual([
      '[Content_Types].xml',
      '_rels/.rels',
      'docProps/core.xml',
      'docProps/app.xml',
      'xl/workbook.xml',
      'xl/_rels/workbook.xml.rels',
      'xl/styles.xml',
      'xl/worksheets/sheet1.xml',
    ]);
    for (const contenido of archivos.values()) {
      expect(() => parseXml(contenido)).not.toThrow();
    }
  });

  it('el texto va como inlineStr (nunca fórmula) y escapado; números y fechas como números', () => {
    const archivos = getArchivos(buildXlsx([HOJA], { zonaHoraria: 'America/La_Paz' }));
    const hoja = parseXml(archivos.get('xl/worksheets/sheet1.xml') ?? '');
    const celda = (ref: string) => hoja.querySelector(`c[r="${ref}"]`);

    expect(celda('A1')?.getAttribute('s')).toBe('1');
    expect(celda('A1')?.textContent).toBe('Código');
    // Carnet con cero a la izquierda: texto.
    expect(celda('C2')?.getAttribute('t')).toBe('inlineStr');
    expect(celda('C2')?.textContent).toBe('0123456');
    // Lo que parece fórmula sigue siendo texto, tal cual.
    expect(celda('B3')?.getAttribute('t')).toBe('inlineStr');
    expect(celda('B3')?.textContent).toBe('=SUMA(1;2) & <b>"Bo"</b>');
    expect(hoja.querySelector('f')).toBeNull();
    // Una celda vacía no se escribe.
    expect(celda('C3')).toBeNull();
    // Número.
    expect(celda('D2')?.getAttribute('t')).toBeNull();
    expect(celda('D2')?.textContent).toBe('2');
    // Fecha: 01/12/2026 10:30 en La Paz (UTC-4).
    expect(celda('E2')?.getAttribute('s')).toBe('2');
    expect(Number(celda('E2')?.textContent)).toBeCloseTo(46357 + 10.5 / 24, 8);
  });

  it('encabezado fijo y filtros sobre todas las filas, con su nombre oculto en el libro', () => {
    const archivos = getArchivos(buildXlsx([HOJA], { zonaHoraria: 'America/La_Paz' }));
    const hoja = parseXml(archivos.get('xl/worksheets/sheet1.xml') ?? '');
    expect(hoja.querySelector('pane')?.getAttribute('state')).toBe('frozen');
    expect(hoja.querySelector('autoFilter')?.getAttribute('ref')).toBe('A1:E3');
    const libro = parseXml(archivos.get('xl/workbook.xml') ?? '');
    expect(libro.querySelector('definedName')?.textContent).toBe("'Cumplieron'!$A$1:$E$3");
  });

  it('una hoja sin tabla no lleva filtros ni panel fijo; una sin filas, solo el encabezado', () => {
    const archivos = getArchivos(
      buildXlsx(
        [
          { ...HOJA, filas: [] },
          {
            nombre: 'Acerca de',
            tabla: false,
            columnas: [
              { titulo: 'Dato', ancho: 20 },
              { titulo: 'Valor', ancho: 60 },
            ],
            filas: [['Evento', 'Feria de Prueba']],
          },
        ],
        { zonaHoraria: 'America/La_Paz' },
      ),
    );
    const vacia = parseXml(archivos.get('xl/worksheets/sheet1.xml') ?? '');
    expect(vacia.querySelectorAll('row')).toHaveLength(1);
    expect(vacia.querySelector('autoFilter')?.getAttribute('ref')).toBe('A1:E1');
    const acerca = parseXml(archivos.get('xl/worksheets/sheet2.xml') ?? '');
    expect(acerca.querySelector('autoFilter')).toBeNull();
    expect(acerca.querySelector('pane')).toBeNull();
    const libro = parseXml(archivos.get('xl/workbook.xml') ?? '');
    expect([...libro.querySelectorAll('sheet')].map((s) => s.getAttribute('name'))).toEqual([
      'Cumplieron',
      'Acerca de',
    ]);
    expect(libro.querySelectorAll('definedName')).toHaveLength(1);
  });

  it('quita los caracteres que XML no admite y conserva emojis y tildes', () => {
    expect(escapeXml('Ana\u0000\u0007 Ñandú 🎉￾')).toBe('Ana Ñandú 🎉');
    expect(escapeXml(`a&b<c>"d"'e`)).toBe('a&amp;b&lt;c&gt;&quot;d&quot;&apos;e');
    const archivos = getArchivos(
      buildXlsx([{ ...HOJA, filas: [['A-0003', 'Bo\u0001b 🎉', null, 1, null]] }], {
        zonaHoraria: 'America/La_Paz',
      }),
    );
    const hoja = parseXml(archivos.get('xl/worksheets/sheet1.xml') ?? '');
    expect(hoja.querySelector('c[r="B2"]')?.textContent).toBe('Bob 🎉');
  });

  it('nombres de hoja válidos para Excel, sin repetirse', () => {
    expect(
      toNombresHoja(['Premio: Termo [Alfa]/2026 con un nombre muy largo', 'Hoja', 'hoja', '']),
    ).toEqual(['Premio  Termo  Alfa  2026 con u', 'Hoja', 'hoja (2)', 'Hoja 4']);
  });

  it('letras de columna', () => {
    expect([0, 25, 26, 27, 701, 702].map(getLetraColumna)).toEqual([
      'A',
      'Z',
      'AA',
      'AB',
      'ZZ',
      'AAA',
    ]);
  });

  it('fecha de Excel en la hora local, también con cambio de horario', () => {
    // 1/1/1970 00:00 UTC = 25569.
    expect(toFechaExcel(new Date(0), 'UTC')).toBe(25_569);
    // Madrid: invierno UTC+1, verano UTC+2.
    expect(toFechaExcel(new Date('2026-01-15T11:00:00Z'), 'Europe/Madrid')).toBeCloseTo(
      46037 + 12 / 24,
      8,
    );
    expect(toFechaExcel(new Date('2026-07-15T10:00:00Z'), 'Europe/Madrid')).toBeCloseTo(
      46218 + 12 / 24,
      8,
    );
  });
});
