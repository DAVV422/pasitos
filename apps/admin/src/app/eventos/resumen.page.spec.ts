import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { ResumenEnVivo } from '@pasitos/dominio';
import { CanalEventoService } from './canal-evento.service';
import { EventoActualService } from './evento.layout';
import { EventosApi } from './eventos-api.service';
import { ESPERA_ENTRE_PEDIDOS_MS, RELOJ_MS, RESPALDO_MS } from './resumen-en-vivo.component';
import { ResumenPage } from './resumen.page';

const RESUMEN: ResumenEnVivo = {
  atencion: {
    alertas: 2,
    fotos: 1,
    pantallasSinConectar: 0,
    retosAgotados: 0,
    premiosConPocas: 0,
  },
  asistencia: { presentes: 78, total: 120 },
  participacion: { retosCumplidos: 214, canjes: 31, puntosEntregados: 4390 },
};

describe('ResumenPage (HU-M306)', () => {
  let escuchas: Map<string, () => void>;

  beforeEach(() => {
    vi.useFakeTimers();
    escuchas = new Map();
  });
  afterEach(() => vi.useRealTimers());

  async function render(estado: string, getResumenEnVivo = vi.fn(async () => RESUMEN)) {
    const evento = {
      id: 'ev-1',
      nombre: 'Feria',
      estado,
      tipo: 'real',
      miRol: 'dueno',
      nombrePuntos: 'puntos',
      inicioAt: '2026-12-05T14:00:00Z',
      finAt: '2026-12-05T22:00:00Z',
      stellar: { contratoId: 'C1', enlace: null },
      cierre: { programadoAt: null },
      contadores: { retos: 4, pantallas: 3, pantallasConectadas: 1, mesas: 1, invitados: 120 },
    };
    const conexion = {
      on: (nombre: string, escucha: () => void) => {
        escuchas.set(nombre, escucha);
        return () => escuchas.delete(nombre);
      },
    };
    const cierre = {
      estado: 'cerrado',
      cerradoAt: '2026-12-05T22:00:00Z',
      cerradoPor: null,
      cierreEstado: 'listo',
      contrato: null,
    };
    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({
      imports: [ResumenPage],
      providers: [
        provideRouter([]),
        { provide: EventoActualService, useValue: { evento: signal(evento), load: vi.fn() } },
        { provide: CanalEventoService, useValue: { conexion: signal(conexion) } },
        {
          provide: EventosApi,
          useValue: {
            getResumenEnVivo,
            getListaChequeo: async () => ({ completa: true, items: [] }),
            getCierre: async () => cierre,
          },
        },
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(ResumenPage);
    const settle = async () => {
      fixture.detectChanges();
      await vi.advanceTimersByTimeAsync(0);
      fixture.detectChanges();
    };
    await settle();
    const html = fixture.nativeElement as HTMLElement;
    return { fixture, html, settle, getResumenEnVivo };
  }

  it.each(['en_curso', 'pausado'])('%s: qué atender, cómo va y lo configurado', async (estado) => {
    const { html } = await render(estado);
    const enlaces = [...html.querySelectorAll('[data-testid="atencion"] a')];
    expect(enlaces.map((a) => a.getAttribute('href'))).toEqual([
      '/eventos/ev-1/alertas',
      '/eventos/ev-1/fotos/revisar',
    ]);
    expect(enlaces[0]?.textContent).toContain('2 alertas abiertas');
    expect(enlaces[1]?.textContent).toContain('1 foto por revisar');
    expect(html.querySelector('[data-testid="presentes"]')?.textContent).toMatch(/78\s+de 120/);
    expect(html.querySelector('[data-testid="retos-cumplidos"]')?.textContent).toContain('214');
    expect(html.textContent).toContain('Actualizado recién');
    expect(html.textContent).toContain('Lo configurado');
  });

  it.each(['borrador', 'publicado', 'cerrado'])('%s: queda como antes', async (estado) => {
    const { html, getResumenEnVivo } = await render(estado);
    expect(getResumenEnVivo).not.toHaveBeenCalled();
    expect(html.querySelector('adm-resumen-en-vivo')).toBeNull();
    expect(html.textContent).toContain('En números');
    expect(html.querySelector('[data-testid="tarjeta-cierre"]') !== null).toBe(
      estado === 'cerrado',
    );
  });

  it('sin nada pendiente ni nadie adentro: sin la sección de atención y con ceros', async () => {
    const { html } = await render(
      'en_curso',
      vi.fn(async () => ({
        atencion: {
          alertas: 0,
          fotos: null,
          pantallasSinConectar: 0,
          retosAgotados: 0,
          premiosConPocas: 0,
        },
        asistencia: { presentes: 0, total: 40 },
        participacion: { retosCumplidos: 0, canjes: 0, puntosEntregados: 0 },
      })),
    );
    expect(html.querySelector('[data-testid="atencion"]')).toBeNull();
    expect(html.textContent).toContain('Todavía no entró nadie');
  });

  it('lo que el rol no puede ver no aparece', async () => {
    const { html } = await render(
      'en_curso',
      vi.fn(async () => ({
        atencion: {
          alertas: null,
          fotos: null,
          pantallasSinConectar: null,
          retosAgotados: null,
          premiosConPocas: null,
        },
        asistencia: null,
        participacion: null,
      })),
    );
    expect(html.querySelector('[data-testid="como-va"]')).toBeNull();
    expect(html.textContent).toContain('Lo configurado');
  });

  it('si falla, ofrece Reintentar sin tapar el resto', async () => {
    const pedir = vi.fn(async () => RESUMEN).mockRejectedValueOnce(new Error('sin red'));
    const { html, settle } = await render('en_curso', pedir);
    expect(html.textContent).toContain('No pudimos cargar cómo va el evento');
    expect(html.textContent).toContain('Lo configurado');
    [...html.querySelectorAll('button')].find((b) => b.textContent.includes('Reintentar'))?.click();
    await settle();
    expect(html.querySelector('[data-testid="presentes"]')).not.toBeNull();
  });

  it('junta los avisos seguidos en un pedido y, sin avisos, pide cada 60 s', async () => {
    const { getResumenEnVivo, settle } = await render('en_curso');
    expect(getResumenEnVivo).toHaveBeenCalledTimes(1);
    escuchas.get('asistencia.registrada')?.();
    escuchas.get('contador.actualizado')?.();
    escuchas.get('asistencia.registrada')?.();
    await vi.advanceTimersByTimeAsync(ESPERA_ENTRE_PEDIDOS_MS);
    expect(getResumenEnVivo).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(RESPALDO_MS + RELOJ_MS);
    await settle();
    expect(getResumenEnVivo).toHaveBeenCalledTimes(3);
  });
});
