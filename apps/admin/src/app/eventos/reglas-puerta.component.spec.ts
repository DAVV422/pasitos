import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { AvisosService, ConfirmacionService } from '@pasitos/panel';
import { EventoActualService } from './evento.layout';
import { EventosApi } from './eventos-api.service';
import { ReglasPuertaComponent } from './reglas-puerta.component';

describe('ReglasPuertaComponent: el PIN para cambiar de reto (T-M202)', () => {
  const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

  async function render(confirma: boolean) {
    const confirmacion = { confirm: vi.fn(async () => confirma) };
    const api = {
      listMiembros: vi.fn(async () => []),
      updateEvento: vi.fn(async (_id: string, cambios: object) => ({
        id: 'ev-1',
        estado: 'borrador',
        contadores: { registrosPuerta: 0 },
        reglas: { topeAjuste: 100, ...cambios },
      })),
    };
    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({
      imports: [ReglasPuertaComponent],
      providers: [
        { provide: EventosApi, useValue: api },
        { provide: ConfirmacionService, useValue: confirmacion },
        { provide: AvisosService, useValue: { ok: vi.fn() } },
        {
          provide: EventoActualService,
          useValue: {
            evento: signal({
              id: 'ev-1',
              estado: 'borrador',
              contadores: { registrosPuerta: 0 },
              reglas: { pinCambioReto: true, topeAjuste: 100 },
            }),
            set: vi.fn(),
          },
        },
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(ReglasPuertaComponent);
    fixture.detectChanges();
    await flush();
    const html = fixture.nativeElement as HTMLElement;
    const casilla = html.querySelector('[data-testid="pin-cambio-reto"]') as HTMLInputElement;
    return { fixture, html, casilla, confirmacion, api };
  }

  async function toggle(casilla: HTMLInputElement) {
    casilla.click();
    await flush();
  }

  it('por defecto pide el PIN', async () => {
    const { casilla } = await render(true);
    expect(casilla.checked).toBe(true);
  });

  it('desmarcar muestra la advertencia; Mantener el PIN la deja marcada', async () => {
    const { casilla, confirmacion } = await render(false);
    await toggle(casilla);
    expect(confirmacion.confirm).toHaveBeenCalledWith(
      expect.objectContaining({
        texto: expect.stringContaining('Sin PIN, cualquier persona que toque la pantalla'),
        aceptar: 'Quitar el PIN',
        cancelar: 'Mantener el PIN',
      }),
    );
    expect(casilla.checked).toBe(true);
  });

  it('Quitar el PIN la desmarca y se guarda; volver a marcarla no pide confirmación', async () => {
    const { fixture, html, casilla, confirmacion, api } = await render(true);
    await toggle(casilla);
    expect(casilla.checked).toBe(false);
    (html.querySelector('form') as HTMLFormElement).dispatchEvent(new Event('submit'));
    await flush();
    expect(api.updateEvento).toHaveBeenCalledWith(
      'ev-1',
      expect.objectContaining({ pinCambioReto: false }),
    );
    fixture.detectChanges();
    await toggle(casilla);
    expect(confirmacion.confirm).toHaveBeenCalledTimes(1);
    expect(casilla.checked).toBe(true);
  });
});
