import { formatConexionesReporte, getConexionesReporte, hidePocasConexiones } from './conexiones';

describe('conexiones en el reporte (HU-M419)', () => {
  it('esconde los totales de 1 a 4; el cero y desde 5 se ven', () => {
    const c = hidePocasConexiones({
      conexiones: 5,
      personas: 8,
      llegaronALaMeta: 4,
      entreGrupos: 0,
    });
    expect(c).toEqual({ conexiones: 5, personas: 8, llegaronALaMeta: null, entreGrupos: 0 });
    expect(formatConexionesReporte(c)).toBe(
      '5 conexiones · 8 personas · menos de 5 llegaron a la meta · 0 entre grupos distintos',
    );
  });

  it('solo los retos de conexión', () => {
    const conexiones = { conexiones: 0, personas: 0, llegaronALaMeta: 0, entreGrupos: 0 };
    expect(getConexionesReporte([{ nombre: 'QR' }, { nombre: 'Redes', conexiones }])).toEqual([
      { nombre: 'Redes', conexiones },
    ]);
    expect(formatConexionesReporte(conexiones)).toBe('Sin conexiones');
  });
});
