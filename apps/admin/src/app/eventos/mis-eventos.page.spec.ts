import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { SesionService } from '@pasitos/panel';
import { PlanApi } from '../plan/plan-api.service';
import { EventosApi, type EventoResumen } from './eventos-api.service';
import { MisEventosPage } from './mis-eventos.page';

function evento(nombre: string, estado: string, dia: string): EventoResumen {
  return {
    id: nombre,
    nombre,
    slug: nombre,
    tipo: 'real',
    estado,
    inicioAt: `2026-${dia}T13:00:00.000Z`,
    finAt: `2026-${dia}T21:00:00.000Z`,
    zonaHoraria: 'America/La_Paz',
    organizacion: { id: 'org-1', nombre: 'Comunidad de Prueba' },
    miRol: 'dueno',
  };
}

describe('MisEventosPage (HU-M307)', () => {
  async function render(lista: readonly EventoResumen[], planes: readonly object[] = []) {
    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({
      imports: [MisEventosPage],
      providers: [
        provideRouter([]),
        { provide: SesionService, useValue: { sesion: signal(null), usuario: signal(null) } },
        {
          provide: EventosApi,
          useValue: {
            listEventos: async () => lista,
            listOrganizaciones: async () =>
              planes.map((_p, i) => ({ id: `org-${i}`, nombre: `Org ${i}`, estado: 'activa' })),
          },
        },
        {
          provide: PlanApi,
          useValue: {
            getMiPlan: async (id: string) => ({
              organizacion: { id },
              sinLimites: false,
              actual: null,
              siguientes: [],
              borradores: 0,
              eventos: [],
              franja: null,
              cuenta: { cargos: [], pagos: [] },
              ...planes[Number(id.slice(4))],
            }),
          },
        },
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(MisEventosPage);
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve, 0));
    await new Promise((resolve) => setTimeout(resolve, 0));
    fixture.detectChanges();
    const html = fixture.nativeElement as HTMLElement;
    const nombres = () => [...html.querySelectorAll('px-tarjeta b')].map((b) => b.textContent);
    return { fixture, html, nombres };
  }

  it('el que está en curso va primero y con borde; los cerrados, en Eventos anteriores', async () => {
    const { html, nombres } = await render([
      evento('Borrador', 'borrador', '12-20'),
      evento('Cerrado', 'cerrado', '11-20'),
      evento('En curso', 'en_curso', '12-01'),
    ]);
    expect(nombres()).toEqual(['En curso', 'Borrador', 'Cerrado']);
    expect(html.querySelectorAll('.px-tarjeta--destacada')).toHaveLength(1);
    expect(
      html.querySelector('[aria-labelledby="eventos-anteriores"] px-tarjeta')?.textContent,
    ).toContain('Cerrado');
  });

  it('sin eventos cerrados no aparece Eventos anteriores', async () => {
    const { html } = await render([evento('Publicado', 'publicado', '12-20')]);
    expect(html.textContent).not.toContain('Eventos anteriores');
  });

  it('Comparar sigue ofreciendo solo los cerrados', async () => {
    const { fixture, html } = await render([
      evento('Uno', 'cerrado', '10-01'),
      evento('Dos', 'cerrado', '11-01'),
      evento('En curso', 'en_curso', '12-01'),
    ]);
    html.querySelector<HTMLButtonElement>('[data-testid="modo-comparar"]')?.click();
    fixture.detectChanges();
    const casillas = [...html.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')];
    expect(casillas.map((c) => c.disabled)).toEqual([true, false, false]);
  });

  it('sin plan no se crea, y dice por qué; con otra organización que sí puede, empieza por esa', async () => {
    const crear = (html: HTMLElement) =>
      [...html.querySelectorAll('button')].find((b) => b.textContent.includes('Crear evento'));
    const sola = await render([], [{}]);
    expect(crear(sola.html)?.disabled).toBe(true);
    expect(sola.html.querySelector('[data-testid="linea-plan"]')?.textContent).toContain(
      'todavía no tiene un plan',
    );
    const dos = await render([], [{}, { sinLimites: true }]);
    expect(crear(dos.html)?.disabled).toBe(false);
    crear(dos.html)?.click();
    dos.fixture.detectChanges();
    expect(dos.html.querySelector('select')?.value).toBe('org-1');
  });
});
