import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ContenidoPage } from './contenido.page';
import { EventoActualService } from './evento.layout';
import { EventosApi, type FilaContenido } from './eventos-api.service';
import { PersonasApi } from './personas-api.service';

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

const FILAS: readonly FilaContenido[] = [
  { id: 'u', nombre: 'Universidad Ejemplo', relacion: 'apoyo', etiqueta: 'Sede del evento' },
  { id: 'm1', nombre: 'Marca Uno', relacion: 'sponsor', etiqueta: null },
  { id: 'r', nombre: 'Red Ficticia', relacion: 'aliado', etiqueta: null },
  { id: 'm2', nombre: 'Marca Dos', relacion: 'sponsor', etiqueta: null },
];

describe('Organizaciones en el panel (HU-M422)', () => {
  const api = {
    listContenido: vi.fn(async (_: string, recurso: string) =>
      recurso === 'sponsors' ? FILAS : [],
    ),
    reorderContenido: vi.fn(async (_evento: string, _recurso: string, ids: readonly string[]) =>
      ids.map((id) => FILAS.find((f) => f.id === id)!),
    ),
    createContenido: vi.fn(async () => ({ id: 'nueva' })),
  };

  async function render() {
    vi.clearAllMocks();
    TestBed.configureTestingModule({
      providers: [
        { provide: EventosApi, useValue: api },
        { provide: PersonasApi, useValue: { list: async () => [] } },
        {
          provide: EventoActualService,
          useValue: { evento: signal({ id: 'e1', miRol: 'dueno', estado: 'borrador' }) },
        },
      ],
    });
    const fixture = TestBed.createComponent(ContenidoPage);
    fixture.componentRef.setInput('recurso', 'sponsors');
    const update = async () => {
      fixture.detectChanges();
      await flush();
      fixture.detectChanges();
    };
    await update();
    return { html: fixture.nativeElement as HTMLElement, update };
  }

  const flecha = (html: HTMLElement, etiqueta: string) =>
    html.querySelector<HTMLButtonElement>(`button[aria-label="${etiqueta}"]`)!;

  it('agrupa por relación, en el orden de la tabla, con su etiqueta', async () => {
    const { html } = await render();
    expect(
      [...html.querySelectorAll('[data-testid="grupo-relacion"]')].map((h) =>
        h.textContent?.trim(),
      ),
    ).toEqual(['Sponsors', 'Aliados', 'Con el apoyo de']);
    expect([...html.querySelectorAll('px-tarjeta b')].map((b) => b.textContent)).toEqual([
      'Marca Uno',
      'Marca Dos',
      'Red Ficticia',
      'Universidad Ejemplo',
    ]);
    expect(html.textContent).toContain('Sede del evento');
  });

  it('las flechas ordenan solo dentro del grupo y mandan todas', async () => {
    const { html, update } = await render();
    expect(flecha(html, 'Subir Marca Uno').disabled).toBe(true);
    expect(flecha(html, 'Bajar Marca Dos').disabled).toBe(true);
    expect(flecha(html, 'Subir Red Ficticia').disabled).toBe(true);
    expect(flecha(html, 'Bajar Red Ficticia').disabled).toBe(true);
    flecha(html, 'Bajar Marca Uno').click();
    await update();
    expect(api.reorderContenido).toHaveBeenCalledWith('e1', 'sponsors', ['m2', 'm1', 'r', 'u']);
  });

  it('una nueva empieza como sponsor y se puede elegir otra relación', async () => {
    const { html, update } = await render();
    [...html.querySelectorAll('button')]
      .find((b) => b.textContent?.trim() === 'Agregar organización')!
      .click();
    await update();
    const relacion = html.querySelector<HTMLSelectElement>('[data-testid="relacion"]')!;
    expect(relacion.value).toBe('sponsor');
    relacion.value = 'aliado';
    relacion.dispatchEvent(new Event('change'));
    await update();
    html.querySelector('form')!.dispatchEvent(new Event('submit'));
    await update();
    expect(api.createContenido).toHaveBeenCalledWith(
      'e1',
      'sponsors',
      expect.objectContaining({ relacion: 'aliado', etiqueta: '' }),
    );
  });
});
