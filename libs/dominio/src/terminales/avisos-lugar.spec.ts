import { describe, expect, it } from 'vitest';
import { getAvisosLugar } from './avisos-lugar';

const RETOS = [
  { id: 'selfie', nombre: 'Selfie en el stand' },
  { id: 'trivia', nombre: 'Trivia Marca Uno' },
];

describe('avisos del lugar en Mis pantallas (HU-M208)', () => {
  it('sin avisos: cada reto en una pantalla', () => {
    expect(
      getAvisosLugar(RETOS, [
        { conectada: true, retoId: 'selfie' },
        { conectada: true, retoId: 'trivia' },
      ]),
    ).toEqual([]);
  });

  it('un reto en horario que no está en ninguna pantalla', () => {
    expect(getAvisosLugar(RETOS, [{ conectada: true, retoId: 'selfie' }])).toEqual([
      { tipo: 'sin_pantalla', retoId: 'trivia', nombre: 'Trivia Marca Uno' },
    ]);
  });

  it('dos pantallas con el mismo reto', () => {
    expect(
      getAvisosLugar(RETOS, [
        { conectada: true, retoId: 'selfie' },
        { conectada: true, retoId: 'selfie' },
        { conectada: true, retoId: 'trivia' },
      ]),
    ).toEqual([{ tipo: 'repetido', retoId: 'selfie', nombre: 'Selfie en el stand', pantallas: 2 }]);
  });

  it('las pantallas desconectadas no cuentan', () => {
    expect(
      getAvisosLugar(RETOS, [
        { conectada: true, retoId: 'selfie' },
        { conectada: false, retoId: 'selfie' },
        { conectada: false, retoId: 'trivia' },
      ]),
    ).toEqual([{ tipo: 'sin_pantalla', retoId: 'trivia', nombre: 'Trivia Marca Uno' }]);
  });

  it('un lugar sin pantallas avisa todos sus retos', () => {
    expect(getAvisosLugar(RETOS, []).map((a) => a.retoId)).toEqual(['selfie', 'trivia']);
  });
});
