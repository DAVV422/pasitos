import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { EventoActualService } from './evento.layout';
import { EventosApi, type RetoPanel } from './eventos-api.service';
import { GruposApi } from './grupos-api.service';
import { PersonasApi } from './personas-api.service';
import { RetosPage } from './retos.page';

function buildReto(id: string, nombre: string, cambios: Partial<RetoPanel> = {}): RetoPanel {
  return {
    id,
    numero: 1,
    nombre,
    descripcion: null,
    tipo: 'charla',
    modoQr: 'por_tiempo',
    rotacionSegundos: 30,
    puntos: 10,
    topeTotal: 100,
    vecesPorPersona: 1,
    lugarId: null,
    disponibleDesde: null,
    disponibleHasta: null,
    sponsorId: null,
    grupoId: null,
    estado: 'activo',
    entregados: 0,
    registradoEnStellar: false,
    ...cambios,
  } as RetoPanel;
}

describe('Rutas en el panel (HU-M404)', () => {
  let retos: RetoPanel[];
  const createReto = vi.fn();
  const updateReto = vi.fn();

  beforeEach(async () => {
    retos = [buildReto('r1', 'Bienvenida'), buildReto('r2', 'Charla')];
    createReto.mockReset().mockImplementation(async (_: string, datos: Partial<RetoPanel>) => {
      const creado = buildReto(`n${String(retos.length)}`, String(datos.nombre), {
        ...datos,
        estado: (datos as { activo?: boolean }).activo ? 'activo' : 'desactivado',
        nuncaActivado: true,
      });
      retos = [...retos, creado];
      return creado;
    });
    updateReto.mockReset().mockResolvedValue({});
    await TestBed.configureTestingModule({
      imports: [RetosPage],
      providers: [
        provideRouter([]),
        {
          provide: EventosApi,
          useValue: {
            listRetos: async () => retos,
            listContenido: async () => [],
            listMiembros: async () => [],
            createReto,
            updateReto,
            setRetoActivo: vi.fn(async () => ({})),
          },
        },
        { provide: GruposApi, useValue: { list: async () => [] } },
        { provide: PersonasApi, useValue: { list: async () => [] } },
        {
          provide: EventoActualService,
          useValue: {
            refreshUso: async () => undefined,
            evento: signal({
              id: 'e1',
              estado: 'en_curso',
              miRol: 'dueno',
              nombrePuntos: 'puntos',
            }),
          },
        },
      ],
    }).compileComponents();
  });

  const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

  async function render() {
    const fixture = TestBed.createComponent(RetosPage);
    const html = fixture.nativeElement as HTMLElement;
    const settle = async () => {
      fixture.detectChanges();
      await flush();
      fixture.detectChanges();
    };
    await settle();
    const boton = async (texto: string) => {
      const b = [...html.querySelectorAll('button')].find((x) => x.textContent?.trim() === texto);
      if (!b) throw new Error(`No está el botón ${texto}`);
      b.click();
      await settle();
    };
    const elegir = async (selector: string, valor: string) => {
      const control = html.querySelector<HTMLSelectElement>(selector);
      if (!control) throw new Error(`No está ${selector}`);
      control.value = valor;
      control.dispatchEvent(new Event(control.tagName === 'SELECT' ? 'change' : 'input'));
      await settle();
    };
    const guardar = async () => {
      html.querySelector('form')?.dispatchEvent(new Event('submit'));
      await settle();
      await settle();
    };
    const tipoRuta = async () => {
      const opcion = [...html.querySelectorAll('label')].find(
        (l) => l.querySelector('input[name="tipo"]') && l.textContent?.includes('Ruta'),
      );
      if (!opcion) throw new Error('No está el tipo');
      opcion.querySelector('input')?.click();
      await settle();
    };
    const nombre = async (valor: string) => {
      const campo = [...html.querySelectorAll('px-campo')].find((c) =>
        c.textContent?.trim().startsWith('Nombre'),
      );
      const control = campo?.querySelector('input');
      if (!control) throw new Error('No está el nombre');
      control.value = valor;
      control.dispatchEvent(new Event('input'));
      await settle();
    };
    return { html, boton, elegir, guardar, tipoRuta, nombre, settle };
  }

  it('todo reto nace inactivo y lo avisa, con «Activar ahora»', async () => {
    const p = await render();
    await p.boton('Nuevo reto');
    expect(p.html.querySelector<HTMLInputElement>('[data-testid="reto-activo"]')?.checked).toBe(
      false,
    );
    expect(p.html.querySelector('[data-testid="reto-oculto"]')).toBeNull();
    await p.nombre('Trivia');
    await p.guardar();
    expect(createReto).toHaveBeenCalledWith('e1', expect.objectContaining({ activo: false }));
    const aviso = p.html.querySelector('[data-testid="creado-inactivo"]');
    expect(aviso?.textContent).toContain('inactivo');
    expect(aviso?.querySelector('button')?.textContent?.trim()).toBe('Activar ahora');
  });

  it('arma una ruta con un reto que existe y uno nuevo oculto, sin perder lo escrito', async () => {
    const p = await render();
    await p.boton('Nuevo reto');
    await p.tipoRuta();
    await p.nombre('Búsqueda del tesoro');
    await p.elegir('[data-testid="agregar-reto"]', 'r1');
    await p.boton('Crear un reto para esta ruta');

    // El reto nuevo: no puede ser ruta, no se activa aparte y se puede ocultar.
    expect(p.html.querySelector('[data-testid="para-la-ruta"]')).not.toBeNull();
    expect(p.html.querySelector('[data-testid="reto-activo"]')).toBeNull();
    p.html.querySelector<HTMLInputElement>('[data-testid="reto-oculto"]')?.click();
    await p.nombre('Primera pista');
    await p.guardar();
    expect(createReto).toHaveBeenLastCalledWith(
      'e1',
      expect.objectContaining({ nombre: 'Primera pista', oculto: true, activo: false }),
    );

    // De vuelta en la ruta, con los dos.
    const lista = p.html.querySelector('[data-testid="retos-de-la-ruta"]');
    expect(lista?.textContent).toContain('1. Bienvenida');
    expect(lista?.textContent).toContain('2. Primera pista');
    p.html.querySelector<HTMLInputElement>('[data-testid="en-orden"]')?.click();
    await p.settle();
    await p.guardar();
    expect(createReto).toHaveBeenLastCalledWith(
      'e1',
      expect.objectContaining({
        nombre: 'Búsqueda del tesoro',
        tipo: 'ruta',
        config: expect.objectContaining({
          regla: 'seleccion',
          enOrden: true,
          minimo: null,
          retos: [
            { retoId: 'r1', obligatorio: false },
            { retoId: 'n2', obligatorio: false },
          ],
        }),
      }),
    );
  });
});
