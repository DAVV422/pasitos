import { describe, expect, it } from 'vitest';
import { MODOS_QR } from '../retos/tipos';
import { pickRetoDePantalla, pickRetosDePantallas, type RetoDeSala } from './reto-pantalla';

const AHORA = new Date('2026-11-21T15:00:00Z');
const h = (hora: string) => new Date(`2026-11-21T${hora}:00Z`);
const SALA_A = 'sala-a';

function reto(id: string, cambios: Partial<RetoDeSala> = {}): RetoDeSala {
  return {
    id,
    lugarId: SALA_A,
    tipo: 'qr',
    estado: 'activo',
    modoQr: 'por_tiempo',
    disponibleDesde: null,
    disponibleHasta: null,
    entregados: 0,
    topeTotal: 100,
    ...cambios,
  };
}

const PANTALLA = { estado: 'activa', lugarId: SALA_A, retoFijadoId: null };
const EN_CURSO = { estado: 'en_curso' };

describe('el reto que todavía no entró en Stellar (T-M402)', () => {
  const conContrato = { ...EN_CURSO, conContrato: true };

  it('se queda en su pantalla, preparándose, y vuelve solo al QR', () => {
    const nuevo = pickRetoDePantalla(PANTALLA, [reto('nuevo')], conContrato, AHORA);
    expect([nuevo.estado, nuevo.reto?.id]).toEqual(['preparando', 'nuevo']);
    const listo = [reto('nuevo', { topeEnStellar: 100 })];
    expect(pickRetoDePantalla(PANTALLA, listo, conContrato, AHORA).estado).toBe('activa');
  });

  it('en pausa gana la pausa, y sin contrato muestra el QR', () => {
    const pausada = { ...PANTALLA, estado: 'pausada' };
    expect(pickRetoDePantalla(pausada, [reto('r')], conContrato, AHORA).estado).toBe('pausada');
    expect(pickRetoDePantalla(PANTALLA, [reto('r')], EN_CURSO, AHORA).estado).toBe('activa');
  });
});

describe('cuestionarios con candado (T-M405)', () => {
  const clave = (cambios: Partial<RetoDeSala> = {}) =>
    reto('clave', {
      tipo: 'cuestionario',
      varianteCuestionario: 'clave',
      candadoQr: true,
      aperturaClave: 'manual',
      claveAbiertaHasta: null,
      ...cambios,
    });

  it('sin candado no hay QR que mostrar', () => {
    const r = pickRetoDePantalla(PANTALLA, [clave({ candadoQr: false })], EN_CURSO, AHORA);
    expect(r.estado).toBe('espera');
  });

  it('si la abre el operador, el QR aparece recién ahí y se va al cerrarse', () => {
    const estado = (claveAbiertaHasta: Date | null) =>
      pickRetoDePantalla(PANTALLA, [clave({ claveAbiertaHasta })], EN_CURSO, AHORA).estado;
    expect([estado(null), estado(h('15:05')), estado(h('14:59'))]).toEqual([
      'por_abrir',
      'activa',
      'por_abrir',
    ]);
  });

  it('una encuesta agotada sigue mostrando su QR; una cerrada, no', () => {
    const encuesta = {
      varianteCuestionario: 'encuesta',
      aperturaClave: 'horario',
      entregados: 100,
    };
    const estado = (cambios: Partial<RetoDeSala>) =>
      pickRetoDePantalla(PANTALLA, [clave({ ...encuesta, ...cambios })], EN_CURSO, AHORA).estado;
    expect(estado({})).toBe('activa');
    expect(estado({ encuestaCerradaAt: AHORA })).toBe('espera');
    expect(estado({ varianteCuestionario: 'evaluado' })).toBe('agotado');
  });
});

describe('qué reto muestra la pantalla (HU-314 §2)', () => {
  it('el del lugar en horario; con varios, el de inicio más reciente', () => {
    const r = pickRetoDePantalla(
      PANTALLA,
      [
        reto('manana', { disponibleDesde: h('13:00'), disponibleHasta: h('16:00') }),
        reto('ahora', { disponibleDesde: h('14:30'), disponibleHasta: h('16:00') }),
        reto('otro-lugar', { lugarId: 'sala-b' }),
      ],
      EN_CURSO,
      AHORA,
    );
    expect([r.estado, r.reto?.id]).toEqual(['activa', 'ahora']);
  });

  it('el fijado por el operador gana, si sigue disponible', () => {
    const retos = [reto('del-lugar'), reto('fijado', { lugarId: 'sala-b' })];
    const fijado = { ...PANTALLA, retoFijadoId: 'fijado' };
    expect(pickRetoDePantalla(fijado, retos, EN_CURSO, AHORA).reto?.id).toBe('fijado');
    const apagado = [reto('del-lugar'), reto('fijado', { estado: 'desactivado' })];
    expect(pickRetoDePantalla(fijado, apagado, EN_CURSO, AHORA).reto?.id).toBe('del-lugar');
  });

  it('fuera de horario, en espera con el próximo', () => {
    const r = pickRetoDePantalla(
      PANTALLA,
      [
        reto('termino', { disponibleDesde: h('10:00'), disponibleHasta: h('11:00') }),
        reto('tarde', { disponibleDesde: h('17:00') }),
        reto('cierre', { disponibleDesde: h('19:00') }),
      ],
      EN_CURSO,
      AHORA,
    );
    expect([r.estado, r.reto, r.proximo?.id]).toEqual(['espera', null, 'tarde']);
  });

  it('pausada, agotado, evento no activo y los retos sin QR', () => {
    expect(
      pickRetoDePantalla({ ...PANTALLA, estado: 'pausada' }, [reto('a')], EN_CURSO, AHORA).estado,
    ).toBe('pausada');
    expect(
      pickRetoDePantalla(PANTALLA, [reto('a', { entregados: 100 })], EN_CURSO, AHORA).estado,
    ).toBe('agotado');
    expect(pickRetoDePantalla(PANTALLA, [reto('a')], { estado: 'pausado' }, AHORA).estado).toBe(
      'evento_no_activo',
    );
    // M4: los cuatro modos se muestran (HU-M401 y HU-M402); uno desconocido, no.
    for (const modoQr of MODOS_QR) {
      expect(
        pickRetoDePantalla(PANTALLA, [reto('a', { modoQr })], EN_CURSO, AHORA).estado,
        modoQr,
      ).toBe('activa');
    }
    expect(
      pickRetoDePantalla(PANTALLA, [reto('a', { modoQr: 'del_futuro' })], EN_CURSO, AHORA).estado,
    ).toBe('espera');
    expect(
      pickRetoDePantalla(PANTALLA, [reto('a', { tipo: 'otorgado' })], EN_CURSO, AHORA).estado,
    ).toBe('espera');
  });
});

describe('repartir los retos entre las pantallas de un lugar (HU-M205)', () => {
  const tres = [
    reto('a', { disponibleDesde: h('14:30'), numero: 1 }),
    reto('b', { disponibleDesde: h('14:00'), numero: 2 }),
    reto('c', { disponibleDesde: h('14:00'), numero: 3 }),
  ];
  const pantalla = (numero: number, retoFijadoId: string | null = null) => ({
    id: `p${numero}`,
    numero,
    estado: 'activa',
    lugarId: SALA_A,
    retoFijadoId,
  });
  const repartir = (pantallas: ReturnType<typeof pantalla>[], retos = tres) =>
    pantallas.map(
      (p) => pickRetosDePantallas(pantallas, retos, EN_CURSO, AHORA).get(p.id)?.reto?.id,
    );

  it('dos pantallas sin fijar muestran retos distintos (por agenda y después por número)', () => {
    expect(repartir([pantalla(3), pantalla(5)])).toEqual(['a', 'b']);
  });

  it('una pantalla fija el reto B: la otra no lo muestra', () => {
    expect(repartir([pantalla(3), pantalla(5, 'a')])).toEqual(['b', 'a']);
  });

  it('tres pantallas y dos retos: la tercera repite el primero', () => {
    expect(repartir([pantalla(1), pantalla(2), pantalla(3)], tres.slice(0, 2))).toEqual([
      'a',
      'b',
      'a',
    ]);
  });

  it('al conectar una segunda pantalla, la primera no cambia de reto', () => {
    const antes = repartir([pantalla(3)]);
    const despues = repartir([pantalla(3), pantalla(8)]);
    expect([antes[0], despues[0]]).toEqual(['a', 'a']);
  });

  it('un reto agotado no cambia el reparto (la pantalla se queda en él)', () => {
    const agotado = [
      reto('a', { disponibleDesde: h('14:30'), entregados: 100 }),
      reto('b', { disponibleDesde: h('14:00') }),
    ];
    const r = pickRetosDePantallas([pantalla(1), pantalla(2)], agotado, EN_CURSO, AHORA);
    expect([r.get('p1')?.estado, r.get('p1')?.reto?.id, r.get('p2')?.reto?.id]).toEqual([
      'agotado',
      'a',
      'b',
    ]);
  });

  it('las desconectadas, las de otro lugar y los fijados fuera de horario no cuentan', () => {
    const fuera = [...tres, reto('tarde', { disponibleDesde: h('18:00') })];
    // La 1 tiene fijado un reto que todavía no empieza: sigue la agenda, como la 4.
    const [primera, , otroLugar, cuarta] = repartir(
      [
        pantalla(1, 'tarde'),
        { ...pantalla(2), estado: 'desconectada' },
        { ...pantalla(3), lugarId: 'sala-b' },
        pantalla(4),
      ],
      fuera,
    );
    expect([primera, otroLugar, cuarta]).toEqual(['a', undefined, 'b']);
  });

  it('todos los retos fijados en otras pantallas: el primero de la agenda', () => {
    expect(repartir([pantalla(1, 'a'), pantalla(2, 'b'), pantalla(3, 'c'), pantalla(4)])).toEqual([
      'a',
      'b',
      'c',
      'a',
    ]);
  });

  it('una sola pantalla se comporta como antes', () => {
    expect(repartir([pantalla(9)])).toEqual(['a']);
  });
});
