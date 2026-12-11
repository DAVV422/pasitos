import {
  buildHojaAcercaDe,
  buildHojaCanjearon,
  buildHojaCumplenRequisito,
  buildHojaCumplieron,
  buildNombreArchivoSorteo,
  getEstadoCarnet,
  type PersonaSorteo,
} from './listas';
import { esquemaListaSorteo } from './esquemas';

const at = (minutos: number) => new Date(Date.parse('2026-12-01T14:00:00Z') + minutos * 60_000);

function persona(codigo: string, extra: Partial<PersonaSorteo> = {}): PersonaSorteo {
  return {
    codigo,
    nombre: `Persona ${codigo}`,
    email: `${codigo.toLowerCase()}@example.com`,
    ci: '0123456',
    ciVerificado: true,
    celular: '+59171234567',
    ...extra,
  };
}

describe('Listas para sorteos (HU-M210)', () => {
  describe('estado del carnet', () => {
    it('dice por qué la celda está como está', () => {
      expect(getEstadoCarnet({ ci: '123', ciVerificado: true })).toBe('Verificado');
      expect(getEstadoCarnet({ ci: '123', ciVerificado: false })).toBe('Sin verificar');
      expect(getEstadoCarnet({ ci: null, ciVerificado: true })).toBe('Verificado, número borrado');
      expect(getEstadoCarnet({ ci: null, ciVerificado: false })).toBe('No lo registró');
    });
  });

  describe('Cumplieron', () => {
    const cumplimientos = [
      { persona: persona('A-0003'), fechas: [at(10)] },
      {
        persona: persona('A-0001', { ci: null, ciVerificado: false, email: null }),
        fechas: [at(30), at(5)],
      },
      { persona: persona('A-0002'), fechas: [at(10)] },
      { persona: persona('A-0004'), fechas: [] },
    ];

    it('una fila por persona: por primera vez y código, con veces, primera y última', () => {
      const hoja = buildHojaCumplieron(cumplimientos, 'persona');
      expect(hoja.columnas.map((c) => c.titulo)).toEqual([
        'Código',
        'Nombre',
        'Correo',
        'Carnet',
        'Estado del carnet',
        'Celular',
        'Veces',
        'Primera vez',
        'Última vez',
      ]);
      expect(hoja.filas).toEqual([
        [
          'A-0001',
          'Persona A-0001',
          null,
          null,
          'No lo registró',
          '+59171234567',
          2,
          at(5),
          at(30),
        ],
        [
          'A-0002',
          'Persona A-0002',
          'a-0002@example.com',
          '0123456',
          'Verificado',
          '+59171234567',
          1,
          at(10),
          at(10),
        ],
        [
          'A-0003',
          'Persona A-0003',
          'a-0003@example.com',
          '0123456',
          'Verificado',
          '+59171234567',
          1,
          at(10),
          at(10),
        ],
      ]);
    });

    it('una fila por cada vez: numeradas, una por cumplimiento', () => {
      const hoja = buildHojaCumplieron(cumplimientos, 'vez');
      expect(hoja.columnas[0]?.titulo).toBe('N.º');
      expect(hoja.columnas.at(-1)?.titulo).toBe('Cumplió el');
      expect(hoja.filas.map((f) => [f[0], f[1], f.at(-1)])).toEqual([
        [1, 'A-0001', at(5)],
        [2, 'A-0002', at(10)],
        [3, 'A-0003', at(10)],
        [4, 'A-0001', at(30)],
      ]);
    });
  });

  describe('Canjearon', () => {
    const personas = [
      {
        persona: persona('A-0002'),
        canjes: [
          { comprobante: 'C-2000', fecha: at(50), cantidad: 1 },
          { comprobante: 'C-1000', fecha: at(20), cantidad: 2 },
        ],
      },
      {
        persona: persona('A-0001'),
        canjes: [{ comprobante: 'C-3000', fecha: at(40), cantidad: 1 }],
      },
      { persona: persona('A-0005'), canjes: [] },
    ];

    it('una fila por persona: cantidad total, comprobantes y el último canje', () => {
      const hoja = buildHojaCanjearon(personas, 'persona');
      expect(hoja.columnas.slice(6).map((c) => c.titulo)).toEqual([
        'Cantidad',
        'Comprobantes',
        'Fecha del canje',
      ]);
      expect(hoja.filas.map((f) => [f[0], ...f.slice(6)])).toEqual([
        ['A-0002', 3, 'C-1000, C-2000', at(50)],
        ['A-0001', 1, 'C-3000', at(40)],
      ]);
    });

    it('una fila por cada unidad: un canje de 2 son 2 boletos con el mismo comprobante', () => {
      const hoja = buildHojaCanjearon(personas, 'vez');
      expect(hoja.filas.map((f) => [f[0], f[1], f[7]])).toEqual([
        [1, 'A-0002', 'C-1000'],
        [2, 'A-0002', 'C-1000'],
        [3, 'A-0001', 'C-3000'],
        [4, 'A-0002', 'C-2000'],
      ]);
    });
  });

  it('Cumplen el requisito: por código, con Sí o No', () => {
    const hoja = buildHojaCumplenRequisito(
      [persona('A-0002'), persona('A-0001')],
      new Set(['A-0002']),
    );
    expect(hoja.columnas.at(-1)?.titulo).toBe('Canjeó el premio');
    expect(hoja.filas.map((f) => [f[0], f.at(-1)])).toEqual([
      ['A-0001', 'No'],
      ['A-0002', 'Sí'],
    ]);
  });

  it('Acerca de: sin datos de asistentes, con la hora del evento', () => {
    const hoja = buildHojaAcercaDe({
      evento: 'Feria de Prueba',
      objeto: { tipo: 'premio', nombre: 'Boleto al sorteo' },
      requisito: 'Pide: Trivia Marca Uno',
      filas: 'vez',
      descargadaEl: new Date('2026-12-11T22:42:00Z'),
      zonaHoraria: 'America/La_Paz',
      descargadaPor: 'Ana Organizadora',
      hojas: [
        { nombre: 'Canjearon', filas: 40 },
        { nombre: 'Cumplen el requisito', filas: 87 },
      ],
    });
    expect(hoja.tabla).toBe(false);
    expect(Object.fromEntries(hoja.filas.map((f) => [f[0], f[1]]))).toMatchObject({
      Evento: 'Feria de Prueba',
      'Lista de': 'Premio · Boleto al sorteo',
      'Requisito del premio': 'Pide: Trivia Marca Uno',
      Filas: 'Una por cada unidad canjeada (cada una es un boleto)',
      'Descargada el': '11/12/2026 18:42 (America/La_Paz)',
      'Descargada por': 'Ana Organizadora',
      'Filas en «Canjearon»': '40',
      'Filas en «Cumplen el requisito»': '87',
    });
  });

  it('Acerca de de un reto: sin fila de requisito', () => {
    const hoja = buildHojaAcercaDe({
      evento: 'Feria',
      objeto: { tipo: 'reto', numero: 12, nombre: 'Trivia Marca Uno' },
      requisito: null,
      filas: 'persona',
      descargadaEl: new Date('2026-12-11T22:42:00Z'),
      zonaHoraria: 'America/La_Paz',
      descargadaPor: 'Ana',
      hojas: [{ nombre: 'Cumplieron', filas: 3 }],
    });
    const datos = hoja.filas.map((f) => f[0]);
    expect(datos).not.toContain('Requisito del premio');
    expect(hoja.filas.find((f) => f[0] === 'Lista de')?.[1]).toBe('Reto 12 · Trivia Marca Uno');
    expect(hoja.filas.find((f) => f[0] === 'Filas')?.[1]).toBe('Una por persona');
  });

  it('nombre del archivo', () => {
    expect(buildNombreArchivoSorteo('feria-2026', { tipo: 'reto', numero: 12, nombre: 'X' })).toBe(
      'sorteo-feria-2026-reto-12.xlsx',
    );
    expect(
      buildNombreArchivoSorteo('feria-2026', {
        tipo: 'premio',
        nombre: 'Boleto al sorteo ¡Ñandú!',
      }),
    ).toBe('sorteo-feria-2026-premio-boleto-al-sorteo-nandu.xlsx');
    expect(buildNombreArchivoSorteo('feria', { tipo: 'premio', nombre: '🎉' })).toBe(
      'sorteo-feria-premio-premio.xlsx',
    );
  });

  it('el esquema: por persona por defecto; otro valor no vale', () => {
    expect(esquemaListaSorteo.parse({})).toEqual({ filas: 'persona' });
    expect(esquemaListaSorteo.parse({ filas: 'vez' })).toEqual({ filas: 'vez' });
    expect(esquemaListaSorteo.safeParse({ filas: 'todas' }).success).toBe(false);
  });
});
