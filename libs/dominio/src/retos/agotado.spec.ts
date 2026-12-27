import { describe, expect, it } from 'vitest';
import { getTextoAvisoAgotado, getTextoTopeAlcanzado } from './agotado';

describe('Textos del reto agotado (HU-M209)', () => {
  it('el tope alcanzado, con los números', () => {
    expect(getTextoTopeAlcanzado(100, 100)).toBe('Llegó a su tope: 100 de 100.');
  });

  it('el aviso en vivo, con el lugar si lo tiene', () => {
    expect(getTextoAvisoAgotado('Trivia Marca Uno', 'Stand 4')).toBe(
      '«Trivia Marca Uno» se agotó (Stand 4).',
    );
    expect(getTextoAvisoAgotado('Trivia Marca Uno', null)).toBe('«Trivia Marca Uno» se agotó.');
  });
});
