import { describe, expect, it } from 'vitest';
import { isA3, isA4, isA5, isA6, isA7 } from './reglas';

const t = (s: number) => new Date(Date.UTC(2026, 10, 21, 14, 0, s));

describe('reglas de las alertas (HU-318), justo debajo y justo encima', () => {
  it('A3: más de 15 personas', () => {
    expect(isA3(15)).toBe(false);
    expect(isA3(16)).toBe(true);
  });

  it('A4: más de 3 del registrador o más de 2 del asistente', () => {
    expect(isA4({ delRegistrador: 3, delAsistente: 2 })).toBe(false);
    expect(isA4({ delRegistrador: 4, delAsistente: 0 })).toBe(true);
    expect(isA4({ delRegistrador: 0, delAsistente: 3 })).toBe(true);
  });

  describe('A5 (HU-M201): 3 escaneos en 10 s en al menos 2 lugares', () => {
    const e = (lugarId: string | null, s: number) => ({ lugarId, at: t(s) });

    it('Stand 4 → Stand 5 → Stand 4 en 8 s: alerta', () => {
      expect(isA5([e('stand-4', 0), e('stand-5', 4), e('stand-4', 8)])).toBe(true);
    });

    it('tres retos del mismo stand en 5 s: sin alerta', () => {
      expect(isA5([e('stand-4', 0), e('stand-4', 2), e('stand-4', 5)])).toBe(false);
    });

    it('stands pegados a 1 s, solo dos escaneos: sin alerta', () => {
      expect(isA5([e('stand-4', 0), e('stand-5', 1)])).toBe(false);
    });

    it('tres en 11 s: sin alerta; tres en 10 s justos: alerta', () => {
      expect(isA5([e('stand-4', 0), e('stand-5', 5), e('stand-4', 11)])).toBe(false);
      expect(isA5([e('stand-4', 0), e('stand-5', 5), e('stand-4', 10)])).toBe(true);
    });

    it('los escaneos sin lugar no cuentan', () => {
      expect(isA5([e('stand-4', 0), e(null, 1), e('stand-5', 2)])).toBe(false);
      expect(isA5([e(null, 0), e(null, 1), e(null, 2)])).toBe(false);
      expect(isA5([e('stand-4', 0), e(null, 1), e('stand-5', 2), e('stand-4', 3)])).toBe(true);
    });

    it('no importa el orden en que llegan', () => {
      expect(isA5([e('stand-4', 8), e('stand-4', 0), e('stand-5', 4)])).toBe(true);
    });

    it('sin escaneos: sin alerta', () => {
      expect(isA5([])).toBe(false);
    });
  });

  it('A6: más de 10 vencidos en 3 cambios seguidos', () => {
    expect(isA6([11, 11, 11])).toBe(true);
    expect(isA6([11, 10, 11])).toBe(false);
    expect(isA6([11, 11])).toBe(false);
  });

  it('A7: más de 3 intentos', () => {
    expect(isA7(3)).toBe(false);
    expect(isA7(4)).toBe(true);
  });
});
