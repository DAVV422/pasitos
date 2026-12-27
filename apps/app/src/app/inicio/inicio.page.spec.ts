import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { EstadoApp, EventoApp } from '../asistente-api.service';
import { PreferenciasService } from '../preferencias';
import { SesionAsistente } from '../sesion-asistente';
import { InicioPage } from './inicio.page';

function estadoDe(cambios: Partial<EstadoApp['evento']> = {}, asistente = 'presente'): EstadoApp {
  return {
    asistente: {
      codigo: 'A-0231',
      nombre: 'Valeria Quispe',
      estado: asistente,
      grupos: [],
      ci: { cargado: false, verificado: false },
      celularCargado: false,
    },
    saldo: 80,
    vencidos: 0,
    evento: {
      id: 'e1',
      nombre: 'Foro de prueba',
      estado: 'en_curso',
      inicioAt: '2026-11-21T13:00:00Z',
      finAt: '2026-11-21T22:00:00Z',
      nombrePuntos: 'puntos',
      requiereCheckIn: true,
      pedirCelular: 'opcional',
      zonaHoraria: 'America/La_Paz',
      cierreProgramadoAt: null,
      ...cambios,
    },
    retos: [
      { id: 'r1', estado: 'disponible', completadas: 0, desde: null, completadoAt: null },
      {
        id: 'r2',
        estado: 'completado',
        completadas: 1,
        desde: null,
        completadoAt: '2026-11-21T14:05:00Z',
      },
    ],
    premios: [],
    ultimosMovimientos: [],
  };
}

const EVENTO: EventoApp = {
  id: 'e1',
  nombre: 'Foro de prueba',
  logoUrl: null,
  info: {
    descripcion: null,
    contacto: null,
    wifi: null,
    inicioAt: '2026-11-21T13:00:00.000Z',
    finAt: '2026-11-21T22:00:00.000Z',
    lugarNombre: null,
    lugarDireccion: null,
    portadaUrl: null,
    planoUrl: null,
    nombrePuntos: 'puntos',
  },
  lugares: [],
  sponsors: [],
  preguntas: [],
  retos: [
    {
      id: 'r1',
      nombre: 'Charla de apertura',
      descripcion: null,
      puntos: 20,
      tipo: 'qr',
      lugar: 'Sala A',
      lugarId: null,
      sponsorId: null,
      grupo: null,
      instruccionFoto: null,
      permiteGaleria: true,
      autorizacionUso: 'opcional',
      intentosMax: 3,
      disponibleDesde: null,
      disponibleHasta: null,
    },
    {
      id: 'r2',
      nombre: 'Bienvenida al stand',
      descripcion: null,
      puntos: 10,
      tipo: 'qr',
      lugar: null,
      lugarId: null,
      sponsorId: null,
      grupo: null,
      instruccionFoto: null,
      permiteGaleria: true,
      autorizacionUso: 'opcional',
      intentosMax: 3,
      disponibleDesde: null,
      disponibleHasta: null,
    },
  ],
  premios: [],
  agenda: [],
};

/** *Inicio* en sus estados (HU-308 §4). El anulado y el sin conexión los decide el shell. */
describe('InicioPage', () => {
  const sesion = {
    estado: signal<EstadoApp | null>(null),
    evento: signal<EventoApp | null>(EVENTO),
    sinConexion: signal(false),
    aviso: signal<string | null>(null),
    bienvenida: signal<string | null>(null),
    avisoFoto: signal(null),
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [InicioPage],
      providers: [provideRouter([]), { provide: SesionAsistente, useValue: sesion }],
    }).compileComponents();
  });

  async function render(estado: EstadoApp | null): Promise<HTMLElement> {
    sesion.estado.set(estado);
    const fixture = TestBed.createComponent(InicioPage);
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }

  it('cargando', async () => {
    expect((await render(null)).textContent).toContain('Cargando');
  });

  it('el saldo se agranda un momento solo cuando cambia', async () => {
    const html = await render(estadoDe({}));
    const saldo = html.querySelector('[data-testid="saldo"]');
    expect(saldo?.classList).not.toContain('scale-110');
    sesion.estado.set({ ...estadoDe({}), saldo: 100 });
    await vi.waitFor(() => expect(saldo?.classList).toContain('scale-110'));
    await vi.waitFor(() => expect(saldo?.classList).not.toContain('scale-110'), { timeout: 2000 });
  });

  it('en curso: el saldo, el progreso y los retos para hacer', async () => {
    const html = await render(estadoDe());
    expect(html.querySelector('[data-testid="saldo"]')?.textContent?.trim()).toBe('80');
    expect(html.textContent).toContain('1 de 2 retos');
    expect(html.textContent).toContain('Charla de apertura');
    // Es el único por hacer: se sugiere y no se repite en la lista.
    const sugerido = html.querySelector('[data-testid="reto-sugerido"]');
    expect(sugerido?.textContent).toContain('Haz este ahora: Charla de apertura');
    expect(sugerido?.textContent).toContain('+20 puntos · Sala A');
    expect(sugerido?.querySelector('a')?.getAttribute('href')).toBe('/retos/r1');
    expect(html.querySelector('app-reto-tarjeta')).toBeNull();
    expect(html.querySelectorAll('h1')).toHaveLength(1);
    expect(html.textContent).not.toContain('Pasa por la puerta');
  });

  it('antes del check-in: el aviso y Mi entrada', async () => {
    const html = await render(estadoDe({}, 'registrado'));
    expect(html.textContent).toContain('Pasa por la puerta para empezar a ganar puntos');
    expect(html.querySelector('a[href="/cuenta"]')).not.toBeNull();
    // La puerta va primero: no se sugiere un reto, y sigue en la lista.
    expect(html.querySelector('[data-testid="reto-sugerido"]')).toBeNull();
    expect(html.querySelectorAll('app-reto-tarjeta')).toHaveLength(1);
  });

  it('en pausa o cerrado no sugiere un reto', async () => {
    for (const estado of ['pausado', 'cerrado'] as const) {
      const html = await render(estadoDe({ estado }));
      expect(html.querySelector('[data-testid="reto-sugerido"]')).toBeNull();
    }
  });

  it('todo completado o con la foto en revisión: no sugiere nada', async () => {
    const base = estadoDe();
    const completado = base.retos.map((r) => ({ ...r, estado: 'completado' as const }));
    let html = await render({ ...base, retos: completado });
    expect(html.querySelector('[data-testid="reto-sugerido"]')).toBeNull();
    expect(html.textContent).toContain('No hay retos para hacer ahora');

    const enRevision = base.retos.map((r) =>
      r.id === 'r1'
        ? { ...r, foto: { estado: 'en_revision', motivo: null, intentosRestantes: 2 } }
        : r,
    );
    html = await render({ ...base, retos: enRevision });
    expect(html.querySelector('[data-testid="reto-sugerido"]')).toBeNull();
    expect(html.textContent).not.toContain('Charla de apertura');
  });

  it('sugiere según lo que eligió en el Perfil, y siempre primero el de la charla de ahora', async () => {
    const base = estadoDe();
    const retos = base.retos.map((r) => ({ ...r, estado: 'disponible' as const }));
    const sugerido = (html: HTMLElement) =>
      html.querySelector('[data-testid="reto-sugerido"]')?.textContent;
    const preferencias = TestBed.inject(PreferenciasService);

    preferencias.ordenRetos.set('nuevos');
    expect(sugerido(await render({ ...base, retos }))).toContain('Bienvenida al stand');
    preferencias.ordenRetos.set('puntos');
    expect(sugerido(await render({ ...base, retos }))).toContain('Charla de apertura');

    const charla = {
      id: 'a1',
      titulo: 'Los stands',
      descripcion: null,
      lugar: null,
      lugarId: null,
      inicioAt: new Date(Date.now() - 60_000).toISOString(),
      finAt: new Date(Date.now() + 600_000).toISOString(),
      retoId: 'r2',
    } as unknown as EventoApp['agenda'][number];
    sesion.evento.set({ ...EVENTO, agenda: [charla] });
    expect(sugerido(await render({ ...base, retos }))).toContain('Bienvenida al stand');
    sesion.evento.set(EVENTO);
  });

  it('avisa si el evento pide el correo y le falta', async () => {
    const base = estadoDe();
    const html = await render({
      ...base,
      asistente: { ...base.asistente, correoPendiente: true },
    });
    expect(html.querySelector('[data-testid="completa-correo"]')).not.toBeNull();
  });

  it('no iniciado (A19): cuándo empieza y cuánto falta', async () => {
    const html = await render(estadoDe({ estado: 'publicado', inicioAt: '2099-11-21T13:00:00Z' }));
    expect(html.textContent).toContain('¡Hola, Valeria!');
    expect(html.textContent).toContain('empieza el');
    expect(html.textContent).toContain('a las 09:00');
    expect(html.textContent).toContain('Faltan');
  });

  it('cerrado (A18): gracias, los completados y el historial', async () => {
    const html = await render(estadoDe({ estado: 'cerrado' }));
    expect(html.textContent).toContain('terminó. ¡Gracias por quedarte!');
    expect(html.textContent).toContain('Tus retos completados');
    expect(html.textContent).toContain('Bienvenida al stand');
    expect(html.textContent).not.toContain('Charla de apertura');
    expect(html.querySelector('a[href="/historial"]')).not.toBeNull();
    expect(html.querySelector('[data-testid="vencidos"]')).toBeNull();
  });

  it('cerrado con saldo vencido (HU-401): cuánto venció al cierre', async () => {
    const html = await render({ ...estadoDe({ estado: 'cerrado' }), saldo: 0, vencidos: 120 });
    expect(html.querySelector('[data-testid="vencidos"]')?.textContent).toContain(
      'Tus 120 puntos vencieron al cierre.',
    );
  });
});
