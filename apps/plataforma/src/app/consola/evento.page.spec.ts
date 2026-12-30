import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { ConfirmacionService, SesionService, type PedidoMotivo } from '@pasitos/panel';
import { ErrorApi } from '@pasitos/web-core';
import { EventoPage } from './evento.page';
import { PlataformaApi, type EventoDetalle } from './plataforma-api.service';

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));
const MOTIVO = 'Una pantalla muestra un QR que no corresponde.';

function buildEvento(datos: Partial<EventoDetalle> = {}): EventoDetalle {
  return {
    id: 'e1',
    nombre: 'Feria del cliente',
    tipo: 'real',
    estado: 'en_curso',
    inicioAt: '2026-11-21T13:00:00.000Z',
    finAt: '2026-11-21T22:00:00.000Z',
    cerradoAt: null,
    cierreEstado: null,
    contratoId: null,
    intervaloAnclajeMin: null,
    ultimoLoteConfirmadoAt: null,
    organizacion: { id: 'o1', nombre: 'Comunidad de ejemplo' },
    dueno: { nombre: 'Dora Dueña', email: 'dora@example.com', estado: 'activo' },
    equipo: [
      { id: 'm1', nombre: 'Luis Condori', rol: 'registrador', estado: 'activo', sponsor: null },
      { id: 'm2', nombre: null, rol: 'financiador', estado: 'invitado', sponsor: 'Marca Uno' },
    ],
    sponsors: [{ id: 's1', nombre: 'Marca Uno' }],
    dia: {
      asistencia: { presentes: 12, total: 40 },
      participacion: { retosCumplidos: 30, canjes: 4, puntosEntregados: 300 },
    },
    dispositivos: [
      {
        id: 'p1',
        tipo: 'pantalla',
        nombre: 'Tablet Sala A',
        conexion: 'en_linea',
        ultimoContactoAt: null,
      },
    ],
    acceso: null,
    ...datos,
  };
}

describe('Ficha del evento en la consola (HU-M516 y HU-M517)', () => {
  async function render(
    evento: EventoDetalle,
    opciones: {
      rol?: 'admin' | 'soporte';
      motivo?: string | null;
      api?: Record<string, unknown>;
    } = {},
  ) {
    const api = {
      getEvento: vi.fn(async () => evento),
      getCostoRed: vi.fn(async () => ({ transacciones: 2, comisionXlm: '0.0000200' })),
      openAcceso: vi.fn(async () => ({ rolPropio: false, venceAt: null })),
      goToPanel: vi.fn(),
      pauseEvento: vi.fn(async () => undefined),
      closeEvento: vi.fn(async () => undefined),
      getVistaPreviaCierre: vi.fn(async () => ({
        personasConSaldo: 1,
        puntosSinUsar: 50,
        cobrosPendientes: 2,
        fotosSinRevisar: 3,
      })),
      ...opciones.api,
    };
    const askMotivo = vi.fn(async (_pedido: PedidoMotivo) => opciones.motivo ?? null);
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: PlataformaApi, useValue: api },
        { provide: ConfirmacionService, useValue: { askMotivo } },
        {
          provide: SesionService,
          useValue: { usuario: signal({ rolPlataforma: opciones.rol ?? 'admin' }) },
        },
      ],
    });
    const fixture = TestBed.createComponent(EventoPage);
    fixture.componentRef.setInput('id', evento.id);
    const html = fixture.nativeElement as HTMLElement;
    const settle = async () => {
      await flush();
      fixture.detectChanges();
    };
    fixture.detectChanges();
    await settle();
    const findBoton = (texto: string) =>
      [...html.querySelectorAll('button')].filter((b) => b.textContent?.trim() === texto).at(-1);
    const click = async (texto: string) => {
      findBoton(texto)?.click();
      await settle();
      await settle();
    };
    const write = (selector: string, valor: string) => {
      const campo = html.querySelector(selector) as HTMLInputElement;
      campo.value = valor;
      campo.dispatchEvent(new Event('input'));
    };
    return { html, api, askMotivo, findBoton, click, write };
  }

  it('muestra el resumen, el equipo, los dispositivos y el costo', async () => {
    const { html, findBoton } = await render(buildEvento());
    for (const texto of [
      'Dora Dueña · dora@example.com',
      'Luis Condori',
      'Invitación sin aceptar',
      'Financiador de Marca Uno',
      'Tablet Sala A',
      'En línea',
      '0.0000200 XLM en 2 transacciones',
      'Están disponibles cuando el evento se cierra.',
    ]) {
      expect(html.textContent?.replace(/\s+/g, ' ')).toContain(texto);
    }
    expect(findBoton('Reporte del evento')).toBeUndefined();
  });

  it('abre el panel con un motivo; sin escribirlo, no', async () => {
    const cancelado = await render(buildEvento());
    await cancelado.click('Abrir el panel del evento');
    expect(cancelado.api.openAcceso).not.toHaveBeenCalled();
    TestBed.resetTestingModule();
    const { api, click } = await render(buildEvento(), { motivo: 'Pidió ayuda' });
    await click('Abrir el panel del evento');
    expect(api.openAcceso).toHaveBeenCalledWith('e1', 'Pidió ayuda');
    expect(api.goToPanel).toHaveBeenCalledWith('e1', '');
  });

  it('con un acceso vigente va directo al reporte de un sponsor', async () => {
    const venceAt = new Date(Date.now() + 3_600_000).toISOString();
    const { api, askMotivo, click } = await render(
      buildEvento({ estado: 'cerrado', acceso: { rolPropio: false, venceAt } }),
    );
    await click('Marca Uno');
    expect(askMotivo).not.toHaveBeenCalled();
    expect(api.goToPanel).toHaveBeenCalledWith('e1', '/reporte/sponsor/s1');
  });

  it('soporte no ve pausar ni cerrar; un evento cerrado, tampoco los muestra', async () => {
    const soporte = await render(buildEvento(), { rol: 'soporte' });
    expect(soporte.findBoton('Pausar el evento')).toBeUndefined();
    expect(soporte.findBoton('Cerrar el evento')).toBeUndefined();
    TestBed.resetTestingModule();
    const cerrado = await render(buildEvento({ estado: 'cerrado' }));
    expect(cerrado.findBoton('Cerrar el evento')).toBeUndefined();
  });

  it('pausar avisa que el dueño lee el motivo', async () => {
    const { api, askMotivo, click } = await render(buildEvento(), { motivo: MOTIVO });
    await click('Pausar el evento');
    expect(askMotivo.mock.calls[0]?.[0]).toMatchObject({ minimo: 10, peligro: true });
    expect(askMotivo.mock.calls[0]?.[0].advertencia).toContain('El dueño va a leer el motivo');
    expect(api.pauseEvento).toHaveBeenCalledWith('e1', MOTIVO);
  });

  it('cerrar muestra los números y exige el motivo y la palabra', async () => {
    const { html, api, click, write } = await render(buildEvento());
    await click('Cerrar el evento');
    const previa = html.querySelector('[data-testid="vista-previa-cierre"]')?.textContent ?? '';
    expect(previa.replace(/\s+/g, ' ')).toContain('1 persona tiene puntos sin usar (50)');
    const panel = 'pnl-panel-lateral';
    write(`${panel} textarea`, 'corto');
    await click('Cerrar definitivamente');
    expect(html.textContent).toContain('al menos 10 letras');
    write(`${panel} textarea`, MOTIVO);
    await click('Cerrar definitivamente');
    expect(html.textContent).toContain('Escribe CERRAR para confirmar.');
    expect(api.closeEvento).not.toHaveBeenCalled();
    write(`${panel} px-campo input`, 'CERRAR');
    await click('Cerrar definitivamente');
    expect(api.closeEvento).toHaveBeenCalledWith('e1', MOTIVO, 'CERRAR');
  });

  it('si el evento cambió mientras tanto, lo dice y actualiza la ficha', async () => {
    const getEvento = vi
      .fn()
      .mockResolvedValueOnce(buildEvento())
      .mockResolvedValue(buildEvento({ estado: 'cerrado' }));
    const { html, click, findBoton } = await render(buildEvento(), {
      motivo: MOTIVO,
      api: {
        getEvento,
        pauseEvento: vi.fn(async () => {
          throw new ErrorApi(
            'TRANSICION_NO_PERMITIDA',
            409,
            'El evento no está en un estado que permita este cambio.',
            null,
          );
        }),
      },
    });
    await click('Pausar el evento');
    expect(getEvento).toHaveBeenCalledTimes(2);
    expect(html.textContent).toContain('El evento no está en un estado que permita este cambio');
    expect(findBoton('Pausar el evento')).toBeUndefined();
  });
});
