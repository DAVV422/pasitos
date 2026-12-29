import { describe, expect, it } from 'vitest';
import {
  describeAlcanceConexion,
  getParConexion,
  isEntreGrupos,
  isParValido,
  resolveConexion,
  type AvanceConexion,
  type GruposConexion,
  type ReglaConexion,
} from './conexiones';
import { esquemaConfigConexion } from './esquemas';

const persona = (cambios: Partial<AvanceConexion> = {}): AvanceConexion => ({
  hechas: 0,
  ganadas: 0,
  recibidas: 0,
  ...cambios,
});
const grupos = (...ids: string[]) => new Set(ids);

describe('el par', () => {
  it('es el mismo sin importar quién escanea', () => {
    expect(getParConexion('b', 'a')).toEqual(['a', 'b']);
    expect(getParConexion('a', 'b')).toEqual(['a', 'b']);
  });
});

describe('por_conexion', () => {
  const regla: ReglaConexion = { forma: 'por_conexion', meta: 5 };

  it('ganan las dos y usa dos cupos', () => {
    expect(resolveConexion(regla, 2, persona(), persona())).toEqual({
      vale: true,
      gana: { solicitante: true, solicitado: true },
    });
    expect(resolveConexion(regla, 1, persona(), persona())).toEqual({
      vale: false,
      motivo: 'TOPE_ALCANZADO',
    });
  });

  it('si una ya llegó a la meta, gana solo la otra y alcanza con un cupo', () => {
    const llena = persona({ hechas: 5, ganadas: 5 });
    expect(resolveConexion(regla, 1, persona(), llena)).toEqual({
      vale: true,
      gana: { solicitante: true, solicitado: false },
    });
    expect(resolveConexion(regla, 9, llena, llena)).toEqual({
      vale: false,
      motivo: 'META_ALCANZADA',
    });
  });

  it('una conexión anulada no se vuelve a ganar', () => {
    const anulada = persona({ hechas: 4, ganadas: 5 });
    expect(resolveConexion(regla, 9, anulada, persona())).toMatchObject({
      gana: { solicitante: false, solicitado: true },
    });
  });

  it('a quien escanean, hasta el doble de la meta', () => {
    expect(resolveConexion(regla, 9, persona(), persona({ recibidas: 9 })).vale).toBe(true);
    expect(resolveConexion(regla, 9, persona(), persona({ recibidas: 10 }))).toEqual({
      vale: false,
      motivo: 'META_ALCANZADA',
    });
    expect(resolveConexion(regla, 9, persona({ recibidas: 10 }), persona()).vale).toBe(true);
  });
});

describe('al_completar', () => {
  const regla: ReglaConexion = { forma: 'al_completar', meta: 3 };

  it('gana solo quien llega a la meta', () => {
    expect(resolveConexion(regla, 9, persona({ hechas: 2 }), persona({ hechas: 1 }))).toEqual({
      vale: true,
      gana: { solicitante: true, solicitado: false },
    });
  });

  it('agotado, la conexión vale sin puntos', () => {
    expect(resolveConexion(regla, 0, persona({ hechas: 2 }), persona({ hechas: 2 }))).toEqual({
      vale: true,
      gana: { solicitante: false, solicitado: false },
    });
  });

  it('con un cupo para dos, gana una', () => {
    expect(resolveConexion(regla, 1, persona({ hechas: 2 }), persona({ hechas: 2 }))).toEqual({
      vale: true,
      gana: { solicitante: true, solicitado: false },
    });
  });
});

describe('con quién vale (HU-M419)', () => {
  const regla = (cambios: Partial<GruposConexion>): GruposConexion => ({
    conQuien: 'cualquiera',
    grupoOrigenId: null,
    grupoDestinoId: null,
    ...cambios,
  });
  const casos = [grupos(), grupos('est'), grupos('emp'), grupos('est', 'emp'), grupos('vip')];

  it('da lo mismo sin importar quién escanea', () => {
    for (const r of [
      regla({}),
      regla({ conQuien: 'fuera_de_mi_grupo' }),
      regla({ conQuien: 'de_otro_grupo', grupoOrigenId: 'est', grupoDestinoId: 'emp' }),
    ]) {
      for (const a of casos) {
        for (const b of casos) expect(isParValido(r, a, b)).toBe(isParValido(r, b, a));
      }
    }
  });

  it('de otro grupo: una en el primero y la otra en el segundo', () => {
    const r = regla({ conQuien: 'de_otro_grupo', grupoOrigenId: 'est', grupoDestinoId: 'emp' });
    expect(isParValido(r, grupos('est'), grupos('emp', 'vip'))).toBe(true);
    expect(isParValido(r, grupos('est', 'emp'), grupos('est'))).toBe(true);
    expect(isParValido(r, grupos('est'), grupos('est'))).toBe(false);
    expect(isParValido(r, grupos(), grupos('emp'))).toBe(false);
  });

  it('fuera de mi grupo: no comparten ninguno; sin grupo, con cualquiera', () => {
    const r = regla({ conQuien: 'fuera_de_mi_grupo' });
    expect(isParValido(r, grupos('est', 'vip'), grupos('emp', 'vip'))).toBe(false);
    expect(isParValido(r, grupos('est'), grupos('emp'))).toBe(true);
    expect(isParValido(r, grupos(), grupos())).toBe(true);
  });

  it('entre grupos: las dos tienen grupo y no comparten', () => {
    expect(isEntreGrupos(regla({}), grupos('est'), grupos('emp'))).toBe(true);
    expect(isEntreGrupos(regla({}), grupos('est'), grupos())).toBe(false);
    expect(isEntreGrupos(regla({}), grupos('est'), grupos('est', 'emp'))).toBe(false);
  });
});

describe('la configuración', () => {
  it('por conexión la meta llega a 10; al completar, a 50', () => {
    expect(esquemaConfigConexion.safeParse({ forma: 'por_conexion', meta: 11 }).success).toBe(
      false,
    );
    expect(esquemaConfigConexion.safeParse({ forma: 'al_completar', meta: 50 }).success).toBe(true);
  });

  it('de otro grupo pide dos grupos distintos', () => {
    const g = '018f4a2e-0000-7000-8000-000000000001';
    expect(esquemaConfigConexion.safeParse({ conQuien: 'de_otro_grupo' }).success).toBe(false);
    expect(
      esquemaConfigConexion.safeParse({
        conQuien: 'de_otro_grupo',
        grupoOrigenId: g,
        grupoDestinoId: g,
      }).success,
    ).toBe(false);
  });

  it('dice cuánto gana cada una y para cuántas conexiones alcanza', () => {
    expect(describeAlcanceConexion({ forma: 'por_conexion', meta: 5 }, 10, 400)).toBe(
      'Cada persona gana hasta 50 puntos (5 × 10). Cada conexión usa dos entregas del tope, una por persona: alcanza para 200 conexiones.',
    );
    expect(describeAlcanceConexion({ forma: 'al_completar', meta: 5 }, 30, 1)).toBe(
      'Cada persona gana 30 puntos una sola vez, al llegar a 5 conexiones. Alcanza para 1 persona.',
    );
  });
});
