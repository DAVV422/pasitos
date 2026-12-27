import { getFranjasVista } from '@pasitos/dominio';
import { conCambios, datosPilotoV1, datosPilotoV2 } from '@pasitos/dominio/testing';
import {
  formatAjuste,
  formatHashCorto,
  formatPorcentaje,
  getAtajosTramo,
  getBarrasForma,
  getBarrasHora,
  getBarrasReto,
  getOpcionesHora,
  isMismoTramo,
  toBarras,
} from './reporte-vista';

describe('reglas de vista del reporte (T-M309)', () => {
  it('las horas van de a 15 minutos entre el primer y el último movimiento', () => {
    const { limites } = datosPilotoV1;
    const opciones = getOpcionesHora(datosPilotoV1);
    expect(opciones[0]?.iso).toBe(new Date(limites.desde).toISOString());
    const paso = Date.parse(opciones[1]?.iso ?? '') - Date.parse(opciones[0]?.iso ?? '');
    expect(paso).toBe(15 * 60_000);
    expect(opciones.every((o) => Date.parse(o.iso) <= Date.parse(limites.hasta))).toBe(true);
  });

  it('los atajos empiezan por el evento completo y no se salen de sus límites', () => {
    const { limites } = datosPilotoV1;
    const [completo, ...tramos] = getAtajosTramo(datosPilotoV1);
    expect(completo).toEqual({ texto: 'Evento completo', tramo: null });
    for (const { tramo } of tramos) {
      expect(Date.parse(tramo?.desde ?? '')).toBeGreaterThanOrEqual(Date.parse(limites.desde));
      expect(Date.parse(tramo?.hasta ?? '')).toBeLessThanOrEqual(Date.parse(limites.hasta));
    }
  });

  it('una actividad fuera de los límites no da atajo', () => {
    const datos = conCambios(datosPilotoV1, {});
    const lejos = {
      ...datos,
      evento: {
        ...datos.evento,
        agenda: datos.evento.agenda.slice(0, 1).map((a) => ({
          ...a,
          titulo: 'Otra fecha',
          inicioAt: '2030-01-01T10:00:00.000Z',
          finAt: '2030-01-01T11:00:00.000Z',
        })),
      },
    };
    expect(getAtajosTramo(lejos).some((a) => a.texto.startsWith('Otra fecha'))).toBe(false);
  });

  it('compara tramos por sus horas', () => {
    const tramo = { desde: 'a', hasta: 'b' };
    expect(isMismoTramo(null, null)).toBe(true);
    expect(isMismoTramo(tramo, null)).toBe(false);
    expect(isMismoTramo(tramo, { ...tramo })).toBe(true);
    expect(isMismoTramo(tramo, { ...tramo, hasta: 'c' })).toBe(false);
  });

  it('una franja reservada no muestra su número ni su barra', () => {
    const vista = getFranjasVista(datosPilotoV2, 'America/La_Paz');
    const barras = getBarrasHora(vista);
    expect(barras).toHaveLength(vista.franjas.length);
    vista.franjas.forEach((franja, i) => {
      if (franja.activos !== null) return;
      expect(barras[i]).toMatchObject({ valorTexto: 'menos de 5', sinBarra: true });
    });
  });

  it('hay una barra por forma de entrar y por reto', () => {
    expect(getBarrasForma(datosPilotoV2)).toHaveLength(datosPilotoV2.asistencia.porForma.length);
    const retos = getBarrasReto(datosPilotoV2);
    expect(retos.map((b) => b.valor)).toEqual(
      datosPilotoV2.participacion.porReto.map((r) => r.participaciones),
    );
  });

  it('formatos: porcentaje sin dividir por cero, signo del ajuste y huella corta', () => {
    expect(formatPorcentaje(1, 3)).toBe('33 %');
    expect(formatPorcentaje(1, 0)).toBe('0 %');
    expect(formatAjuste(1500)).toBe('+1.500');
    expect(formatAjuste(-20)).toBe('-20');
    expect(formatHashCorto(null)).toBe('sin transacción');
    expect(formatHashCorto('0123456789abcdef')).toBe('01234567…abcdef');
    expect(toBarras([{ nombre: 'Ana', total: 3 }], 'total')).toEqual([{ nombre: 'Ana', valor: 3 }]);
  });
});
