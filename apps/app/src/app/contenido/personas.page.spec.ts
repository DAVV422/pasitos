import { signal, type Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { EstadoApp, EventoApp } from '../asistente-api.service';
import { SesionAsistente } from '../sesion-asistente';
import { PersonaPage } from './persona.page';
import { PersonasPage } from './personas.page';

const ANA = {
  id: 'p1',
  nombre: 'Ana Rojas',
  cargo: 'CTO',
  descripcion: 'Diez años en datos.',
  fotoUrl: null,
  enlace: 'https://example.com/ana',
  organizacion: 'Sponsor A',
  papeles: [
    { papel: 'jurado', etiqueta: 'Jurado de innovación' },
    { papel: 'speaker', etiqueta: null },
  ],
};
const EVENTO = {
  personas: [ANA],
  retos: [],
  sponsors: [],
  agenda: [
    {
      id: 'a1',
      titulo: 'Charla de datos',
      inicioAt: '2026-11-21T14:00:00Z',
      finAt: null,
      lugar: 'Sala 1',
      expositor: 'Ana Rojas',
      personas: [{ id: 'p1', nombre: 'Ana Rojas' }],
      retoId: null,
    },
  ],
} as unknown as EventoApp;

function render<T>(pagina: Type<T>, evento: EventoApp | null, id?: string): HTMLElement {
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      {
        provide: SesionAsistente,
        useValue: {
          estado: signal({
            evento: { zonaHoraria: 'America/La_Paz' },
            retos: [],
          } as unknown as EstadoApp),
          evento: signal(evento),
          errorEvento: signal(false),
        },
      },
    ],
  });
  const vista = TestBed.createComponent(pagina);
  if (id) vista.componentRef.setInput('id', id);
  vista.detectChanges();
  return vista.nativeElement as HTMLElement;
}

describe('Personas en la app (HU-M421)', () => {
  it('con dos papeles sale en los dos grupos, con la misma ficha', () => {
    const vista = render(PersonasPage, EVENTO);
    const grupos = [...vista.querySelectorAll('section')];
    expect(grupos.map((g) => g.getAttribute('aria-label'))).toEqual(['Speakers', 'Jurado']);
    expect(grupos[1]?.textContent).toContain('Jurado de innovación');
    expect(
      new Set([...vista.querySelectorAll('section a')].map((a) => a.getAttribute('href'))),
    ).toEqual(new Set(['/personas/p1']));
    expect(vista.querySelector('[data-testid="iniciales"]')?.textContent).toBe('AR');
  });

  it('sin nadie cargado lo dice, también con una copia del evento de antes', () => {
    const deAntes = { ...EVENTO };
    delete (deAntes as { personas?: unknown }).personas;
    const vista = render(PersonasPage, deAntes);
    expect(vista.textContent).toContain('todavía no cargó a sus invitados');
  });

  it('la ficha: papeles, su descripción y dónde está en la agenda', () => {
    const vista = render(PersonaPage, EVENTO, 'p1');
    expect(vista.textContent).toContain('Speaker · Jurado de innovación');
    expect(vista.textContent).toContain('CTO · Sponsor A');
    expect(vista.textContent).toContain('Diez años en datos.');
    expect(vista.textContent).toContain('Charla de datos');
    expect(vista.querySelector('a[target="_blank"]')?.getAttribute('rel')).toContain('noopener');
  });

  it('una ficha que ya no está', () => {
    expect(render(PersonaPage, EVENTO, 'otra').textContent).toContain('ya no está en el evento');
  });
});
