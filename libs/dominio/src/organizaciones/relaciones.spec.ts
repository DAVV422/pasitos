import { describe, expect, it } from 'vitest';
import {
  getDetalleRelacion,
  getRelacion,
  getTituloOrganizaciones,
  groupByRelacion,
  NOMBRES_RELACION,
  RELACIONES,
  TITULOS_RELACION,
} from './relaciones';

const MARCA = { nombre: 'Marca Uno', relacion: 'sponsor' };
const UNIVERSIDAD = {
  nombre: 'Universidad Ejemplo',
  relacion: 'apoyo',
  etiqueta: 'Sede del evento',
};
const RED = { nombre: 'Red Ficticia', relacion: 'aliado' };

describe('la relación de cada organización (HU-M422)', () => {
  it('sin relación, o con una que no se conoce, es un sponsor', () => {
    expect(getRelacion({})).toBe('sponsor');
    expect(getRelacion({ relacion: null })).toBe('sponsor');
    expect(getRelacion({ relacion: 'otra' })).toBe('sponsor');
    expect(getRelacion(RED)).toBe('aliado');
  });

  it('el título general solo dice «Sponsors» si todas lo son', () => {
    expect(getTituloOrganizaciones([])).toBe('Sponsors');
    expect(getTituloOrganizaciones([MARCA, {}])).toBe('Sponsors');
    expect(getTituloOrganizaciones([MARCA, RED])).toBe('Organizaciones');
    expect(getTituloOrganizaciones([RED])).toBe('Organizaciones');
  });

  it('agrupa en el orden de la tabla, sin grupos vacíos y respetando el orden de cada uno', () => {
    const otra = { nombre: 'Marca Dos', relacion: null };
    const grupos = groupByRelacion([UNIVERSIDAD, otra, RED, MARCA]);
    expect(grupos.map((g) => [g.titulo, g.organizaciones.map((o) => o.nombre)])).toEqual([
      ['Sponsors', ['Marca Dos', 'Marca Uno']],
      ['Aliados', ['Red Ficticia']],
      ['Con el apoyo de', ['Universidad Ejemplo']],
    ]);
  });

  it('el detalle: la etiqueta, la relación, o nada en un sponsor', () => {
    expect(getDetalleRelacion(UNIVERSIDAD)).toBe('Sede del evento');
    expect(getDetalleRelacion(RED)).toBe('Aliado');
    expect(getDetalleRelacion(MARCA)).toBeNull();
    expect(getDetalleRelacion({ ...MARCA, etiqueta: 'Sponsor Oro' })).toBe('Sponsor Oro');
  });

  it('todas tienen nombre y título', () => {
    for (const r of RELACIONES) {
      expect(NOMBRES_RELACION[r]).toBeTruthy();
      expect(TITULOS_RELACION[r]).toBeTruthy();
    }
  });
});
