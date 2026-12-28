import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { EstadoApp, EventoApp, SponsorApp } from '../asistente-api.service';
import { SesionAsistente } from '../sesion-asistente';
import { SponsorsPage } from './sponsors.page';

const organizacion = (id: string, resto: Partial<SponsorApp> = {}): SponsorApp => ({
  id,
  nombre: `Organización ${id}`,
  logoUrl: null,
  descripcion: null,
  enlace: null,
  lugar: null,
  lugarId: null,
  ...resto,
});

function render(sponsors: readonly SponsorApp[]): HTMLElement {
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      {
        provide: SesionAsistente,
        useValue: {
          estado: signal({ retos: [] } as unknown as EstadoApp),
          evento: signal({ sponsors, retos: [] } as unknown as EventoApp),
          errorEvento: signal(false),
        },
      },
    ],
  });
  const vista = TestBed.createComponent(SponsorsPage);
  vista.detectChanges();
  return vista.nativeElement as HTMLElement;
}

const grupos = (vista: HTMLElement) =>
  [...vista.querySelectorAll('[data-testid="grupo-organizaciones"]')].map((h) =>
    h.textContent?.trim(),
  );

describe('Sponsors y organizaciones en la app (HU-M422)', () => {
  it('si todas son sponsors, también en una copia de antes, se ve como siempre', () => {
    const vista = render([organizacion('a'), organizacion('b', { relacion: 'sponsor' })]);
    expect(vista.querySelector('h1')?.textContent).toContain('Sponsors');
    expect(grupos(vista)).toEqual([]);
    expect(vista.querySelectorAll('px-sponsor-tarjeta')).toHaveLength(2);
  });

  it('con otras relaciones: «Organizaciones», cada una bajo su título y con su etiqueta', () => {
    const vista = render([
      organizacion('u', { relacion: 'apoyo', etiqueta: 'Sede del evento', lugar: 'Sala A' }),
      organizacion('a', { relacion: 'sponsor' }),
    ]);
    expect(vista.querySelector('h1')?.textContent).toContain('Organizaciones');
    expect(grupos(vista)).toEqual(['Sponsors', 'Con el apoyo de']);
    expect(vista.textContent).toContain('Sede del evento · Está en Sala A');
  });

  it('sin ninguna lo dice', () => {
    expect(render([]).textContent).toContain('todavía no tiene sponsors');
  });
});
