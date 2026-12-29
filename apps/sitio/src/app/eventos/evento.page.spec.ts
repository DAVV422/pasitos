import { RESPONSE_INIT } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { appRoutes } from '../app.routes';
import { FUENTE_EVENTO, type EventoPagina } from './fuente-evento';

const EVENTO: EventoPagina = {
  slug: 'feria-ejemplo',
  nombre: 'Feria de Ejemplo',
  organizacion: 'Comunidad de Ejemplo',
  visibilidad: 'publico',
  estado: 'proximo',
  reporte: null,
  logo: null,
  portada: null,
  zonaHoraria: 'America/La_Paz',
  comoEntrar: { registroPuerta: true, qrRegistro: false },
  descripcion: 'Una feria de ciencia.',
  fecha: { inicioAt: '2026-12-05T13:00:00Z', finAt: '2026-12-05T22:00:00Z' },
  lugar: { nombre: 'Centro de Ejemplo', direccion: null, mapa: null, enlaceMapa: null },
  agenda: [
    {
      titulo: 'Charla de apertura',
      inicioAt: '2026-12-05T13:30:00Z',
      finAt: '2026-12-05T14:30:00Z',
      lugar: 'Sala A',
      expositor: null,
      descripcion: 'Para empezar con todo.',
    },
    {
      titulo: 'Feria de proyectos',
      inicioAt: '2026-12-05T16:00:00Z',
      finAt: null,
      lugar: null,
      expositor: null,
      descripcion: null,
    },
  ],
  sponsors: [],
  preguntas: [{ pregunta: '¿Hay parqueo?', respuesta: 'Sí.' }],
  retos: [{ nombre: 'Visita el stand', descripcion: null, puntos: 20 }],
  catalogo: [{ nombre: 'Taza', imagen: null, puntos: 40, estado: 'pocos' }],
  contacto: null,
};

async function render(evento: EventoPagina | null) {
  const respuesta = { status: 200 } as ResponseInit & { status: number };
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(
    new Response(JSON.stringify({ vinculado: false }), { status: 200 }),
  );
  TestBed.configureTestingModule({
    providers: [
      provideRouter(appRoutes),
      { provide: FUENTE_EVENTO, useValue: () => Promise.resolve(evento) },
      { provide: RESPONSE_INIT, useValue: respuesta },
    ],
  });
  const harness = await RouterTestingHarness.create(`/eventos/${EVENTO.slug}`);
  await new Promise((r) => setTimeout(r, 0));
  harness.detectChanges();
  return { pagina: harness.routeNativeElement as HTMLElement, respuesta };
}

describe('página pública del evento (HU-406)', () => {
  afterEach(() => vi.restoreAllMocks());

  it('muestra las secciones, Cómo entrar con la puerta y los premios sin el stock exacto', async () => {
    const { pagina, respuesta } = await render(EVENTO);
    expect(respuesta.status).toBe(200);
    expect(pagina.querySelector('h1')?.textContent).toContain('Feria de Ejemplo');
    expect(pagina.querySelector('[data-testid="fecha"]')?.textContent).toMatch(
      /Sábado 5 de diciembre · 09:00 a 18:00/,
    );
    expect(pagina.textContent).toContain('Abre el enlace de tu correo en el celular');
    expect(pagina.textContent).toContain('También puedes registrarte en la puerta');
    expect(pagina.textContent).not.toContain('QR para registrarte');
    expect(pagina.textContent).toContain('Charla de apertura');
    expect(pagina.textContent).toContain('Para empezar con todo.');
    expect(pagina.textContent).toMatch(/09:30 a 10:30/);
    expect(pagina.textContent).toContain('Feria de proyectos');
    expect(pagina.textContent).toContain('Visita el stand');
    expect(pagina.textContent).toContain('Quedan pocos');
    expect(pagina.textContent).toContain('¿Hay parqueo?');
  });

  it('organizaciones: solo sponsors, un título; con otras, un grupo por relación (HU-M422)', async () => {
    const org = (nombre: string, relacion?: string, etiqueta: string | null = null) => ({
      nombre,
      logo: null,
      descripcion: null,
      enlace: null,
      etiqueta,
      ...(relacion ? { relacion } : {}),
    });
    const titulos = (pagina: HTMLElement) =>
      [
        ...pagina.querySelectorAll(
          'section[aria-labelledby="titulo-sponsors"] h2, section[aria-labelledby="titulo-sponsors"] h3',
        ),
      ].map((h) => h.textContent?.trim());
    const solo = await render({ ...EVENTO, sponsors: [org('Marca Uno')] });
    expect(titulos(solo.pagina)).toEqual(['Sponsors']);
    TestBed.resetTestingModule();
    const varias = await render({
      ...EVENTO,
      sponsors: [
        org('Universidad Ejemplo', 'apoyo', 'Sede del evento'),
        org('Marca Uno', 'sponsor'),
      ],
    });
    expect(titulos(varias.pagina)).toEqual(['Organizaciones', 'Sponsors', 'Con el apoyo de']);
    expect(varias.pagina.textContent).toContain('Sede del evento');
  });

  it('la fecha y Cómo entrar van en la columna lateral; el resto, en la principal', async () => {
    const { pagina } = await render({ ...EVENTO, estado: 'en_curso' });
    const lateral = pagina.querySelector('aside');
    expect(lateral?.querySelector('[data-testid="fecha"]')).not.toBeNull();
    expect(lateral?.querySelector('#como-entrar')).not.toBeNull();
    expect(lateral?.querySelector('[data-testid="en-curso"]')?.textContent?.trim()).toBe(
      'En curso',
    );
    expect(lateral?.textContent).not.toContain('Charla de apertura');
  });

  it('sin página pública: el aviso y un 404 de verdad', async () => {
    const { pagina, respuesta } = await render(null);
    expect(pagina.querySelector('h1')?.textContent).toContain(
      'Este evento no tiene página pública',
    );
    expect(respuesta.status).toBe(404);
  });

  it('un evento terminado no muestra Cómo entrar', async () => {
    const { pagina } = await render({ ...EVENTO, estado: 'terminado', reporte: '/reporte/abc' });
    expect(pagina.textContent).toContain('Este evento ya terminó.');
    expect(pagina.textContent).not.toContain('Cómo entrar');
    expect(pagina.querySelector('[data-testid="ver-reporte"]')?.getAttribute('href')).toBe(
      '/reporte/abc',
    );
  });

  it('HU-M421: las personas por papel y la agenda enlaza a su ficha, sin repetir el ancla', async () => {
    const [charla] = EVENTO.agenda;
    if (!charla) throw new Error('Falta la charla');
    const { pagina } = await render({
      ...EVENTO,
      agenda: [
        { ...charla, expositor: 'Ana Rojas', personas: [{ nombre: 'Ana Rojas', posicion: 0 }] },
      ],
      personas: [
        {
          nombre: 'Ana Rojas',
          cargo: 'CTO',
          descripcion: 'Diez años en datos.',
          foto: null,
          enlace: null,
          organizacion: null,
          papeles: [
            { papel: 'speaker', etiqueta: null },
            { papel: 'jurado', etiqueta: 'Jurado de innovación' },
          ],
        },
      ],
    });
    const seccion = pagina.querySelector('[aria-labelledby="titulo-personas"]');
    expect([...(seccion?.querySelectorAll('h3') ?? [])].map((h) => h.textContent)).toEqual([
      'Speakers',
      'Jurado',
    ]);
    expect(seccion?.textContent).toContain('Jurado de innovación · CTO');
    expect(pagina.querySelectorAll('#persona-0')).toHaveLength(1);
    expect(pagina.querySelector('[href$="#persona-0"]')?.getAttribute('href')).toBe(
      '/eventos/feria-ejemplo#persona-0',
    );
  });

  it('HU-M421: con la sección apagada, la agenda nombra sin enlace', async () => {
    const [charla] = EVENTO.agenda;
    if (!charla) throw new Error('Falta la charla');
    const { pagina } = await render({
      ...EVENTO,
      agenda: [{ ...charla, expositor: 'Ana Rojas', personas: [] }],
      personas: [],
    });
    expect(pagina.textContent).toContain('Ana Rojas · Sala A');
    expect(pagina.querySelector('#titulo-personas')).toBeNull();
    expect(pagina.querySelector('[href*="#persona-"]')).toBeNull();
  });
});
