import { describe, expect, it } from 'vitest';
import { DURACION_SIN_FIN_MS, getAhoraYSiguiente, getFinActividad } from './agenda';

const AGENDA = [
  { id: 'cierre', inicioAt: '2026-11-21T21:00:00Z', finAt: '2026-11-21T22:00:00Z' },
  { id: 'apertura', inicioAt: '2026-11-21T13:00:00Z', finAt: '2026-11-21T14:00:00Z' },
  { id: 'taller', inicioAt: '2026-11-21T15:00:00Z', finAt: '2026-11-21T16:00:00Z' },
];

describe('ahora y a continuación (HU-308)', () => {
  it('la que está pasando y la siguiente, aunque la agenda venga desordenada', () => {
    const r = getAhoraYSiguiente(AGENDA, new Date('2026-11-21T13:30:00Z'));
    expect([r.ahora?.id, r.siguiente?.id]).toEqual(['apertura', 'taller']);
  });

  it('entre actividades solo hay siguiente; al final, nada', () => {
    const entre = getAhoraYSiguiente(AGENDA, new Date('2026-11-21T14:30:00Z'));
    expect([entre.ahora, entre.siguiente?.id]).toEqual([null, 'taller']);
    const fin = getAhoraYSiguiente(AGENDA, new Date('2026-11-22T00:00:00Z'));
    expect([fin.ahora, fin.siguiente]).toEqual([null, null]);
  });
});

describe('actividad sin hora de fin', () => {
  const SIN_FIN = [
    { id: 'pausa', inicioAt: '2026-11-21T14:00:00Z', finAt: null },
    { id: 'taller', inicioAt: '2026-11-21T14:30:00Z', finAt: '2026-11-21T15:30:00Z' },
    { id: 'feria', inicioAt: '2026-11-21T18:00:00Z', finAt: null },
  ];

  it('dura hasta que empieza la siguiente', () => {
    expect(getFinActividad(SIN_FIN[0]!, SIN_FIN)).toBe(Date.parse('2026-11-21T14:30:00Z'));
    const r = getAhoraYSiguiente(SIN_FIN, new Date('2026-11-21T14:10:00Z'));
    expect([r.ahora?.id, r.siguiente?.id]).toEqual(['pausa', 'taller']);
  });

  it('si es la última, como mucho una hora', () => {
    expect(getFinActividad(SIN_FIN[2]!, SIN_FIN)).toBe(
      Date.parse('2026-11-21T18:00:00Z') + DURACION_SIN_FIN_MS,
    );
    const r = getAhoraYSiguiente(SIN_FIN, new Date('2026-11-21T19:30:00Z'));
    expect([r.ahora, r.siguiente]).toEqual([null, null]);
  });
});
