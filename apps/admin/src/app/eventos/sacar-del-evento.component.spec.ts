import { TestBed } from '@angular/core/testing';
import { AlertasApi, type CanjeDeLaPersona, type RetoCumplido } from './alertas-api.service';
import { PuertaApi } from './puerta-api.service';
import { SacarDelEventoComponent } from './sacar-del-evento.component';

function reto(n: number, puntos: number, anulado = false): RetoCumplido {
  return {
    movimientoId: `mov-${String(n)}`,
    reto: { id: `reto-${String(n)}`, nombre: `Reto ${String(n)}` },
    lugar: 'Stand Uno',
    at: '2026-11-22T19:32:00.000Z',
    como: 'qr',
    puntos,
    enAlerta: false,
    anulado: anulado ? { at: '2026-11-22T19:40:00.000Z', por: 'Carla C.', descontados: 0 } : null,
  };
}

const CANJE: CanjeDeLaPersona = {
  id: 'cj-1',
  comprobante: 'C-0031',
  premios: [{ nombre: 'Botella', cantidad: 1 }],
  puntos: 40,
  at: '2026-11-22T19:35:00.000Z',
  estado: 'confirmado',
};

describe('SacarDelEventoComponent (HU-M204)', () => {
  const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

  async function render(saldo: number) {
    const puerta = {
      getFicha: vi.fn(async () => ({ saldo })),
      sacar: vi.fn(async () => ({
        asistenteId: 'as-1',
        retosAnulados: 2,
        descontados: 20,
        faltaron: 40,
        cobrosCancelados: 0,
        saldo: 0,
      })),
    };
    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({
      imports: [SacarDelEventoComponent],
      providers: [
        {
          provide: AlertasApi,
          useValue: {
            listRetosCumplidos: vi.fn(async () => [reto(1, 20), reto(2, 40), reto(3, 10, true)]),
            listCanjes: vi.fn(async () => [CANJE]),
          },
        },
        { provide: PuertaApi, useValue: puerta },
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(SacarDelEventoComponent);
    fixture.componentRef.setInput('eventoId', 'ev-1');
    fixture.componentRef.setInput('persona', {
      id: 'as-1',
      nombre: 'Ana Pérez',
      alerta: { id: 'al-1', tipo: 'A5', at: '2026-11-22T19:32:00.000Z' },
    });
    fixture.detectChanges();
    await flush();
    fixture.detectChanges();
    return { fixture, html: document.body, puerta };
  }

  it('la casilla de anular sus retos viene sin marcar y cuenta solo los no anulados', async () => {
    const { html } = await render(100);
    const casilla = html.querySelector<HTMLInputElement>('[data-testid="anular-retos"]');
    expect(casilla?.checked).toBe(false);
    expect(casilla?.parentElement?.textContent).toContain('sus 2 retos');
    expect(casilla?.parentElement?.textContent).toContain('60 pts');
    const motivo = html.querySelector<HTMLInputElement>(
      '[data-testid="sacar-del-evento"] input:not([type])',
    );
    expect(motivo?.value).toMatch(/^Alerta A5 del /);
  });

  it('saldo insuficiente: al marcar la casilla avisa que queda en 0 y muestra sus canjes', async () => {
    const { fixture, html, puerta } = await render(20);
    expect(html.querySelector('[data-testid="aviso-saldo"]')).toBeNull();
    html.querySelector<HTMLInputElement>('[data-testid="anular-retos"]')?.click();
    fixture.detectChanges();
    const aviso = html.querySelector('[data-testid="aviso-saldo"]')?.textContent ?? '';
    expect(aviso).toContain('Tiene 20 pts: su saldo quedará en 0.');
    expect(aviso).toContain('Botella (40 pts)');

    const boton = [...html.querySelectorAll('button')].find((b) =>
      b.textContent?.includes('Sacar del evento'),
    );
    boton?.click();
    await flush();
    expect(puerta.sacar).toHaveBeenCalledWith(
      'ev-1',
      'as-1',
      expect.objectContaining({ anularRetos: true, alertaId: 'al-1' }),
      expect.any(String),
    );
  });
});
