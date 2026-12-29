import { describe, expect, it } from 'vitest';
import { ALFABETO_CODIGO, formatCodigoCorto, normalizeCodigoCorto } from './codigo-corto';

describe('el código corto (HU-M403)', () => {
  it('acepta minúsculas, espacios y guiones', () => {
    expect(normalizeCodigoCorto(' 7k2 q9m ')).toBe('7K2Q9M');
    expect(normalizeCodigoCorto('7K2-Q9M')).toBe('7K2Q9M');
    expect(formatCodigoCorto('7K2Q9M')).toBe('7K2 Q9M');
  });

  it('lo que no puede ser un código, no', () => {
    for (const texto of ['', '7K2Q9', '7K2Q9MM', '7K2Q90', 'OIL101']) {
      expect(normalizeCodigoCorto(texto), texto).toBeNull();
    }
    expect(ALFABETO_CODIGO).not.toMatch(/[0O1IL]/);
  });
});
