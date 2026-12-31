import { completeCondiciones, type Condiciones, type EstadoSuscripcion } from '@pasitos/dominio';
import type { MiPlan, SuscripcionMiPlan } from './plan-api.service';
import {
  getDuracionMaxima,
  getMotivoSinCrear,
  getTextoCupo,
  getTextoPeriodo,
  getTextoUsoPeriodo,
  reviewFechas,
} from './plan-vista';

const dia = (texto: string) => `${texto}T04:00:00.000Z`;
const ENERO = { desde: dia('2027-01-15'), hasta: dia('2027-02-15') };
const FEBRERO = { desde: dia('2027-02-15'), hasta: dia('2027-03-15') };

function suscripcion(
  disponibles: readonly (number | null)[],
  datos: { estado?: EstadoSuscripcion; condiciones?: Partial<Condiciones> } = {},
): SuscripcionMiPlan {
  return {
    estado: datos.estado ?? 'activa',
    plan: 'Comunidad',
    piloto: false,
    inicioAt: ENERO.desde,
    finAt: FEBRERO.hasta,
    eventosExtra: 0,
    condiciones: {
      ...completeCondiciones({}),
      eventos: { cantidad: 1, ventana: 'mes' },
      borradores: 1,
      duracionMaximaHoras: 24,
      ...datos.condiciones,
    },
    periodos: [ENERO, FEBRERO]
      .slice(0, disponibles.length)
      .map((p, i) => ({ ...p, usados: 0, disponibles: disponibles[i] ?? null })),
  };
}

function plan(actual: SuscripcionMiPlan | null, datos: Partial<MiPlan> = {}): MiPlan {
  return {
    organizacion: { id: 'org-1', nombre: 'Comunidad de Prueba' },
    sinLimites: false,
    actual,
    siguientes: [],
    franja: null,
    cuenta: { cargos: [], pagos: [] },
    borradores: 0,
    eventos: [],
    ...datos,
  };
}

describe('textos de Mi plan (HU-M508)', () => {
  it('el período, con su último día incluido, y lo usado', () => {
    expect(getTextoPeriodo(ENERO)).toBe('15/01 al 14/02');
    const uso = (usados: number, cantidad: number | null) =>
      getTextoUsoPeriodo({ ...ENERO, usados, disponibles: null }, cantidad);
    expect(uso(0, 1)).toBe('libre');
    expect(uso(1, 1)).toBe('1 de 1 usado');
    expect(uso(2, null)).toBe('2 usados');
  });

  it('por qué no se puede crear', () => {
    expect(getMotivoSinCrear(plan(null))).toContain('todavía no tiene un plan');
    expect(getMotivoSinCrear(plan(suscripcion([], { estado: 'vencida' })))).toContain(
      'Renuévala para crear',
    );
    // *Piloto* no se renueva: nunca lee *Renovar*.
    const terminado = { ...suscripcion([], { estado: 'vencida' }), piloto: true };
    expect(getMotivoSinCrear(plan(terminado))).toContain('Elige un plan para crear');
    expect(getMotivoSinCrear(plan(suscripcion([1]), { borradores: 1 }))).toContain(
      'hasta 1 borrador a la vez',
    );
    expect(getMotivoSinCrear(plan(suscripcion([1])))).toBeNull();
    expect(getMotivoSinCrear(plan(null, { sinLimites: true }))).toBeNull();
    // Si no se pudo cargar, no frena: decide el servidor.
    expect(getMotivoSinCrear(undefined)).toBeNull();
  });

  it.each([
    [[1, 1], 'Te queda 1 evento este mes.'],
    [[2, 1], 'Te quedan 2 eventos este mes.'],
    [[0, 1], 'Este mes ya está usado; tienes libre desde el 15/02.'],
    [[0, 0], 'Ya usaste los eventos de tu plan.'],
    [[null], null],
  ])('con %j disponibles: %s', (disponibles, texto) => {
    expect(getTextoCupo(plan(suscripcion(disponibles)))).toBe(texto);
  });

  it('un paquete no habla de meses', () => {
    const condiciones = { eventos: { cantidad: 3, ventana: 'vigencia' as const } };
    expect(getTextoCupo(plan(suscripcion([3], { condiciones })))).toBe(
      'Te quedan 3 eventos en tu plan.',
    );
  });

  it('al crear dice de qué período se descuenta y si dura de más', () => {
    const mio = plan(suscripcion([0, 1]));
    expect(reviewFechas(mio, '2027-02-20T08:00:00-04:00', '2027-02-20T18:00:00-04:00')).toEqual({
      descuento: 'Se descuenta de tu plan al publicarlo. Te queda 1 para el 15/02 al 14/03.',
      errorDuracion: null,
    });
    expect(reviewFechas(mio, '2027-01-20T08:00:00-04:00', '').descuento).toContain('ya está usado');
    expect(reviewFechas(mio, '2027-06-01T08:00:00-04:00', '').descuento).toContain('no cubre');
    expect(
      reviewFechas(mio, '2027-02-20T08:00:00-04:00', '2027-02-21T18:00:00-04:00').errorDuracion,
    ).toBe('Tu plan permite eventos de hasta 24 horas.');
    expect(reviewFechas(mio, '', '')).toEqual({ descuento: null, errorDuracion: null });
  });

  it('sin plan cargado, la duración es la del sistema', () => {
    expect(getDuracionMaxima(undefined)).toBe(168);
    expect(getDuracionMaxima(plan(suscripcion([1])))).toBe(24);
  });
});
