import { conCambios, datosPequenoV1, datosPilotoV1, datosPilotoV2 } from './datos-prueba';
import {
  buildCsvComparativo,
  formatDiferenciaNumero,
  formatDiferenciaPuntos,
  getComparativo,
} from './comparar';

describe('comparativo entre eventos (HU-M111)', () => {
  it('compara Día 1 y Día 2, ordena por fecha, une sponsors por nombre normalizado y maneja v1/pequeño', () => {
    const dia1 = conCambios(datosPilotoV2, {
      evento: { nombre: 'Feria Día 1', inicioAt: '2026-11-21T14:00:00.000Z' },
      asistencia: { presentes: 20 },
      participacion: {
        participaciones: 40,
        conReto: 10,
        porSponsor: [
          { id: 'd1-s1', nombre: '  marca   uno ', participaciones: 10, personas: 10, retos: 1 },
          { id: 'd1-s2', nombre: 'Solo Día 1', participaciones: 5, personas: 5, retos: 1 },
        ],
      },
    });

    const comp = getComparativo([
      { id: 'e2', datos: datosPilotoV2 },
      { id: 'e1', datos: dia1 },
    ]);

    expect(comp.eventos.map((e) => e.id)).toEqual(['e1', 'e2']);
    expect(comp.eventos[0]).toMatchObject({
      presentes: 20,
      conRetoPorcentaje: 50,
      participacionesPorPersona: 2,
      tasaCanje: '84 %',
    });
    expect(comp.eventos[1]).toMatchObject({
      presentes: 32,
      conRetoPorcentaje: 78,
      participacionesPorPersona: 2.2,
    });

    // Solo Marca Uno está en ambos; conserva el nombre del evento más reciente ('Marca Uno').
    expect(comp.sponsors).toHaveLength(1);
    expect(comp.sponsors[0]?.nombre).toBe('Marca Uno');
    expect(comp.sponsors[0]?.porEvento[0]).toMatchObject({ participaciones: 10, alcance: '50 %' });
    expect(comp.sponsors[0]?.porEvento[1]).toMatchObject({ participaciones: 15, alcance: '47 %' });

    // Evento pequeño: horaPico es null; v1: alcance muestra participaciones.
    const conPequeno = getComparativo([
      { id: 'p', datos: datosPequenoV1 },
      { id: 'v1', datos: datosPilotoV1 },
    ]);
    expect(conPequeno.eventos[0]?.horaPico).toBeNull();
    expect(conPequeno.sponsors[0]?.porEvento[1]?.personas).toBeNull();

    const csv = buildCsvComparativo(comp);
    expect(csv.startsWith('\uFEFFseccion,indicador,detalle,valor\r\n')).toBe(true);
    expect(csv).toContain('resumen,presentes,Feria Día 1,20');
    expect(csv).toContain('sponsors,Marca Uno,Feria Deportiva Día 2,15 (47 %)');
  });

  it('formatDiferenciaNumero y formatDiferenciaPuntos', () => {
    expect(formatDiferenciaNumero(20, 32)).toEqual({ signo: 'sube', texto: '+12 (+60 %)' });
    expect(formatDiferenciaNumero(20, 15)).toEqual({ signo: 'baja', texto: '-5 (-25 %)' });
    expect(formatDiferenciaNumero(10, 10)).toEqual({ signo: 'igual', texto: '0' });
    expect(formatDiferenciaPuntos(47, 58)).toEqual({ signo: 'sube', texto: '+11 puntos' });
    expect(formatDiferenciaPuntos(50, 49)).toEqual({ signo: 'baja', texto: '-1 punto' });
    expect(formatDiferenciaPuntos(null, 50)).toBeNull();
  });
});
