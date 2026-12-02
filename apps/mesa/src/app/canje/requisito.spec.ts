import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { EnVivoService } from '@pasitos/web-core';
import { MesaApi, type PremioMesa } from '../mesa-api.service';
import { CobroPage } from './cobro.page';
import { NuevoCanjePage } from './nuevo-canje.page';

const PREMIO: PremioMesa = {
  id: 'p1',
  nombre: 'Botella',
  descripcion: null,
  imagenUrl: null,
  puntos: 20,
  disponible: 5,
  pocos: false,
  fueraDeHorario: null,
  maxPorPersona: null,
  grupo: null,
  pideReto: 'Pide un reto de Marca Tres',
};

/** Un canal en vivo de mentira: guarda los oyentes para disparar avisos a mano. */
function createCanal() {
  const oyentes = new Map<string, (aviso: { datos: unknown }) => void>();
  return {
    oyentes,
    servicio: {
      connect: () => ({
        on: (tipo: string, oyente: (aviso: { datos: unknown }) => void) => {
          oyentes.set(tipo, oyente);
        },
      }),
    },
  };
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('La mesa y el premio que pide un reto (HU-M117)', () => {
  let canal: ReturnType<typeof createCanal>;

  beforeEach(async () => {
    canal = createCanal();
    await TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: EnVivoService, useValue: canal.servicio },
        {
          provide: MesaApi,
          useValue: {
            getCatalogo: async () => [PREMIO],
            getCobro: async () => ({
              id: 'c1',
              estado: 'pendiente',
              items: [],
              total: 20,
              expiraAt: new Date(Date.now() + 120_000).toISOString(),
            }),
          },
        },
      ],
    }).compileComponents();
  });

  it('el catálogo muestra el chip y el + sigue habilitado (la mesa no sabe quién escanea)', async () => {
    const fixture = TestBed.createComponent(NuevoCanjePage);
    fixture.detectChanges();
    await flush();
    fixture.detectChanges();
    const html = fixture.nativeElement as HTMLElement;
    expect(html.querySelector('[data-testid="pide-reto"]')?.textContent?.trim()).toBe(
      'Pide un reto de Marca Tres',
    );
    // El último «Agregar Botella» es el + (el primero es la tarjeta entera).
    const mas = [...html.querySelectorAll('button[aria-label="Agregar Botella"]')].at(-1);
    expect(mas).toBeDefined();
    expect((mas as HTMLButtonElement).disabled).toBe(false);
    expect(mas?.getAttribute('aria-disabled')).not.toBe('true');
  });

  it('si el celular no confirma por falta de un reto, la mesa muestra el motivo', async () => {
    const fixture = TestBed.createComponent(CobroPage);
    fixture.componentRef.setInput('id', 'c1');
    fixture.detectChanges();
    await flush();
    fixture.detectChanges();
    const html = fixture.nativeElement as HTMLElement;
    expect(html.querySelector('[data-testid="rechazo"]')).toBeNull();

    // Un aviso de otro cobro no cambia nada.
    canal.oyentes.get('canje.rechazado')?.({ datos: { canjeId: 'otro', detail: 'x' } });
    fixture.detectChanges();
    expect(html.querySelector('[data-testid="rechazo"]')).toBeNull();

    canal.oyentes.get('canje.rechazado')?.({
      datos: { canjeId: 'c1', detail: 'Para canjear Botella, completa un reto de Marca Tres.' },
    });
    fixture.detectChanges();
    expect(html.querySelector('[data-testid="rechazo"]')?.textContent).toContain(
      'Para canjear Botella, completa un reto de Marca Tres.',
    );
  });
});
