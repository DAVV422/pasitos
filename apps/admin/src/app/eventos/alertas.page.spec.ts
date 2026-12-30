import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AvisosService } from '@pasitos/panel';
import { AlertasAbiertasService, AlertasApi, type AlertaPanel } from './alertas-api.service';
import { AlertasPage } from './alertas.page';
import { EventoActualService } from './evento.layout';

function alerta(n: number, tipo = 'A5'): AlertaPanel {
  return {
    id: `al-${String(n)}`,
    tipo,
    estado: 'abierta',
    prioridad: 'normal',
    at: '2026-11-22T15:00:00.000Z',
    asistente: { id: `as-${String(n)}`, nombre: 'Persona Prueba', codigo: 'A-0001' },
    frase: `Persona Prueba escaneó 3 veces en 8 s en Stand Uno, Stand Dos y Stand Uno`,
    modelo: null,
    atendidaPor: null,
    resolucion: null,
  };
}

describe('AlertasPage (HU-M202)', () => {
  const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

  async function render(lista: readonly AlertaPanel[], miRol = 'dueno') {
    const api = {
      list: vi.fn(async () => lista),
      resolve: vi.fn(async () => ({})),
      discard: vi.fn(async () => ({ descartadas: lista.length - 1, omitidas: 1 })),
    };
    const avisos = { ok: vi.fn(), info: vi.fn() };
    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({
      imports: [AlertasPage],
      providers: [
        provideRouter([]),
        { provide: AlertasApi, useValue: api },
        { provide: AlertasAbiertasService, useValue: { refresh: vi.fn(async () => undefined) } },
        {
          provide: EventoActualService,
          useValue: {
            evento: signal({ id: 'ev-1', slug: 'feria', estado: 'en_curso', miRol }),
          },
        },
        { provide: AvisosService, useValue: avisos },
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(AlertasPage);
    fixture.detectChanges();
    await flush();
    fixture.detectChanges();
    return { fixture, html: fixture.nativeElement as HTMLElement, api, avisos };
  }

  beforeEach(() => window.localStorage.clear());

  it('los botones dicen Era trampa y Falsa alarma, y la ayuda se ve la primera vez', async () => {
    const { html } = await render([alerta(1)]);
    const textos = [...html.querySelectorAll('[data-testid="alerta"] button')].map((b) =>
      b.textContent?.trim(),
    );
    expect(textos).toContain('Era trampa');
    expect(textos).toContain('Falsa alarma');
    expect(html.querySelector('[data-testid="ayuda-botones"]')?.textContent).toContain(
      'Ninguna opción bloquea a la persona.',
    );
    // La segunda vez, cerrada: se abre con el ícono.
    const otra = await render([alerta(1)]);
    expect(otra.html.querySelector('[data-testid="ayuda-botones"]')).toBeNull();
  });

  it('Descartar todas: no aparece con 0 ni 1 alerta', async () => {
    expect((await render([])).html.querySelector('[data-testid="descartar-todas"]')).toBeNull();
    expect(
      (await render([alerta(1)])).html.querySelector('[data-testid="descartar-todas"]'),
    ).toBeNull();
  });

  it('Descartar todas: los No fui yo no cuentan ni se mandan', async () => {
    const { html } = await render([alerta(1), alerta(2, 'no_fui_yo')]);
    expect(html.querySelector('[data-testid="descartar-todas"]')).toBeNull();
    const otra = await render([alerta(1), alerta(2), alerta(3, 'no_fui_yo')]);
    expect(otra.html.querySelector('[data-testid="descartar-todas"]')?.textContent?.trim()).toBe(
      'Descartar todas (2)',
    );
  });

  it('Descartar todas: con 2 manda los ids que se ven y avisa las omitidas', async () => {
    const { fixture, html, api, avisos } = await render([alerta(1), alerta(2)]);
    const boton = html.querySelector<HTMLButtonElement>('[data-testid="descartar-todas"]');
    expect(boton?.textContent?.trim()).toBe('Descartar todas (2)');
    boton?.click();
    fixture.detectChanges();
    expect(html.querySelector('[data-testid="texto-lote"]')?.textContent).toContain(
      'Se marcarán 2 alertas como falsa alarma.',
    );
    const component = fixture.componentInstance as unknown as {
      nota: { set(v: string): void };
      tipo: { set(v: string): void };
      discard(): Promise<void>;
    };
    // Con el filtro de tipo, el texto lo dice.
    component.tipo.set('A5');
    fixture.detectChanges();
    expect(html.querySelector('[data-testid="texto-lote"]')?.textContent).toContain(
      'Se marcarán 2 alertas A5 como falsa alarma.',
    );
    component.nota.set('Stands pegados');
    await component.discard();
    expect(api.discard).toHaveBeenCalledWith('ev-1', ['al-1', 'al-2'], 'Stands pegados');
    expect(avisos.ok).toHaveBeenCalledWith('Descartamos 1. 1 ya la había cerrado otra persona.');
  });

  it('Pasitos ve las alertas sin poder resolverlas (HU-M516)', async () => {
    const { html } = await render([alerta(1), alerta(2)], 'pasitos');
    expect(html.querySelectorAll('[data-testid="alerta"]')).toHaveLength(2);
    expect(html.querySelectorAll('[data-testid="alerta"] :is(button, a)')).toHaveLength(0);
    expect(html.querySelector('[data-testid="descartar-todas"]')).toBeNull();
  });
});
