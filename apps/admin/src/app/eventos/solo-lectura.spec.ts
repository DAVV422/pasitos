import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { RolContexto } from '@pasitos/dominio';
import { ConfiguracionPage } from './configuracion.page';
import { EquipoPage } from './equipo.page';
import { EventoActualService } from './evento.layout';
import { EventosApi } from './eventos-api.service';
import { GruposApi } from './grupos-api.service';
import { InvitadosPage } from './invitados.page';

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

/** Las pantallas que Pasitos abre para mirar y al equipo le sirven para cambiar (HU-M516). */
describe('Modo lectura de Pasitos en el panel (HU-M516)', () => {
  const api = {
    searchAsistentes: vi.fn(async () => ({
      items: [
        {
          id: 'a1',
          codigo: 'A-0001',
          nombre: 'Rita Prueba',
          email: 'r***@example.com',
          celular: '•••• 4567',
          estado: 'registrado',
          emailEstado: 'enviado',
          origen: 'lista',
          grupos: [],
          invitacion: null,
        },
      ],
      pagination: { nextCursor: null },
    })),
    countAsistentes: vi.fn(async () => ({ total: 1, presentes: 0 })),
    estimateEnvio: vi.fn(async () => ({ pendientes: 0 })),
    listMiembros: vi.fn(async () => []),
    listPantallas: vi.fn(async () => []),
    listMesas: vi.fn(async () => []),
    listSponsors: vi.fn(async () => []),
    listContenido: vi.fn(async () => []),
  };

  async function render<T>(pagina: new () => T, miRol: RolContexto) {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: EventosApi, useValue: api },
        { provide: GruposApi, useValue: { list: vi.fn(async () => []) } },
        {
          provide: EventoActualService,
          useValue: {
            evento: signal({
              id: 'e1',
              nombre: 'Feria',
              estado: 'en_curso',
              inicioAt: '2026-12-05T14:00:00Z',
              finAt: '2026-12-05T22:00:00Z',
              nombrePuntos: 'puntos',
              seccionesPublicas: [],
              ubicacion: {},
              imagenes: {},
              miRol,
            }),
          },
        },
      ],
    });
    const fixture = TestBed.createComponent(pagina);
    fixture.detectChanges();
    await flush();
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }
  const getBotones = (html: HTMLElement) =>
    [...html.querySelectorAll('button')].map((b) => b.textContent?.trim());

  beforeEach(() => vi.clearAllMocks());

  it('Invitados: la lista, sin agregar, enviar ni exportar', async () => {
    const html = await render(InvitadosPage, 'pasitos');
    expect(html.textContent).toContain('1 en la lista');
    expect(html.querySelector('pnl-menu-acciones')).toBeNull();
    expect(getBotones(html)).not.toContain('Agregar invitado');
    // Esa ruta está cerrada para Pasitos: pedirla dejaría la pantalla en error.
    expect(api.estimateEnvio).not.toHaveBeenCalled();
    expect(getBotones(await render(InvitadosPage, 'dueno'))).toContain('Agregar invitado');
  });

  it('Configuración: los datos se ven y no se pueden cambiar', async () => {
    const html = await render(ConfiguracionPage, 'pasitos');
    const nombre = html.querySelector('input') as HTMLInputElement;
    expect(nombre.value).toBe('Feria');
    expect(nombre.matches(':disabled')).toBe(true);
    const deDueno = await render(ConfiguracionPage, 'dueno');
    expect(deDueno.querySelector('input')?.matches(':disabled')).toBe(false);
  });

  it('Equipo: sin invitar', async () => {
    expect(getBotones(await render(EquipoPage, 'pasitos'))).not.toContain('Invitar');
    expect(getBotones(await render(EquipoPage, 'coorganizador'))).toContain('Invitar');
  });
});
