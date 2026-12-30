import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { ActivatedRoute, convertToParamMap, provideRouter, Router } from '@angular/router';
import { ConfirmacionService, SesionService } from '@pasitos/panel';
import { EventosPage } from './eventos.page';
import { PlataformaApi, type EventoFila } from './plataforma-api.service';

function buildFila(datos: Partial<EventoFila>): EventoFila {
  return {
    id: 'e1',
    nombre: 'Encuentro de ejemplo',
    tipo: 'real',
    estado: 'en_curso',
    inicioAt: '2026-11-21T13:00:00.000Z',
    finAt: '2026-11-21T22:00:00.000Z',
    contratoId: null,
    intervaloAnclajeMin: null,
    ultimoLoteConfirmadoAt: null,
    organizacion: { id: 'o1', nombre: 'Comunidad de ejemplo' },
    ...datos,
  };
}

describe('Eventos de la consola (HU-M311)', () => {
  const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

  async function render(
    rolPlataforma: 'admin' | 'soporte',
    items: readonly EventoFila[],
    consulta: Record<string, string> = {},
  ) {
    const api = {
      listEventos: vi.fn(async () => ({ items, pagination: { nextCursor: null } })),
      listOrganizaciones: vi.fn(async () => ({ items: [], pagination: { nextCursor: null } })),
      updateIntervalo: vi.fn(async () => undefined),
    };
    const confirm = vi.fn(async () => false);
    TestBed.configureTestingModule({
      imports: [EventosPage],
      providers: [
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { queryParamMap: convertToParamMap(consulta) } },
        },
        { provide: PlataformaApi, useValue: api },
        { provide: ConfirmacionService, useValue: { confirm } },
        { provide: SesionService, useValue: { usuario: signal({ rolPlataforma }) } },
      ],
    });
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const fixture = TestBed.createComponent(EventosPage);
    fixture.detectChanges();
    await flush();
    fixture.detectChanges();
    return { fixture, html: fixture.nativeElement as HTMLElement, api, confirm };
  }

  const getAcciones = (html: HTMLElement) => [
    ...html.querySelectorAll<HTMLButtonElement>('.pnl-acciones__panel button'),
  ];

  it('cada fila: un botón a la vista, el menú y el tipo con su nombre', async () => {
    const { html, confirm } = await render('admin', [buildFila({ tipo: 'prueba' })]);
    expect(html.textContent).toContain('Prueba');
    expect(html.textContent).not.toContain('prueba');
    const visibles = [...html.querySelectorAll('px-tarjeta > * button, px-tarjeta button')].filter(
      (b) => !b.closest('pnl-menu-acciones'),
    );
    expect(new Set(visibles.map((b) => b.textContent?.trim()))).toEqual(new Set(['Costo de red']));
    expect(getAcciones(html).map((b) => b.textContent?.trim())).toEqual([
      'Cambiar el intervalo',
      'Descargar fotos para redes',
    ]);
    getAcciones(html)[1]?.click();
    expect(confirm).toHaveBeenCalledOnce();
  });

  it('quien no puede escribir no ve el menú', async () => {
    const { html } = await render('soporte', [buildFila({})]);
    expect(html.querySelector('pnl-menu-acciones')).toBeNull();
    expect(html.textContent).toContain('Costo de red');
  });

  it('se puede volver al intervalo de la plataforma', async () => {
    const { fixture, html, api } = await render('admin', [buildFila({ intervaloAnclajeMin: 5 })]);
    getAcciones(html)[0]?.click();
    fixture.detectChanges();
    const select = html.querySelector('form select') as HTMLSelectElement;
    expect(select.value).toBe('5');
    select.value = '';
    select.dispatchEvent(new Event('change'));
    html.querySelector('form')?.dispatchEvent(new Event('submit'));
    await flush();
    expect(api.updateIntervalo).toHaveBeenCalledWith('e1', null, '');
  });

  it('lee los filtros de la URL, enlaza a la ficha y busca desde la segunda letra (HU-M516)', async () => {
    const { fixture, html, api } = await render('soporte', [buildFila({})], { estado: 'en_curso' });
    expect(api.listEventos).toHaveBeenLastCalledWith(
      expect.objectContaining({ estado: 'en_curso', cursor: null }),
    );
    expect(html.querySelector('px-tarjeta a')?.getAttribute('href')).toBe('/eventos/e1');
    vi.useFakeTimers();
    try {
      const buscador = html.querySelector('input[aria-label="Buscar"]') as HTMLInputElement;
      for (const texto of ['f', 'fe']) {
        buscador.value = texto;
        buscador.dispatchEvent(new Event('input'));
        await vi.advanceTimersByTimeAsync(400);
      }
    } finally {
      vi.useRealTimers();
    }
    fixture.detectChanges();
    expect(api.listEventos).toHaveBeenCalledTimes(2);
    expect(api.listEventos).toHaveBeenLastCalledWith(
      expect.objectContaining({ q: 'fe', estado: 'en_curso' }),
    );
  });

  it('al recargar, la lista sigue a la vista: no se pierden el foco ni el menú abierto', async () => {
    const { fixture, html, api } = await render('admin', [buildFila({})]);
    const fila = html.querySelector('px-tarjeta');
    let answer: (pagina: unknown) => void = () => undefined;
    api.listEventos.mockReturnValueOnce(
      new Promise((resolve) => (answer = resolve as typeof answer)) as never,
    );
    const recarga = (fixture.componentInstance as unknown as { load(): Promise<void> }).load();
    fixture.detectChanges();
    expect(html.querySelector('px-tarjeta')).toBe(fila);
    answer({ items: [buildFila({ intervaloAnclajeMin: 5 })], pagination: { nextCursor: null } });
    await recarga;
    fixture.detectChanges();
    expect(html.querySelector('px-tarjeta')).toBe(fila);
    expect(html.textContent).toContain('Anclaje cada 5 min');
  });
});
