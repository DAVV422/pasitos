import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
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

  async function render(rolPlataforma: 'admin' | 'soporte', items: readonly EventoFila[]) {
    const api = {
      listEventos: vi.fn(async () => ({ items, pagination: { nextCursor: null } })),
      updateIntervalo: vi.fn(async () => undefined),
    };
    const confirm = vi.fn(async () => false);
    TestBed.configureTestingModule({
      imports: [EventosPage],
      providers: [
        { provide: PlataformaApi, useValue: api },
        { provide: ConfirmacionService, useValue: { confirm } },
        { provide: SesionService, useValue: { usuario: signal({ rolPlataforma }) } },
      ],
    });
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
    const select = html.querySelector('select') as HTMLSelectElement;
    expect(select.value).toBe('5');
    select.value = '';
    select.dispatchEvent(new Event('change'));
    html.querySelector('form')?.dispatchEvent(new Event('submit'));
    await flush();
    expect(api.updateIntervalo).toHaveBeenCalledWith('e1', null, '');
  });
});
