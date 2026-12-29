import {
  describeProgresoRuta,
  describeRuta,
  getAvisosRuta,
  getFechaCompletada,
  getRutaPendiente,
  isOcultoDescubierto,
  isRutaPerdida,
  listAnterioresPendientes,
  resolveRuta,
  type RetoConCupo,
  type RutaConfigurada,
} from './ruta';

const reto = (id: string, datos: Partial<RetoConCupo> = {}): RetoConCupo => ({
  id,
  nombre: `Reto ${id}`,
  tipo: 'qr',
  estado: 'activo',
  sponsorId: null,
  lugarId: null,
  grupoId: null,
  oculto: false,
  entregados: 0,
  topeTotal: 10,
  ...datos,
});
const ruta = (datos: Partial<RutaConfigurada> = {}): RutaConfigurada => ({
  regla: 'seleccion',
  minimo: null,
  enOrden: false,
  filtro: {},
  items: [],
  ...datos,
});
const items = (...ids: string[]) =>
  ids.map((id) => ({ retoId: id.replace('*', ''), obligatorio: id.endsWith('*') }));
const hechos = (...ids: string[]) =>
  new Map(ids.map((id, i) => [id, new Date(Date.UTC(2026, 0, 1, 10, i))]));
const NADIE = new Set<string>();
const seis = ['a', 'b', 'c', 'd', 'e', 'f'].map((id) => reto(id));

describe('qué retos cuentan', () => {
  it('nunca cuentan otras rutas, los desactivados ni los de un grupo ajeno', () => {
    const retos = [
      reto('a'),
      reto('r', { tipo: 'ruta' }),
      reto('x', { estado: 'desactivado' }),
      reto('v', { grupoId: 'vip' }),
      reto('ci', { tipo: 'verificacion_ci' }),
      reto('o', { oculto: true }),
    ];
    const todos = ruta({ regla: 'todos' });
    expect(resolveRuta(todos, retos, NADIE).cuentan).toEqual(['a']);
    expect(resolveRuta(todos, retos, new Set(['vip'])).cuentan).toEqual(['a', 'v']);
    expect(resolveRuta(todos, retos, NADIE, { inactivos: true }).cuentan).toEqual(['a', 'x']);
  });

  it('el carnet y los ocultos cuentan si se eligen a mano', () => {
    const retos = [reto('ci', { tipo: 'verificacion_ci' }), reto('o', { oculto: true })];
    expect(resolveRuta(ruta({ items: items('ci', 'o') }), retos, NADIE).cuentan).toEqual([
      'ci',
      'o',
    ]);
  });

  it('filtra por sponsor, lugares y tipos, y suma los obligatorios de afuera', () => {
    const retos = [
      reto('a', { sponsorId: 's1', lugarId: 'l1' }),
      reto('b', { sponsorId: 's1', lugarId: 'l2', tipo: 'foto' }),
      reto('c'),
    ];
    const con = (filtro: RutaConfigurada['filtro'], ...ids: string[]) =>
      resolveRuta(
        ruta({ regla: 'cualquiera', minimo: 1, filtro, items: items(...ids) }),
        retos,
        NADIE,
      ).cuentan;
    expect(con({ sponsorId: 's1' })).toEqual(['a', 'b']);
    expect(con({ lugarIds: ['l2'] })).toEqual(['b']);
    expect(con({ tipos: ['qr'] })).toEqual(['a', 'c']);
    expect(con({ sponsorId: 's1' }, 'c*')).toEqual(['a', 'b', 'c']);
  });
});

describe('la regla', () => {
  it('estos retos: todos, o al menos N con sus obligatorios', () => {
    const todos = resolveRuta(ruta({ items: items('a', 'b') }), seis, NADIE);
    expect(getRutaPendiente(todos, hechos('a'))).toMatchObject({ cumplidos: 1, necesarios: 2 });
    expect(getRutaPendiente(todos, hechos('a', 'b'))).toBeNull();
    const cuatro = resolveRuta(
      ruta({ items: items('a*', 'b', 'c', 'd', 'e', 'f'), minimo: 4 }),
      seis,
      NADIE,
    );
    expect(getRutaPendiente(cuatro, hechos('b', 'c', 'd', 'e'))?.obligatoriosPendientes).toEqual([
      'a',
    ]);
    expect(getRutaPendiente(cuatro, hechos('a', 'c', 'd', 'e'))).toBeNull();
  });

  it('todos los retos: uno nuevo entra solo', () => {
    const todos = ruta({ regla: 'todos' });
    const dos = seis.slice(0, 2);
    expect(getRutaPendiente(resolveRuta(todos, dos, NADIE), hechos('a', 'b'))).toBeNull();
    expect(getRutaPendiente(resolveRuta(todos, seis, NADIE), hechos('a', 'b'))).not.toBeNull();
  });

  it('sin retos que cuenten no se cumple nunca', () => {
    const vacia = resolveRuta(
      ruta({ regla: 'todos', filtro: { sponsorId: 'nadie' } }),
      seis,
      NADIE,
    );
    expect(getRutaPendiente(vacia, hechos('a'))).not.toBeNull();
    expect(getRutaPendiente(vacia, new Map())).not.toBeNull();
  });

  it('un mínimo imposible no se cumple', () => {
    const regla = resolveRuta(ruta({ regla: 'cualquiera', minimo: 7 }), seis, NADIE);
    expect(getRutaPendiente(regla, hechos('a', 'b', 'c', 'd', 'e', 'f'))).not.toBeNull();
  });

  it('la fecha es la del reto que la completó', () => {
    const regla = resolveRuta(
      ruta({ regla: 'cualquiera', minimo: 2, items: items('d*') }),
      seis,
      NADIE,
    );
    const persona = hechos('a', 'b', 'c', 'd');
    expect(getFechaCompletada(regla, persona)).toEqual(persona.get('d'));
    expect(getFechaCompletada(regla, hechos('a'))).toBeNull();
  });
});

describe('en orden', () => {
  const regla = resolveRuta(ruta({ enOrden: true, items: items('a', 'b', 'c') }), seis, NADIE);

  it('se cumple en orden y se pierde fuera de orden, también si después se completa', () => {
    expect(getRutaPendiente(regla, hechos('a', 'b', 'c'))).toBeNull();
    expect(isRutaPerdida(regla, hechos('a'))).toBe(false);
    expect(isRutaPerdida(regla, hechos('a', 'c'))).toBe(true);
    expect(getRutaPendiente(regla, hechos('a', 'c', 'b'))?.perdida).toBe(true);
  });

  it('dice qué retos faltan antes', () => {
    expect(listAnterioresPendientes(regla, hechos('a'), 'c')).toEqual(['b']);
    expect(listAnterioresPendientes(regla, hechos('a'), 'b')).toEqual([]);
    expect(listAnterioresPendientes(regla, hechos(), 'z')).toEqual([]);
  });

  it('un oculto se descubre cuando toca, al cumplirlo o al perder la ruta', () => {
    expect(isOcultoDescubierto(regla, hechos(), 'b')).toBe(false);
    expect(isOcultoDescubierto(regla, hechos('a'), 'b')).toBe(true);
    expect(isOcultoDescubierto(regla, hechos('a'), 'c')).toBe(false);
    expect(isOcultoDescubierto(regla, hechos('c'), 'b')).toBe(true);
    const suelta = resolveRuta(ruta({ items: items('a', 'b') }), seis, NADIE);
    expect(isOcultoDescubierto(suelta, hechos('a'), 'b')).toBe(false);
    expect(isOcultoDescubierto(suelta, hechos('b'), 'b')).toBe(true);
  });
});

describe('los textos', () => {
  const frase = (r: RutaConfigurada) =>
    describeRuta(resolveRuta(r, seis, NADIE), (id) => (id === 'f' ? null : `Reto ${id}`));

  it('la frase de cada regla', () => {
    expect(frase(ruta({ items: items('a', 'b') }))).toBe('Se cumple con estos 2 retos.');
    expect(frase(ruta({ items: items('a', 'b'), enOrden: true }))).toBe(
      'Se cumple con estos 2 retos, en orden.',
    );
    expect(frase(ruta({ items: items('a*', 'b', 'c', 'd', 'e', 'f'), minimo: 4 }))).toBe(
      'Se cumple con «Reto a» y 3 más de estos 6.',
    );
    expect(frase(ruta({ items: items('a*', 'b', 'f*'), minimo: 2 }))).toBe(
      'Se cumple con «Reto a» y un reto oculto.',
    );
    expect(frase(ruta({ regla: 'todos' }))).toBe('Se cumple con todos los retos: hoy son 6.');
    expect(frase(ruta({ regla: 'cualquiera', minimo: 5 }))).toBe(
      'Se cumple con 5 retos de los 6 que hay.',
    );
  });

  it('el progreso', () => {
    expect(describeProgresoRuta({ cumplidos: 3, necesarios: 5, obligatoriosPendientes: 1 })).toBe(
      '3 de 5 · falta 1 obligatorio',
    );
    expect(describeProgresoRuta({ cumplidos: 6, necesarios: 5, obligatoriosPendientes: 0 })).toBe(
      '5 de 5',
    );
  });

  it('avisa lo imposible, lo agotado y lo que todavía no está activo', () => {
    const textos = (r: Partial<RutaConfigurada>, retos = seis) =>
      getAvisosRuta({ ...ruta(r), grupoId: null }, retos);
    expect(textos({ regla: 'cualquiera', minimo: 7 })).toContainEqual({
      nivel: 'error',
      texto: 'Nadie puede completarla: pide 7 y cuentan 6.',
    });
    // 4 generales y 2 de VIP: para todos, lo posible son 4.
    const conVip = seis.map((r, i) => (i < 2 ? { ...r, grupoId: 'vip' } : r));
    expect(textos({ regla: 'cualquiera', minimo: 5 }, conVip)).toContainEqual({
      nivel: 'error',
      texto: 'Nadie puede completarla: pide 5 y cuentan 4.',
    });
    const agotado = [reto('a', { entregados: 10 }), reto('b')];
    expect(textos({ items: items('a', 'b') }, agotado)).toEqual([
      {
        nivel: 'advertencia',
        texto: '«Reto a» ya entregó todos sus premios: quien no lo hizo no podrá completarla.',
      },
    ]);
    expect(textos({ items: items('a', 'b'), minimo: 1 }, agotado)).toEqual([]);
    expect(
      textos({ regla: 'todos' }, [reto('a'), reto('b', { estado: 'desactivado' })])[1]?.texto,
    ).toContain('Hoy se completa con 1 reto activo.');
  });
});
