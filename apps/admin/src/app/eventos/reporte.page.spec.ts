import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { toReporteConSecciones, type DatosReporte, type ReportePanel } from '@pasitos/dominio';
import {
  conCambios,
  datosPequenoV1,
  datosPilotoV1,
  datosPilotoV2,
  stellarPiloto,
} from '@pasitos/dominio/testing';
import { AvisosService, ConfirmacionService } from '@pasitos/panel';
import { PlanApi } from '../plan/plan-api.service';
import { EventoActualService } from './evento.layout';
import { ReportePage } from './reporte.page';
import { ReportesApi } from './reportes-api.service';

function buildPanel(
  datos: DatosReporte = datosPilotoV1,
  cambios: Partial<ReportePanel> = {},
): ReportePanel {
  return {
    datos,
    stellar: stellarPiloto,
    publico: false,
    enlacePublico: null,
    compartible: true,
    modulosFaltantes: [],
    plazos: [],
    seccionesPublicas: null,
    vistaPasitos: false,
    desbloqueo: null,
    ...cambios,
  };
}

describe('ReportePage (T-M101)', () => {
  const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

  async function render(opciones: {
    rol?: 'dueno' | 'coorganizador' | 'financiador';
    get?: () => Promise<ReportePanel>;
    getTramo?: ReturnType<typeof vi.fn>;
    regenerate?: ReturnType<typeof vi.fn>;
  }) {
    const share = vi.fn(async () => buildPanel());
    const unlock = vi.fn(async () => undefined);
    const listSponsors = vi.fn(async () => []);
    const sendPedido = vi.fn(async () => undefined);
    const confirmacion = {
      confirm: vi.fn(async () => true),
      askMotivo: vi.fn(async () => 'Lo necesitamos para nuestro sponsor'),
    };
    const get = opciones.get ?? vi.fn(async () => buildPanel());
    const getTramo =
      opciones.getTramo ??
      vi.fn(async () =>
        conCambios(datosPilotoV1, {
          tramo: {
            desde: '2026-11-22T14:00:00.000Z',
            hasta: '2026-11-22T16:00:00.000Z',
          },
          participacion: { participaciones: 12 },
        }),
      );
    const regenerate = opciones.regenerate ?? vi.fn(async () => buildPanel());

    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({
      imports: [ReportePage],
      providers: [
        provideRouter([]),
        {
          provide: ReportesApi,
          useValue: {
            get,
            getTramo,
            regenerate,
            download: vi.fn(),
            share,
            unlock,
            listSponsors,
          },
        },
        {
          provide: EventoActualService,
          useValue: {
            evento: signal({
              id: 'ev-1',
              slug: 'feria-dia-2',
              organizacionId: 'org-1',
              estado: 'cerrado',
              miRol: opciones.rol ?? 'dueno',
            }),
          },
        },
        {
          provide: AvisosService,
          useValue: { ok: vi.fn(), error: vi.fn() },
        },
        { provide: PlanApi, useValue: { sendPedido } },
        { provide: ConfirmacionService, useValue: confirmacion },
      ],
    }).compileComponents();

    const fixture = TestBed.createComponent(ReportePage);
    fixture.detectChanges();
    return {
      fixture,
      html: fixture.nativeElement as HTMLElement,
      getTramo,
      regenerate,
      share,
      unlock,
      listSponsors,
      sendPedido,
      confirmacion,
    };
  }

  it('con datosPilotoV1 muestra los cuatro números, retos sin / 100, balance de puntos y premios sin ceros de relleno', async () => {
    const { fixture, html } = await render({ rol: 'dueno' });
    await flush();
    fixture.detectChanges();

    const numeros = html.querySelector('[data-testid="numeros"]')?.textContent ?? '';
    expect(numeros).toContain('32');
    expect(numeros).toContain('78 %');
    expect(numeros).toContain('Hicieron al menos un reto');
    expect(numeros).not.toContain('Tasa de asistencia');
    expect(numeros).toContain('70');
    expect(numeros).toContain('29');

    expect(html.textContent).not.toContain('/ 100');
    const puntos = html.querySelector('[data-testid="puntos"]')?.textContent ?? '';
    expect(puntos).toContain('2.610');
    expect(puntos).toContain('2.200');
    expect(puntos).toContain('84 %');
    expect(puntos).toContain('430');
    expect(html.textContent).toContain('En el evento se llamaron «Puntos-dia2».');
    expect(html.textContent).toContain('Botella térmica');
    expect(html.textContent).toContain('29 canjes');
    expect(html.textContent).not.toContain('0 gratuitos');
  });

  it('con datosPilotoV2 muestra alcance, tope en title, stock, sponsors, nota de franja reservada y opción de horas solo para D/C', async () => {
    const { fixture, html } = await render({
      rol: 'dueno',
      get: async () => buildPanel(datosPilotoV2),
    });
    await flush();
    fixture.detectChanges();

    expect(html.textContent).toContain('15 · 47 %');
    expect(html.textContent).toContain('Marca Tres · 2 retos');
    expect(html.textContent).toContain('2 retos sin sponsor no están en esta lista.');
    expect(html.textContent).toContain('7 de 20 entregados');
    expect(html.textContent).toContain('Hora pico: 13:00 a 14:00 y 16:00 a 17:00');
    expect(html.textContent).toContain(
      'Menos de 5 personas: al exportar se oculta, salvo que elijas mostrarlo.',
    );
    expect(html.querySelector('[data-testid="opcion-horas"]')).not.toBeNull();
    const filaConTope = [...html.querySelectorAll('li')].find((li) =>
      li.getAttribute('title')?.includes('tope 100'),
    );
    expect(filaConTope).toBeTruthy();

    // Financiador no ve la opción de mostrar horas reservadas.
    const { fixture: fixFin, html: htmlFin } = await render({
      rol: 'financiador',
      get: async () => buildPanel(datosPilotoV2),
    });
    await flush();
    fixFin.detectChanges();
    expect(htmlFin.querySelector('[data-testid="opcion-horas"]')).toBeNull();
  });

  it('marca Evento completo y al elegir un tramo llama a getTramo y muestra Mostrando de', async () => {
    const { fixture, html, getTramo } = await render({ rol: 'dueno' });
    await flush();
    fixture.detectChanges();

    const atajos = [...html.querySelectorAll<HTMLButtonElement>('[data-testid="atajos"] button')];
    const completo = atajos.find((b) => b.textContent?.includes('Evento completo'));
    expect(completo).toBeTruthy();
    expect(html.querySelector('[data-testid="mostrando"]')?.textContent).toContain(
      'Mostrando el evento completo.',
    );

    const apertura = atajos.find((b) => b.textContent?.includes('Apertura'));
    expect(apertura).toBeTruthy();
    apertura?.click();
    await flush();
    fixture.detectChanges();

    expect(getTramo).toHaveBeenCalledWith('ev-1', {
      desde: '2026-11-22T14:00:00.000Z',
      hasta: '2026-11-22T16:00:00.000Z',
    });
    expect(html.querySelector('[data-testid="mostrando"]')?.textContent).toContain('Mostrando de');
  });

  it('evento pequeño: muestra el aviso y oculta Personas activas por hora', async () => {
    const { fixture, html } = await render({
      rol: 'dueno',
      get: async () => buildPanel(datosPequenoV1),
    });
    await flush();
    fixture.detectChanges();

    expect(html.textContent).toContain('Evento con menos de 30 personas');
    expect(html.textContent).not.toContain('Personas activas por hora');
  });

  it('muestra el estado de carga mientras carga', async () => {
    let resolver: ((valor: ReportePanel) => void) | undefined;
    const { fixture, html } = await render({
      rol: 'dueno',
      get: () =>
        new Promise<ReportePanel>((resolve) => {
          resolver = resolve;
        }),
    });
    expect(html.querySelector('px-estado')).not.toBeNull();
    expect(html.textContent).toContain('Cargando…');
    resolver?.(buildPanel());
    await flush();
    fixture.detectChanges();
    expect(html.querySelector('px-estado')).toBeNull();
  });

  it('en error muestra Regenerar para dueño y coorganizador, pero no para financiador', async () => {
    for (const rol of ['dueno', 'coorganizador'] as const) {
      const { fixture, html } = await render({
        rol,
        get: async () => {
          throw new Error('Fallo de prueba');
        },
      });
      await flush();
      fixture.detectChanges();
      const botones = [...html.querySelectorAll('button')].map((b) => b.textContent?.trim());
      expect(botones).toContain('Regenerar');
    }

    const { fixture, html } = await render({
      rol: 'financiador',
      get: async () => {
        throw new Error('Fallo de prueba');
      },
    });
    await flush();
    fixture.detectChanges();
    const botones = [...html.querySelectorAll('button')].map((b) => b.textContent?.trim());
    expect(botones).not.toContain('Regenerar');
  });

  it('Compartir solo aparece para el dueño', async () => {
    const { fixture: fixDueno, html: htmlDueno } = await render({ rol: 'dueno' });
    await flush();
    fixDueno.detectChanges();
    expect(htmlDueno.querySelector('[data-testid="compartir"]')).not.toBeNull();

    for (const rol of ['coorganizador', 'financiador'] as const) {
      const { fixture, html } = await render({ rol });
      await flush();
      fixture.detectChanges();
      expect(html.querySelector('[data-testid="compartir"]')).toBeNull();
    }
  });

  it('con lista de invitados muestra Tasa de asistencia (HU-M102)', async () => {
    const conInvitados = conCambios(datosPilotoV1, {
      asistencia: { invitados: 50, presentesDeLista: 47, tasa: 0.94 },
    });
    const { fixture, html } = await render({
      rol: 'dueno',
      get: async () => buildPanel(conInvitados),
    });
    await flush();
    fixture.detectChanges();

    const numeros = html.querySelector('[data-testid="numeros"]')?.textContent ?? '';
    expect(numeros).toContain('94 %');
    expect(numeros).toContain('Tasa de asistencia');
  });

  it('muestra el embudo, el aviso sin QR (botón solo dueño) y el mapa de calor cuando hay plano (etapa 4)', async () => {
    const conPlano = conCambios(datosPilotoV2, {
      evento: { planoUrl: '/api/v1/archivos/plano-1/1200' },
      participacion: {
        lugaresMapa: [
          { id: 'lg-1', nombre: 'Stand 1', tipo: 'stand', numeroMapa: 1, mapaX: 0.3, mapaY: 0.4 },
          { id: 'lg-2', nombre: 'Stand 2', tipo: 'stand', numeroMapa: 2, mapaX: 0.6, mapaY: 0.5 },
        ],
      },
    });
    const { fixture, html } = await render({
      rol: 'dueno',
      get: async () => buildPanel(conPlano),
    });
    await flush();
    fixture.detectChanges();

    expect(html.querySelector('[data-testid="embudo"]')?.textContent).toContain(
      'Embudo de participación',
    );
    const avisoQr = html.querySelector('[data-testid="aviso-sin-qr"]');
    expect(avisoQr?.textContent).toContain('sin el QR para verificarlo');
    expect(avisoQr?.querySelector('button')?.textContent).toContain('Crear el enlace público');

    const mapa = html.querySelector('[data-testid="mapa-calor"]');
    expect(mapa).not.toBeNull();
    expect(mapa?.querySelector('[role="img"]')?.getAttribute('aria-label')).toContain(
      'Mapa de calor',
    );

    // Para coorganizador, el aviso sin QR aparece sin el botón de crear enlace.
    const { fixture: fixC, html: htmlC } = await render({
      rol: 'coorganizador',
      get: async () => buildPanel(datosPilotoV2),
    });
    await flush();
    fixC.detectChanges();
    expect(htmlC.querySelector('[data-testid="aviso-sin-qr"]')?.querySelector('button')).toBeNull();
    expect(htmlC.querySelector('[data-testid="mapa-calor"]')).toBeNull();
  });

  describe('módulos por evento (HU-M513 y HU-M514)', () => {
    const simple = (cambios: Partial<ReportePanel> = {}) =>
      buildPanel(toReporteConSecciones(datosPilotoV2, []), {
        modulosFaltantes: ['estadisticas_avanzadas', 'reportes_sponsor', 'comparar_eventos'],
        ...cambios,
      });
    const getBoton = (html: HTMLElement, texto: string) =>
      [...html.querySelectorAll('button')].find((b) => b.textContent?.trim() === texto);

    it('con una cortesía, el dueño la confirma y se abre el reporte completo', async () => {
      const get = vi
        .fn<() => Promise<ReportePanel>>()
        .mockResolvedValueOnce(simple({ desbloqueo: { cortesias: 1, hasta: null } }))
        .mockResolvedValue(buildPanel(datosPilotoV2));
      const { fixture, html, unlock, listSponsors, confirmacion } = await render({ get });
      await flush();
      fixture.detectChanges();
      expect(html.querySelector('[data-testid="bloqueado"]')?.textContent).toContain('Te queda 1.');
      expect(html.textContent).toContain('Números inventados');
      expect(html.textContent).not.toContain('Personas activas por hora');
      expect(html.querySelector('[data-testid="embudo"]')).toBeNull();
      expect(listSponsors).not.toHaveBeenCalled();

      getBoton(html, 'Usar mi cortesía')?.click();
      await flush();
      fixture.detectChanges();
      expect(confirmacion.confirm).toHaveBeenCalledWith(
        expect.objectContaining({ texto: expect.stringContaining('sin límite de tiempo') }),
      );
      expect(unlock).toHaveBeenCalledTimes(1);
      expect(html.querySelector('[data-testid="bloqueado"]')).toBeNull();
      expect(html.textContent).toContain('Personas activas por hora');
    });

    it('sin cortesías, lo pide a Pasitos con el evento', async () => {
      const { fixture, html, sendPedido } = await render({
        get: async () => simple({ desbloqueo: { cortesias: 0, hasta: null } }),
      });
      await flush();
      fixture.detectChanges();
      expect(getBoton(html, 'Usar mi cortesía')).toBeUndefined();
      getBoton(html, 'Pedirlo a Pasitos')?.click();
      await flush();
      expect(sendPedido).toHaveBeenCalledWith('org-1', {
        pedido: 'desbloquear_evento',
        mensaje: 'Lo necesitamos para nuestro sponsor',
        eventoId: 'ev-1',
      });
    });

    it('a los demás les dice que hablen con el organizador, sin botones', async () => {
      for (const rol of ['coorganizador', 'financiador'] as const) {
        const { fixture, html } = await render({ rol, get: async () => simple() });
        await flush();
        fixture.detectChanges();
        const bloque = html.querySelector('[data-testid="bloqueado"]');
        expect(bloque?.textContent).toContain('habla con el organizador');
        expect(bloque?.querySelector('button')).toBeNull();
      }
    });

    it('el enlace empieza con el reporte simple y el dueño elige qué más mostrar', async () => {
      const { fixture, html, share } = await render({
        get: async () => buildPanel(datosPilotoV2),
      });
      await flush();
      fixture.detectChanges();
      const casillas = [
        ...html.querySelectorAll<HTMLInputElement>(
          '[data-testid="secciones"] input:not([disabled])',
        ),
      ];
      expect(casillas.length).toBeGreaterThan(0);
      expect(casillas.every((c) => !c.checked)).toBe(true);
      casillas[0]?.click();
      fixture.detectChanges();
      html
        .querySelector('[data-testid="compartir"]')
        ?.querySelectorAll('button')
        .forEach((b) => b.textContent?.includes('Crear el enlace') && b.click());
      await flush();
      expect(share).toHaveBeenCalledWith('ev-1', true, false, ['horas']);
    });
  });

  it('muestra la pestaña Operación solo a dueño y coorganizador, no al financiador (HU-M110)', async () => {
    const { fixture, html } = await render({
      rol: 'dueno',
      get: async () => buildPanel(datosPilotoV2),
    });
    await flush();
    fixture.detectChanges();
    expect(html.querySelector('[data-testid="tab-operacion"]')).not.toBeNull();

    const { fixture: fixF, html: htmlF } = await render({
      rol: 'financiador',
      get: async () => buildPanel(datosPilotoV2),
    });
    await flush();
    fixF.detectChanges();
    expect(htmlF.querySelector('[data-testid="tab-operacion"]')).toBeNull();
  });
});
