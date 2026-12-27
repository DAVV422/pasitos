import { describe, expect, it } from 'vitest';
import { isEnPreparacion } from './preparacion';

const reto = { entregados: 0, topeTotal: 10, topeEnStellar: null };

describe('isEnPreparacion (T-M402 §6)', () => {
  it('el que nunca entró en el contrato espera', () => {
    expect(isEnPreparacion(reto, true)).toBe(true);
    expect(isEnPreparacion({ ...reto, topeEnStellar: 10 }, true)).toBe(false);
  });

  it('el que sube su tope da puntos hasta el tope anterior', () => {
    expect(isEnPreparacion({ entregados: 4, topeTotal: 10, topeEnStellar: 5 }, true)).toBe(false);
    expect(isEnPreparacion({ entregados: 5, topeTotal: 10, topeEnStellar: 5 }, true)).toBe(true);
  });

  it('agotado no es "en preparación", y sin contrato no se espera', () => {
    expect(isEnPreparacion({ entregados: 10, topeTotal: 10, topeEnStellar: 10 }, true)).toBe(false);
    expect(isEnPreparacion(reto, false)).toBe(false);
  });
});
