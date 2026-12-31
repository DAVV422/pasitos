import {
  getAvisoQueToca,
  getBotonFranja,
  getDiasRestantes,
  getMotivoSinIniciar,
  getSituacion,
  getTextoFranja,
  getTextosAlTerminar,
  getTextoSinCubrir,
  hasContinuacion,
  isEventoAfectado,
  type FranjaSuscripcion,
} from './avisos';
import {
  getEventosSinGastar,
  getExtrasVigentes,
  getFinAcceso,
  getFinAccesoModulo,
  getTextoExtra,
} from './extras';
import { esquemaAvisosVencimiento, esquemaDarExtra, esquemaRegistrarPago } from './esquemas';
import { getFinHasta, getInicioDelDia, getUltimoDia } from './suscripciones';
import { formatMonto, getSaldo, getTextoSaldo, type MovimientoPago } from './pagos';

/** Una hora de Bolivia. */
const bo = (texto: string) => new Date(`${texto}:00-04:00`);
const HASTA = getFinHasta('2027-03-20');

describe('qué aviso toca (HU-M511)', () => {
  const toca = (momento: string, dias = [7, 3, 1]) => getAvisoQueToca(HASTA, dias, bo(momento));

  it('hasta el 20/03 avisa el 13, el 17 y el 19 a las 9:00, y al vencer', () => {
    expect(toca('2027-03-13T08:59')).toBeNull();
    expect(toca('2027-03-13T09:00')).toBe(7);
    expect(toca('2027-03-17T08:59')).toBe(7);
    expect(toca('2027-03-17T09:00')).toBe(3);
    // Las 21:00 de Bolivia ya son el día siguiente en UTC.
    expect(toca('2027-03-18T21:00')).toBe(3);
    expect(toca('2027-03-19T09:00')).toBe(1);
    expect(toca('2027-03-20T23:59')).toBe(1);
    expect(toca('2027-03-21T00:00')).toBe(0);
    expect(toca('2027-03-18T09:00', [10, 2])).toBe(2);
  });

  it('los días que faltan se cuentan hasta el último incluido', () => {
    expect(getDiasRestantes(HASTA, bo('2027-03-17T23:59'))).toBe(3);
    expect(getDiasRestantes(HASTA, bo('2027-03-20T00:00'))).toBe(0);
  });
});

describe('la situación de una organización', () => {
  const s = (id: string, desde: string, hasta: string, estado = 'vigente', updatedAt = desde) => ({
    id,
    estado,
    inicioAt: getInicioDelDia(desde),
    finAt: getInicioDelDia(hasta),
    updatedAt: getInicioDelDia(updatedAt),
  });
  const marzo = s('marzo', '2027-03-01', '2027-04-01');
  const situacion = (todas: ReturnType<typeof s>[], dia: string) =>
    getSituacion(todas, getInicioDelDia(dia)).situacion;

  it('activa, vencida, suspendida, cancelada, programada o sin plan', () => {
    expect(situacion([], '2027-03-10')).toBe('sin_plan');
    expect(situacion([marzo], '2027-02-10')).toBe('programada');
    expect(situacion([marzo], '2027-03-31')).toBe('activa');
    expect(situacion([marzo], '2027-04-01')).toBe('vencida');
    expect(situacion([{ ...marzo, estado: 'suspendida' }], '2027-03-10')).toBe('suspendida');
    expect(situacion([{ ...marzo, estado: 'cancelada' }], '2027-03-10')).toBe('cancelada');
    // Cancelada conserva su fin: la que vino después es la que cuenta.
    const anual = s('anual', '2027-01-01', '2028-01-01', 'cancelada', '2027-03-01');
    expect(situacion([anual, marzo], '2027-04-10')).toBe('vencida');
    // Una renovación cancelada antes de empezar no tapa a la que venció.
    const renovacion = s('abril', '2027-04-01', '2027-05-01', 'cancelada', '2027-03-20');
    expect(situacion([marzo, renovacion], '2027-04-10')).toBe('vencida');
    // Con un hueco, la próxima no la vuelve activa.
    expect(situacion([marzo, s('mayo', '2027-05-01', '2027-06-01')], '2027-04-10')).toBe('vencida');
    expect(getMotivoSinIniciar('suspendida', true)).toBe('tu suscripción está suspendida');
    expect(getMotivoSinIniciar('sin_plan', false)).toBe('no tiene un plan');
  });

  it('sigue otra sin huecos: una renovación, y también una que empezó y después se canceló', () => {
    const abril = s('abril', '2027-04-01', '2027-05-01');
    expect(hasContinuacion(marzo, [marzo])).toBe(false);
    expect(hasContinuacion(marzo, [marzo, abril])).toBe(true);
    expect(hasContinuacion(marzo, [marzo, s('x', '2027-04-02', '2027-05-01')])).toBe(false);
    expect(hasContinuacion(marzo, [{ ...abril, estado: 'cancelada' }])).toBe(false);
    const despues = { ...abril, estado: 'cancelada', updatedAt: getInicioDelDia('2027-04-10') };
    expect(hasContinuacion(marzo, [despues])).toBe(true);
  });

  it('afectado: un borrador, o un publicado que empieza sin cobertura; uno en curso, nunca', () => {
    const evento = (estado: string, dia: string, tipo = 'real') => ({
      tipo,
      estado,
      inicioAt: getInicioDelDia(dia),
    });
    const ahora = getInicioDelDia('2027-03-29');
    const afectado = (e: ReturnType<typeof evento>) => isEventoAfectado(e, [marzo], ahora);
    expect(afectado(evento('borrador', '2027-03-30'))).toBe(true);
    expect(afectado(evento('publicado', '2027-03-30'))).toBe(false);
    expect(afectado(evento('publicado', '2027-04-02'))).toBe(true);
    expect(afectado(evento('en_curso', '2027-03-01'))).toBe(false);
    expect(afectado(evento('publicado', '2027-04-02', 'prueba'))).toBe(false);
    // Ya era su hora y no pudo iniciar: vale lo que hay ahora.
    const vencida = getInicioDelDia('2027-04-02');
    expect(isEventoAfectado(evento('publicado', '2027-03-30'), [marzo], vencida)).toBe(true);
  });

  it('los textos: el dueño renueva, el coorganizador habla con él y Piloto elige un plan', () => {
    const franja: FranjaSuscripcion = {
      tipo: 'por_vencer',
      dias: 3,
      piloto: false,
      frenado: false,
      clave: null,
    };
    expect(getTextoFranja(franja, true)).toBe('Tu suscripción vence en 3 días.');
    expect(getTextoFranja({ ...franja, dias: 1 }, true)).toBe('Tu suscripción vence mañana.');
    expect(getTextoFranja(franja, false)).toBe(
      'La suscripción de la organización vence en 3 días. Habla con el dueño.',
    );
    const frenado = { ...franja, tipo: 'vencida', dias: null, frenado: true } as const;
    expect(getTextoFranja(frenado, true)).toBe(
      'Este evento no puede iniciar: tu suscripción venció.',
    );
    expect(getBotonFranja(franja)).toBe('Renovar');
    for (const tipo of ['por_vencer', 'vencida', 'suspendida', 'cancelada'] as const) {
      const piloto = { ...franja, tipo, piloto: true };
      expect(`${getTextoFranja(piloto, true)} ${getBotonFranja(piloto)}`).not.toMatch(/renov/i);
      expect(getTextoFranja(piloto, true)).not.toMatch(/ada\.$/);
    }
    const publicado = { nombre: 'Congreso', tipo: 'real', estado: 'publicado', inicioAt: HASTA };
    expect(getTextoSinCubrir([publicado], true)).toBe(
      'Congreso empieza después: sin un plan, no podrá iniciar.',
    );
    const textos = getTextosAlTerminar(
      [publicado, { ...publicado, nombre: 'Meetup' }, { ...publicado, estado: 'en_curso' }],
      'hasta que renueves',
    );
    expect(textos.publicados).toBe('Congreso y Meetup no podrán iniciar hasta que renueves.');
    expect(textos.enCurso).toContain('Congreso sigue abierto con normalidad.');
    expect(textos).not.toHaveProperty('borradores');
  });
});

describe('hasta cuándo vale un módulo (HU-M510)', () => {
  const dado = bo('2027-03-01T10:00');
  const cierre = bo('2027-03-12T18:00');
  const acceso = (datos: { accesoDias?: number; accesoHasta?: string; createdAt?: Date }) => ({
    accesoDias: null,
    accesoHasta: null,
    createdAt: dado,
    ...datos,
  });
  const dia = (fin: Date | null) => fin && getUltimoDia(fin);

  it('por días se cuenta desde el cierre; con el evento ya cerrado, desde que se da', () => {
    const treinta = acceso({ accesoDias: 30 });
    expect(getFinAcceso(treinta, null)).toBeNull();
    expect(dia(getFinAcceso(treinta, cierre))).toBe('2027-04-11');
    const despues = acceso({ accesoDias: 30, createdAt: bo('2027-05-01T10:00') });
    expect(dia(getFinAcceso(despues, cierre))).toBe('2027-05-31');
    expect(dia(getFinAcceso(acceso({ accesoHasta: '2027-04-30' }), cierre))).toBe('2027-04-30');
    expect(getFinAcceso(acceso({}), cierre)).toBeNull();
  });

  it('con varios cuenta el que termina más tarde: otro nunca acorta', () => {
    const largo = acceso({ accesoDias: 60 });
    const corto = acceso({ accesoDias: 5 });
    expect(dia(getFinAccesoModulo([largo, corto], cierre))).toBe('2027-05-11');
    expect(getFinAccesoModulo([largo, acceso({})], cierre)).toBeNull();
    const extra = { ...corto, tipo: 'modulo', condicion: 'reportes_sponsor', cantidad: null };
    const vale = (ahora: string) =>
      getExtrasVigentes([extra as typeof extra & { tipo: 'modulo' }], cierre, bo(ahora)).length;
    expect(vale('2027-03-17T23:59')).toBe(1);
    expect(vale('2027-03-18T00:00')).toBe(0);
  });

  it('los eventos extra se gastan del más viejo al más nuevo', () => {
    const extras = [
      { id: 'a', cantidad: 1 },
      { id: 'b', cantidad: 3 },
    ];
    expect([...getEventosSinGastar(extras, 2)]).toEqual([
      ['a', 0],
      ['b', 2],
    ]);
    const limite = { tipo: 'limite', condicion: 'duracionMaximaHoras', cantidad: 12 } as const;
    expect(getTextoExtra(limite)).toBe('12 horas de duración');
    expect(getTextoExtra({ tipo: 'eventos', condicion: null, cantidad: 1 })).toBe('1 evento');
  });

  it('va a una suscripción o a un evento, y la duración del acceso solo con un módulo de evento', () => {
    const id = '0190a0b0-0000-7000-8000-000000000001';
    const si = (d: object) => esquemaDarExtra.safeParse({ motivo: 'Lo pidió', ...d }).success;
    const modulo = { tipo: 'modulo', condicion: 'reportes_sponsor' };
    expect(si({ tipo: 'eventos', cantidad: 1, suscripcionId: id })).toBe(true);
    expect(si({ tipo: 'eventos', cantidad: 1, eventoId: id })).toBe(false);
    expect(si({ tipo: 'eventos', cantidad: 1 })).toBe(false);
    expect(si({ tipo: 'eventos', cantidad: 0, suscripcionId: id })).toBe(false);
    expect(si({ ...modulo, eventoId: id, accesoDias: 30 })).toBe(true);
    expect(si({ ...modulo, eventoId: id, accesoDias: 30, accesoHasta: '2027-04-30' })).toBe(false);
    expect(si({ ...modulo, suscripcionId: id, accesoDias: 30 })).toBe(false);
    expect(si({ ...modulo, eventoId: id, precioAcordado: '10' })).toBe(false);
    const borradores = { tipo: 'limite', condicion: 'borradores', cantidad: 1 };
    expect(si({ ...borradores, eventoId: id })).toBe(false);
  });
});

describe('los pagos (HU-M509)', () => {
  let n = 0;
  const fila = (datos: Partial<MovimientoPago>): MovimientoPago => ({
    id: String(++n),
    tipo: 'pago',
    anulaA: null,
    monto: '0.10',
    moneda: 'BOB',
    ...datos,
  });
  const acordado = { precioAcordado: '15.00', moneda: 'BOB' };

  it('suma en centavos, resta devoluciones, ignora lo anulado y no mezcla monedas', () => {
    const mal = fila({ monto: '9.00' });
    const filas = [
      fila({ monto: '0.10' }),
      fila({ monto: '0.20' }),
      fila({ monto: '10.00' }),
      fila({ tipo: 'devolucion', monto: '5.30' }),
      mal,
      fila({ tipo: 'anulacion', anulaA: mal.id, monto: '9.00' }),
      fila({ monto: '7.00', moneda: 'USD' }),
    ];
    const saldo = getSaldo(acordado, filas);
    expect(saldo).toEqual({
      pagado: [
        { moneda: 'BOB', monto: '5.00' },
        { moneda: 'USD', monto: '7.00' },
      ],
      pendiente: '10.00',
      saldado: false,
    });
    expect(getTextoSaldo(acordado, saldo)).toBe('Pagado Bs 5,00 y USD 7,00 de Bs 15,00');
    expect(formatMonto('1234567.50', 'BOB')).toBe('Bs 1.234.567,50');
  });

  it('marcar como pagada cierra el saldo, y anularlo lo vuelve a abrir', () => {
    const saldado = fila({ tipo: 'saldado', monto: null });
    expect(getSaldo(acordado, [saldado])).toMatchObject({ pendiente: '0.00', saldado: true });
    const anulado = fila({ tipo: 'anulacion', anulaA: saldado.id, monto: null });
    expect(getSaldo(acordado, [saldado, anulado])).toMatchObject({ pendiente: '15.00' });
    const sinPrecio = { precioAcordado: null, moneda: null };
    expect(getSaldo(sinPrecio, [fila({})]).pendiente).toBeNull();
    expect(getTextoSaldo(sinPrecio, getSaldo(sinPrecio, []))).toBe('Sin pagos');
  });

  it('el pago pide un monto mayor que 0, y la devolución, el motivo', () => {
    const pago = {
      tipo: 'pago',
      monto: '10',
      moneda: 'BOB',
      metodo: 'efectivo',
      pagadoEl: '2027-03-01',
    };
    const si = (d: object) => esquemaRegistrarPago.safeParse({ ...pago, ...d }).success;
    expect(si({})).toBe(true);
    expect(si({ monto: '0' })).toBe(false);
    expect(si({ tipo: 'devolucion' })).toBe(false);
    expect(si({ tipo: 'devolucion', motivo: 'Canceló el evento' })).toBe(true);
  });

  it('los días de aviso: de 1 a 5, entre 1 y 60, sin repetir y ordenados', () => {
    const leer = (dias: number[]) =>
      esquemaAvisosVencimiento.safeParse({ dias, diasModulos: 7, maximoAprobacionesMes: null });
    expect(leer([2, 10]).data).toMatchObject({ dias: [10, 2] });
    for (const mal of [[], [0], [61], [3, 3], [1, 2, 3, 4, 5, 6]]) {
      expect(leer(mal).success).toBe(false);
    }
  });
});
