import {
  applyAjustes,
  applyExtras,
  completeCondiciones,
  CONDICIONES_POR_DEFECTO,
  getAjustes,
  getCambiosCondiciones,
  getTextoCondicion,
  type Condiciones,
} from './condiciones';
import {
  esquemaAsignarSuscripcion,
  esquemaCondiciones,
  esquemaEditarSuscripcion,
  esquemaOpcionesPlan,
  esquemaPrecio,
} from './esquemas';
import {
  addMeses,
  getDiaBolivia,
  getEstadoSuscripcion,
  getEventosDisponibles,
  getFinHasta,
  getFinOpcion,
  getInicioDelDia,
  getPeriodo,
  getUltimoDia,
  isOpcionDisponible,
  type OpcionPlan,
} from './suscripciones';

const programa: Condiciones = {
  ...CONDICIONES_POR_DEFECTO,
  eventos: { cantidad: 1, ventana: 'mes' },
  borradores: 3,
  asistentesPorEvento: 500,
  pantallasPorEvento: 20,
  duracionMaximaHoras: 120,
};
const base = { codigo: 'x', nombre: 'X', prueba: false, precioBob: null, precioUsd: null };
const meses = (cantidad: number): OpcionPlan => ({ ...base, unidad: 'meses', cantidad });

describe('condiciones de un plan', () => {
  it('el ajuste reemplaza al plan, hacia arriba o hacia abajo, y el extra solo suma', () => {
    const ajustadas = applyAjustes(programa, { asistentesPorEvento: 800, pantallasPorEvento: 5 });
    expect(ajustadas).toMatchObject({ asistentesPorEvento: 800, pantallasPorEvento: 5 });
    const conExtra = applyExtras(ajustadas, [
      { tipo: 'limite', condicion: 'asistentesPorEvento', cantidad: 200 },
      { tipo: 'limite', condicion: 'mesasPorEvento', cantidad: 3 },
      { tipo: 'modulo', condicion: 'reportes_sponsor', cantidad: null },
      { tipo: 'eventos', condicion: null, cantidad: 1 },
      { tipo: 'limite', condicion: 'inventada', cantidad: 9 },
    ]);
    expect(conExtra.asistentesPorEvento).toBe(1_000);
    // Sobre sin límite no hace nada.
    expect(conExtra.mesasPorEvento).toBeNull();
    expect(conExtra.modulos).toEqual(['reportes_sponsor']);
    expect(conExtra.eventos.cantidad).toBe(1);
  });

  it('la duración no pasa de 7 días, ni con extras', () => {
    const extra = { tipo: 'limite', condicion: 'duracionMaximaHoras', cantidad: 100 } as const;
    expect(applyExtras(programa, [extra]).duracionMaximaHoras).toBe(168);
    expect(esquemaCondiciones.safeParse({ ...programa, duracionMaximaHoras: 169 }).success).toBe(
      false,
    );
  });

  it('una versión guardada sin una condición toma sin límite o no incluido', () => {
    expect(completeCondiciones({ borradores: 2 })).toMatchObject({
      borradores: 2,
      asistentesPorEvento: null,
      modulos: [],
      cortesias: 0,
      duracionMaximaHoras: 168,
    });
  });

  it('en los ajustes queda solo lo que difiere del plan', () => {
    expect(getAjustes(programa, { asistentesPorEvento: 800, borradores: 3 })).toEqual({
      asistentesPorEvento: 800,
    });
    // Sin límite es un ajuste; no es lo mismo que no ajustar, ni que 0.
    expect(getAjustes(programa, { borradores: null })).toEqual({ borradores: null });
    expect(getCambiosCondiciones(programa, { ...programa, borradores: 0 })).toEqual(['borradores']);
    expect(getTextoCondicion('borradores', { ...programa, borradores: 0 })).toBe('0');
    expect(getTextoCondicion('borradores', { ...programa, borradores: null })).toBe('Sin límite');
  });
});

describe('fechas de una suscripción', () => {
  it('sumar meses desde un 31 cae en el último día de los meses cortos', () => {
    expect(addMeses('2027-01-31', 1)).toBe('2027-02-28');
    expect(addMeses('2028-01-31', 1)).toBe('2028-02-29');
    expect(addMeses('2027-01-31', 2)).toBe('2027-03-31');
    expect(addMeses('2026-11-15', 3)).toBe('2027-02-15');
  });

  it('termina a las 00:00 de Bolivia, e incluye el día que se escribe', () => {
    expect(getFinHasta('2027-03-20').toISOString()).toBe('2027-03-21T04:00:00.000Z');
    expect(getUltimoDia(getFinHasta('2027-03-20'))).toBe('2027-03-20');
    // 31/01 a las 23:00 de Bolivia ya es febrero en UTC.
    const inicio = new Date('2027-02-01T03:00:00Z');
    expect(getDiaBolivia(inicio)).toBe('2027-01-31');
    expect(getFinOpcion(meses(6), inicio).toISOString()).toBe('2027-07-31T04:00:00.000Z');
  });

  it('una opción en días, y una hasta una fecha que deja de ofrecerse al pasar', () => {
    const inicio = getInicioDelDia('2027-06-20');
    const dias: OpcionPlan = { ...base, unidad: 'dias', cantidad: 14 };
    expect(getFinOpcion(dias, inicio)).toEqual(getInicioDelDia('2027-07-04'));
    const fecha: OpcionPlan = { ...base, unidad: 'fecha', hasta: '2027-06-30' };
    expect(isOpcionDisponible(fecha, new Date('2027-07-01T03:59:59Z'))).toBe(true);
    expect(isOpcionDisponible(fecha, new Date('2027-07-01T04:00:00Z'))).toBe(false);
  });

  it('cada estado cambia en su instante exacto', () => {
    const s = {
      estado: 'vigente' as const,
      inicioAt: getInicioDelDia('2027-01-01'),
      finAt: getInicioDelDia('2027-02-01'),
    };
    const a = (iso: string) => getEstadoSuscripcion(s, new Date(iso));
    expect(a('2027-01-01T03:59:59.999Z')).toBe('programada');
    expect(a('2027-01-01T04:00:00Z')).toBe('activa');
    // Incluye hasta el 31/01: el aviso de 7 días sale el 24/01 a las 9:00 de Bolivia.
    expect(a('2027-01-24T12:59:59.999Z')).toBe('activa');
    expect(a('2027-01-24T13:00:00Z')).toBe('por_vencer');
    expect(a('2027-02-01T03:59:59.999Z')).toBe('por_vencer');
    expect(a('2027-02-01T04:00:00Z')).toBe('vencida');
    const suspendida = { ...s, estado: 'suspendida' as const };
    expect(getEstadoSuscripcion(suspendida, new Date('2027-01-10T00:00:00Z'))).toBe('suspendida');
    expect(getEstadoSuscripcion(suspendida, s.finAt)).toBe('vencida');
    expect(getEstadoSuscripcion({ ...s, estado: 'cancelada' }, s.finAt)).toBe('cancelada');
  });
});

describe('períodos', () => {
  const anual = {
    inicioAt: new Date('2027-01-31T18:37:00Z'),
    finAt: getInicioDelDia('2028-01-31'),
  };
  const dia = (texto: string) => {
    const p = getPeriodo(anual, 'mes', getInicioDelDia(texto));
    return p && [getDiaBolivia(p.desde), getDiaBolivia(p.hasta)];
  };

  it('desde un 31, cada mes se cuenta desde la fecha original', () => {
    expect(dia('2027-02-27')).toEqual(['2027-01-31', '2027-02-28']);
    expect(dia('2027-02-28')).toEqual(['2027-02-28', '2027-03-31']);
    expect(dia('2027-03-30')).toEqual(['2027-02-28', '2027-03-31']);
    expect(dia('2027-03-31')).toEqual(['2027-03-31', '2027-04-30']);
    expect(dia('2028-01-01')).toEqual(['2027-12-31', '2028-01-31']);
  });

  it('fuera de la suscripción no hay período', () => {
    expect(getPeriodo(anual, 'mes', new Date('2027-01-31T18:36:59Z'))).toBeNull();
    expect(getPeriodo(anual, 'mes', anual.inicioAt)?.desde).toEqual(anual.inicioAt);
    expect(getPeriodo(anual, 'mes', anual.finAt)).toBeNull();
  });

  it('un paquete tiene un solo período, y el último mes no pasa del fin', () => {
    const p = { desde: anual.inicioAt, hasta: anual.finAt };
    expect(getPeriodo(anual, 'vigencia', getInicioDelDia('2027-08-01'))).toEqual(p);
    const corta = { inicioAt: anual.inicioAt, finAt: getInicioDelDia('2027-02-10') };
    expect(getPeriodo(corta, 'mes', getInicioDelDia('2027-02-05'))?.hasta).toEqual(corta.finAt);
  });

  it('los extras se suman aunque el período esté pasado de su cupo', () => {
    expect(getEventosDisponibles(1, 0, 2)).toBe(3);
    expect(getEventosDisponibles(1, 2, 1)).toBe(1);
    expect(getEventosDisponibles(null, 9, 0)).toBeNull();
  });
});

describe('esquemas', () => {
  it('el precio queda con dos decimales y sin pasar por un número', () => {
    expect(['7', '7,5', '0007.25', '0'].map((p) => esquemaPrecio.parse(p))).toEqual([
      '7.00',
      '7.50',
      '7.25',
      '0.00',
    ]);
    expect(esquemaPrecio.safeParse('-7').success).toBe(false);
    expect(esquemaPrecio.safeParse('7.255').success).toBe(false);
  });

  it('no acepta dos duraciones iguales ni más de 36 meses o 365 días', () => {
    expect(esquemaOpcionesPlan.safeParse([meses(1), meses(2)]).success).toBe(false);
    expect(esquemaOpcionesPlan.safeParse([meses(37)]).success).toBe(false);
    const dias = { ...base, unidad: 'dias', cantidad: 366 };
    expect(esquemaOpcionesPlan.safeParse([dias]).success).toBe(false);
  });

  it('una suscripción lleva una duración o una fecha, y el precio va con su moneda', () => {
    const planVersionId = '0190a0b0-0000-7000-8000-000000000001';
    const si = (d: object) => esquemaAsignarSuscripcion.safeParse({ planVersionId, ...d }).success;
    expect(si({ opcion: 'mensual' })).toBe(true);
    expect(si({ hasta: '2027-03-20' })).toBe(true);
    expect(si({})).toBe(false);
    expect(si({ opcion: 'mensual', hasta: '2027-03-20' })).toBe(false);
    expect(si({ opcion: 'mensual', precioAcordado: '10' })).toBe(false);
    expect(si({ opcion: 'mensual', precioAcordado: '10', moneda: 'BOB' })).toBe(true);
    expect(si({ opcion: 'mensual', ajustes: { inventada: 1 } })).toBe(false);
    const editar = (d: object) => esquemaEditarSuscripcion.safeParse(d).success;
    expect(editar({ motivo: 'Lo acordamos' })).toBe(false);
    expect(editar({ motivo: 'Lo acordamos', hasta: '2027-03-20' })).toBe(true);
    expect(editar({ motivo: 'Lo acordamos', precioAcordado: null, moneda: null })).toBe(true);
  });
});
