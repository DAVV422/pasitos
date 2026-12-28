import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import {
  AlertasApi,
  type AlertaPanel,
  type CanjeDeLaPersona,
  type RetoCumplido,
} from './alertas-api.service';
import { EraTrampaComponent } from './era-trampa.component';
import { PuertaApi } from './puerta-api.service';

const ALERTA: AlertaPanel = {
  id: 'al-1',
  tipo: 'A5',
  estado: 'abierta',
  prioridad: 'normal',
  at: '2026-11-22T19:32:00.000Z',
  asistente: { id: 'as-1', nombre: 'Ana Pérez', codigo: 'A-0042' },
  frase: 'Ana Pérez escaneó 3 veces en 8 s en Stand Uno, Stand Dos y Stand Uno',
  modelo: null,
  atendidaPor: null,
  resolucion: null,
};

function reto(n: number, extra: Partial<RetoCumplido> = {}): RetoCumplido {
  return {
    movimientoId: `mov-${String(n)}`,
    reto: { id: `reto-${String(n)}`, nombre: `Reto ${String(n)}` },
    lugar: 'Stand Uno',
    at: '2026-11-22T19:32:00.000Z',
    como: 'qr',
    puntos: 30,
    enAlerta: false,
    anulado: null,
    ...extra,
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

describe('EraTrampaComponent (HU-M203)', () => {
  const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

  async function render(opciones: {
    retos?: () => Promise<readonly RetoCumplido[]>;
    saldo?: number;
    canjes?: readonly CanjeDeLaPersona[];
  }) {
    const api = {
      listRetosCumplidos: vi.fn(opciones.retos ?? (async () => [])),
      listCanjes: vi.fn(async () => opciones.canjes ?? []),
      cancelReto: vi.fn(async () => ({
        movimientoId: 'mov-1',
        descontados: 10,
        faltaron: 20,
        saldo: 0,
      })),
      resolve: vi.fn(async () => ({})),
    };
    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({
      imports: [EraTrampaComponent],
      providers: [
        provideRouter([]),
        { provide: AlertasApi, useValue: api },
        {
          provide: PuertaApi,
          useValue: { getFicha: vi.fn(async () => ({ saldo: opciones.saldo ?? 120 })) },
        },
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(EraTrampaComponent);
    fixture.componentRef.setInput('eventoId', 'ev-1');
    fixture.componentRef.setInput('alerta', ALERTA);
    fixture.detectChanges();
    await flush();
    fixture.detectChanges();
    return { fixture, html: fixture.nativeElement as HTMLElement, api };
  }

  it('cargando mientras llegan los retos', async () => {
    const { html } = await render({ retos: () => new Promise(() => undefined) });
    expect(html.querySelector('px-estado[tipo="cargando"]')).not.toBeNull();
  });

  it('vacío: no cumplió ningún reto', async () => {
    const { html } = await render({});
    expect(html.textContent).toContain('No cumplió ningún reto.');
    expect(html.querySelector('[data-testid="saldo"]')?.textContent).toContain('120 pts');
  });

  it('error: muestra el mensaje', async () => {
    const { html } = await render({
      retos: async () => {
        throw new Error('sin red');
      },
    });
    expect(html.querySelector('px-aviso')).not.toBeNull();
  });

  it('listo: el chip En la alerta, los anulados atenuados y los canjes', async () => {
    const { html } = await render({
      retos: async () => [
        reto(1, { enAlerta: true }),
        reto(2, {
          anulado: { at: '2026-11-22T19:40:00.000Z', por: 'Diego C.', descontados: 10 },
        }),
      ],
      canjes: [CANJE],
    });
    const filas = html.querySelectorAll('[data-testid="reto-cumplido"]');
    expect(filas).toHaveLength(2);
    expect(filas[0]?.textContent).toContain('En la alerta');
    expect(filas[0]?.querySelector('button')?.textContent?.trim()).toBe('Anular');
    expect(filas[1]?.querySelector('button')).toBeNull();
    expect(filas[1]?.querySelector('[data-testid="anulado"]')?.textContent).toContain(
      'se descontaron 10 de 30 pts',
    );
    expect(html.querySelector('[data-testid="canjes"]')?.textContent).toContain('C-0031');
  });

  it('saldo insuficiente: avisa, muestra los canjes y el botón deja el saldo en 0', async () => {
    const { fixture, html, api } = await render({
      retos: async () => [reto(1)],
      saldo: 10,
      canjes: [CANJE],
    });
    html.querySelector<HTMLButtonElement>('[data-testid="reto-cumplido"] button')?.click();
    fixture.detectChanges();
    expect(html.querySelector('[data-testid="texto-anular"]')?.textContent).toContain(
      'Ana pierde 30 pts',
    );
    expect(html.querySelector('[data-testid="aviso-parcial"]')?.textContent).toContain(
      'Ana tiene 10 pts y este reto dio 30. Se descontarán 10 y su saldo quedará en 0.',
    );
    expect(html.querySelector('[data-testid="canjes-parcial"]')?.textContent).toContain('Botella');
    const botones = [...html.querySelectorAll('pnl-dialogo button')].map((b) =>
      b.textContent?.trim(),
    );
    expect(botones).toContain('Anular y dejar el saldo en 0');

    const componente = fixture.componentInstance as unknown as { anular(): Promise<void> };
    await componente.anular();
    expect(api.cancelReto).toHaveBeenCalledWith(
      'mov-1',
      { motivo: expect.stringMatching(/^Alerta A5 del /) as string, alertaId: 'al-1' },
      expect.any(String),
    );
    fixture.detectChanges();
    expect(html.querySelector('textarea')?.value).toBe('Se anuló 1 reto (10 pts).');
  });

  it('HU-M406: si ganó una ruta con ese reto, la casilla sin marcar anula también la ruta', async () => {
    const { fixture, html, api } = await render({
      retos: async () => [reto(1, { rutas: ['Ruta sponsor'] })],
    });
    const abrir = [...html.querySelectorAll('button')].find(
      (b) => b.textContent?.trim() === 'Anular',
    );
    abrir?.click();
    fixture.detectChanges();
    expect(html.querySelector('[data-testid="rutas-dependientes"]')?.textContent).toContain(
      'Ana ganó «Ruta sponsor» con este reto.',
    );
    const casilla = html.querySelector<HTMLInputElement>('[data-testid="anular-ruta"]');
    expect(casilla?.checked).toBe(false);
    casilla?.click();
    fixture.detectChanges();
    const dialogo = html.querySelector('pnl-dialogo[titulo="Anular el reto"]');
    [...(dialogo?.querySelectorAll('button') ?? [])]
      .find((b) => b.textContent?.trim() === 'Anular')
      ?.click();
    await flush();
    expect(api.cancelReto).toHaveBeenCalledWith(
      'mov-1',
      expect.objectContaining({ anularRuta: true }),
      expect.any(String),
    );
  });
});
