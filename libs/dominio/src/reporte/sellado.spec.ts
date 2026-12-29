import { conCambios, datosPilotoV1 } from './datos-prueba';
import { getNoSellado } from './sellado';

describe('lo que no está sellado (HU-M427 §3)', () => {
  it('dice solo lo que el reporte muestra', () => {
    const conTodo = getNoSellado(
      conCambios(datosPilotoV1, {
        asistencia: { invitados: 40 },
        participacion: { fotos: { enviadas: 3 } },
      }),
    );
    expect(conTodo).toEqual([
      'las personas distintas',
      'los invitados',
      'los premios por producto',
      'las fotos',
      'los nombres de los retos',
    ]);
    const minimo = getNoSellado(
      conCambios(datosPilotoV1, {
        asistencia: { invitados: 0 },
        participacion: { fotos: { enviadas: 0 } },
        premios: { porPremio: [] },
      }),
    );
    expect(minimo).toEqual(['las personas distintas', 'los nombres de los retos']);
  });
});
