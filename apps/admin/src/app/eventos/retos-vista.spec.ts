import type { RetoPanel } from './eventos-api.service';
import {
  findSinAsignar,
  toDatosReto,
  toFormularioReto,
  toVistaFormulario,
  toVistaReto,
  VACIO,
  type ContextoRetos,
} from './retos-vista';

const CONTEXTO = {
  lugares: [{ id: 'l1', nombre: 'Stand 4' }],
  sponsors: [{ id: 's3', nombre: 'Marca Tres', logoArchivoId: null }],
  grupos: [{ id: 'g1', nombre: 'VIP', color: 'violeta' }],
  revisores: [],
} as unknown as ContextoRetos;

function buildReto(datos: Partial<RetoPanel> = {}): RetoPanel {
  return {
    id: 'r1',
    numero: 1,
    nombre: 'Trivia',
    descripcion: null,
    enlaces: [{ url: 'https://example.com', etiqueta: null }],
    tipo: 'qr',
    modoQr: 'por_tiempo',
    rotacionSegundos: 30,
    puntos: 10,
    topeTotal: 100,
    vecesPorPersona: 1,
    lugarId: 'l1',
    disponibleDesde: '2026-11-21T19:00:00.000Z',
    disponibleHasta: null,
    sponsorId: null,
    grupoId: null,
    estado: 'activo',
    entregados: 0,
    registradoEnStellar: false,
    ...datos,
  } as RetoPanel;
}

describe('los modos de QR de la etapa 1 de M4', () => {
  it('el límite por tanda solo va en su modo, y el código para escribir solo por tiempo', () => {
    const f = toFormularioReto(buildReto({ codigoCorto: true, usosLimite: 25 }));
    expect(toDatosReto(f)).toMatchObject({ usosLimite: null, codigoCorto: true });
    expect(toDatosReto({ ...f, modoQr: 'usos_limitados' })).toMatchObject({
      usosLimite: 25,
      codigoCorto: false,
    });
    expect(toDatosReto({ ...f, tipo: 'otorgado' }).codigoCorto).toBe(false);
  });
});

describe('reglas de vista de los retos (T-M309)', () => {
  it('el formulario de un reto vuelve a dar los mismos datos', () => {
    expect(toDatosReto(toFormularioReto(buildReto()))).toMatchObject({
      nombre: 'Trivia',
      enlaces: [{ url: 'https://example.com', etiqueta: null }],
      tipo: 'qr',
      puntos: 10,
      topeTotal: 100,
      lugarId: 'l1',
      disponibleDesde: '2026-11-21T19:00:00.000Z',
      disponibleHasta: null,
      sponsorId: null,
    });
    expect(toFormularioReto(null)).toBe(VACIO);
  });

  it('solo manda lo que corresponde al tipo', () => {
    const f = { ...VACIO, lugarId: 'l1', instruccionFoto: 'Una foto', responsables: ['m1'] };
    const qr = toDatosReto({ ...f, tipo: 'qr' });
    expect(qr.lugarId).toBe('l1');
    expect(qr).not.toHaveProperty('instruccionFoto');
    expect(qr).not.toHaveProperty('responsables');
    const foto = toDatosReto({ ...f, tipo: 'foto' });
    expect(foto).toMatchObject({
      lugarId: null,
      instruccionFoto: 'Una foto',
      intentosMax: 3,
      responsables: ['m1'],
    });
    const otorgado = toDatosReto({ ...f, tipo: 'otorgado' });
    expect(otorgado).toMatchObject({ lugarId: null, responsables: ['m1'] });
    expect(otorgado).not.toHaveProperty('instruccionFoto');
  });

  it('los enlaces vacíos no se mandan, y los que no son https no salen en la vista', () => {
    const f = {
      ...VACIO,
      enlaces: [
        { url: ' https://example.com ', etiqueta: ' Ver ' },
        { url: 'example.com', etiqueta: '' },
        { url: '', etiqueta: '' },
      ],
    };
    expect(toDatosReto(f).enlaces).toEqual([
      { url: 'https://example.com', etiqueta: 'Ver' },
      { url: 'example.com', etiqueta: null },
    ]);
    expect(toVistaFormulario(f, CONTEXTO).enlaces).toEqual([
      { url: 'https://example.com', etiqueta: 'Ver' },
    ]);
  });

  it('encuentra los retos que nombran a un sponsor sin tenerlo, menos el del carnet', () => {
    const retos = [
      buildReto({ id: 'r1', nombre: 'Trivia de Marca Tres' }),
      buildReto({ id: 'r2', nombre: 'Foto con Marca Tres', sponsorId: 's3' }),
      buildReto({ id: 'r3', nombre: 'Marca Tres', tipo: 'verificacion_ci' }),
      buildReto({ id: 'r4', nombre: 'Encuesta' }),
    ];
    expect(findSinAsignar(retos, CONTEXTO.sponsors).map((i) => i.reto.id)).toEqual(['r1']);
    expect(findSinAsignar(retos, [])).toEqual([]);
  });

  it('la vista del asistente lleva los nombres del lugar, el sponsor y el grupo', () => {
    expect(toVistaReto(buildReto({ sponsorId: 's3', grupoId: 'g1' }), CONTEXTO)).toMatchObject({
      lugar: 'Stand 4',
      sponsor: { nombre: 'Marca Tres', logoUrl: null },
      grupo: { nombre: 'VIP', color: 'violeta' },
    });
    expect(toVistaReto(buildReto({ lugarId: null }), CONTEXTO)).toMatchObject({
      lugar: null,
      sponsor: null,
      grupo: null,
    });
  });
});
