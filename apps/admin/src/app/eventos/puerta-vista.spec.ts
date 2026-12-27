import {
  describeMetodo,
  formatCelularFicha,
  formatFechaPuerta,
  formatHoraPuerta,
  getNombreEstado,
  toAvisoVinculado,
} from './puerta-vista';

const LA_PAZ = 'America/La_Paz';

describe('reglas de vista de Puerta (T-M309)', () => {
  it('el celular oculto sale tal cual y el completo, con espacios', () => {
    expect(formatCelularFicha('•••• 4567')).toBe('•••• 4567');
    const completo = formatCelularFicha('+59170000000');
    expect(completo.replace(/\s/g, '')).toBe('+59170000000');
    expect(completo).toContain(' ');
  });

  it('las horas salen en la hora del evento', () => {
    const iso = '2026-11-21T13:15:00.000Z';
    expect(formatHoraPuerta(iso, LA_PAZ)).toBe('09:15');
    expect(formatFechaPuerta(iso, LA_PAZ)).toMatch(/^21\/11 a las 09:15$/);
  });

  it('nombra el estado y el método; lo que no conoce sale tal cual', () => {
    expect(getNombreEstado('cancelado')).toBe('Quitado');
    expect(getNombreEstado('otro')).toBe('otro');
    expect(describeMetodo('qr_puerta')).toBe('con el QR de la puerta');
    expect(describeMetodo('otro')).toBe('otro');
  });

  it('un aviso de vinculado incompleto se ignora', () => {
    const aviso = { accesoId: 'a1', modelo: 'Moto G', hora: '09:15' };
    expect(toAvisoVinculado(aviso)).toEqual(aviso);
    expect(toAvisoVinculado({ accesoId: 'a1' })).toBeNull();
    expect(toAvisoVinculado(null)).toBeNull();
  });
});
