import {
  describeHorarioCanje,
  describePidePremio,
  getAvisosRequisito,
  hasListaSorteo,
  toDatosPremio,
  toFormulario,
  toVistaPremio,
  VACIO,
  type ContextoCatalogo,
} from './catalogo-vista';
import type { PremioPanel } from './eventos-api.service';

const LA_PAZ = 'America/La_Paz';

const CONTEXTO = {
  grupos: [{ id: 'g1', nombre: 'VIP', color: 'violeta' }],
  sponsors: [{ id: 's3', nombre: 'Marca Tres' }],
  retos: [
    { id: 'r1', nombre: 'Selfie en el stand', sponsorId: 's3', tipo: 'foto', grupoId: null },
    { id: 'r2', nombre: 'Seguir redes', sponsorId: null, tipo: 'otorgado', grupoId: 'g1' },
  ],
} as unknown as ContextoCatalogo;

function buildPremio(datos: Partial<PremioPanel> = {}): PremioPanel {
  return {
    id: 'p1',
    nombre: 'Botella',
    descripcion: null,
    imagenArchivoId: null,
    puntos: 20,
    stockTotal: 10,
    stockReservado: 0,
    stockEntregado: 0,
    disponible: 10,
    maxPorPersona: null,
    estado: 'activo',
    grupoId: null,
    sponsorId: null,
    requiereCi: false,
    disponibleDesde: null,
    disponibleHasta: null,
    requisito: 'ninguno',
    retosRequeridos: [],
    ...datos,
  };
}

describe('reglas de vista del catálogo (T-M309)', () => {
  it('el formulario de un premio vuelve a dar los mismos datos', () => {
    const datos = toDatosPremio(
      toFormulario(
        buildPremio({
          sponsorId: 's3',
          requisito: 'retos',
          retosRequeridos: ['r1'],
          disponibleDesde: '2026-11-21T19:00:00.000Z',
        }),
      ),
    );
    expect(datos).toMatchObject({
      nombre: 'Botella',
      puntos: 20,
      stockTotal: 10,
      maxPorPersona: null,
      grupoId: null,
      sponsorId: 's3',
      requisito: 'retos',
      retosRequeridos: ['r1'],
      disponibleDesde: '2026-11-21T19:00:00.000Z',
      disponibleHasta: null,
    });
    expect(toFormulario(null)).toBe(VACIO);
  });

  it('los retos elegidos no se mandan si el premio dejó de pedirlos', () => {
    const f = { ...VACIO, requisito: 'ninguno' as const, retosRequeridos: ['r1'] };
    expect(toDatosPremio(f).retosRequeridos).toEqual([]);
  });

  it('avisa del reto de otro grupo y del de foto, y calla si es del mismo grupo', () => {
    const f = { ...VACIO, requisito: 'retos' as const, retosRequeridos: ['r1', 'r2'] };
    expect(getAvisosRequisito(f, CONTEXTO)).toEqual([
      'Solo las personas del grupo VIP pueden cumplir «Seguir redes»: el resto no va a poder canjear este premio.',
      'El reto se cumple cuando se aprueba la foto: puede tardar.',
    ]);
    expect(getAvisosRequisito({ ...f, grupoId: 'g1' }, CONTEXTO)).toHaveLength(1);
    expect(getAvisosRequisito({ ...f, requisito: 'ninguno' }, CONTEXTO)).toEqual([]);
  });

  it('dice qué pide cada premio, o nada', () => {
    expect(describePidePremio(buildPremio(), CONTEXTO)).toBeNull();
    expect(
      describePidePremio(buildPremio({ requisito: 'reto_del_sponsor', sponsorId: 's3' }), CONTEXTO),
    ).toContain('Marca Tres');
    expect(
      describePidePremio(buildPremio({ requisito: 'retos', retosRequeridos: ['r1'] }), CONTEXTO),
    ).toContain('Selfie en el stand');
  });

  it('el horario de canje sale en la hora del evento', () => {
    const desde = '2026-11-21T19:00:00.000Z';
    const hasta = '2026-11-21T22:00:00.000Z';
    expect(describeHorarioCanje(buildPremio(), LA_PAZ)).toBe('');
    expect(
      describeHorarioCanje(buildPremio({ disponibleDesde: desde, disponibleHasta: hasta }), LA_PAZ),
    ).toMatch(/^Se canjea de 15:00 a 18:00 · 21\/11$/);
    expect(describeHorarioCanje(buildPremio({ disponibleHasta: hasta }), LA_PAZ)).toMatch(
      /^Se canjea hasta el 21\/11.*18:00$/,
    );
  });

  it('hay lista para sorteo si alguien lo canjeó o si pide un reto', () => {
    expect(hasListaSorteo(buildPremio())).toBe(false);
    expect(hasListaSorteo(buildPremio({ stockEntregado: 1 }))).toBe(true);
    expect(hasListaSorteo(buildPremio({ requisito: 'reto_del_sponsor' }))).toBe(true);
  });

  it('la vista del asistente aguanta un formulario a medias', () => {
    expect(toVistaPremio({ ...VACIO, puntos: '' }, CONTEXTO, LA_PAZ)).toMatchObject({
      nombre: 'Sin nombre todavía',
      puntos: 0,
      sponsor: null,
      pideReto: null,
      grupo: null,
      maxPorPersona: null,
    });
    expect(toVistaPremio({ ...VACIO, grupoId: 'g1' }, CONTEXTO, LA_PAZ).grupo).toEqual({
      nombre: 'VIP',
      color: 'violeta',
    });
  });
});
