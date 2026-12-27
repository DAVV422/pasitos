import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { ConfirmacionService } from '@pasitos/panel';
import { EnVivoService } from '@pasitos/web-core';
import { EventoActualService } from './evento.layout';
import { groupPorLugar, MisPantallasPage } from './mis-pantallas.page';
import {
  PantallasControlApi,
  type MisPantallas,
  type PantallaEnVivo,
} from './pantallas-control-api.service';

const STAND_UNO = { id: 'l-1', nombre: 'Stand Uno', numeroMapa: 4 };
const STAND_DOS = { id: 'l-2', nombre: 'Stand Dos', numeroMapa: 2 };
const SELFIE = { id: 'r-1', nombre: 'Selfie en el stand', agotado: false };
const TRIVIA = { id: 'r-2', nombre: 'Trivia Marca Uno', agotado: false };
const REDES = { id: 'r-3', nombre: 'Seguir redes sociales', agotado: true };

function pantalla(numero: number, extra: Partial<PantallaEnVivo> = {}): PantallaEnVivo {
  return {
    id: `p-${String(numero)}`,
    numero,
    nombre: `Tablet ${String(numero)}`,
    estado: 'activa',
    conectada: true,
    reto: { id: SELFIE.id, nombre: SELFIE.nombre, entregados: 3, tope: 100, modo: 'por_tiempo' },
    demandaVenceAt: null,
    fijado: false,
    opciones: [SELFIE, TRIVIA, REDES],
    lugar: STAND_UNO,
    pantallaMadreId: null,
    ...extra,
  };
}

const conReto = (r: { id: string; nombre: string }) => ({
  ...r,
  entregados: 0,
  tope: 100,
  modo: 'por_tiempo',
});

const DATOS: MisPantallas = {
  items: [
    pantalla(9, { lugar: null, reto: null, opciones: [], nombre: 'Recepción' }),
    pantalla(3),
    pantalla(5),
    pantalla(7, { pantallaMadreId: 'p-3', reto: conReto(TRIVIA), fijado: true }),
    pantalla(8, { pantallaMadreId: 'p-3', conectada: false, reto: conReto(REDES) }),
    pantalla(4, { lugar: STAND_DOS, reto: null, opciones: [] }),
  ],
  retosPorLugar: { 'l-1': [SELFIE, TRIVIA, REDES], 'l-2': [] },
};

describe('Mis pantallas por lugar (HU-M208)', () => {
  it('agrupa por lugar en el orden del mapa, Sin lugar al final, y las pestañas bajo su madre', () => {
    const grupos = groupPorLugar(DATOS, false);
    expect(grupos.map((g) => g.nombre)).toEqual(['Stand Dos', 'Stand Uno', 'Sin lugar']);
    expect(grupos[1]?.pantallas.map((p) => p.numero)).toEqual([3, 7, 5]);
    // La pestaña cerrada se oculta; con Ver cerradas, aparece bajo su madre.
    expect(groupPorLugar(DATOS, true)[1]?.pantallas.map((p) => p.numero)).toEqual([3, 7, 8, 5]);
  });

  it('avisa el reto que no está en ninguna pantalla y el que se repite', () => {
    const [, uno] = groupPorLugar(DATOS, false);
    expect(uno?.avisos).toEqual([
      { tipo: 'sin_pantalla', retoId: 'r-3', nombre: 'Seguir redes sociales' },
      { tipo: 'repetido', retoId: 'r-1', nombre: 'Selfie en el stand', pantallas: 2 },
    ]);
    expect([uno?.retos, uno?.conectadas]).toEqual([3, 3]);
  });

  describe('la página', () => {
    const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

    async function render(lista: () => Promise<MisPantallas>, confirma = true) {
      const api = {
        list: vi.fn(lista),
        control: vi.fn(async () => ({})),
        closePestana: vi.fn(async () => ({})),
        getHistorial: vi.fn(),
      };
      TestBed.resetTestingModule();
      await TestBed.configureTestingModule({
        imports: [MisPantallasPage],
        providers: [
          provideRouter([]),
          { provide: PantallasControlApi, useValue: api },
          { provide: EnVivoService, useValue: { connect: () => ({ on: vi.fn() }) } },
          { provide: ConfirmacionService, useValue: { confirm: vi.fn(async () => confirma) } },
          {
            provide: EventoActualService,
            useValue: {
              evento: signal({
                id: 'ev-1',
                estado: 'en_curso',
                miRol: 'dueno',
                zonaHoraria: 'UTC',
              }),
            },
          },
        ],
      }).compileComponents();
      const fixture = TestBed.createComponent(MisPantallasPage);
      fixture.detectChanges();
      await flush();
      fixture.detectChanges();
      return { fixture, html: fixture.nativeElement as HTMLElement, api };
    }

    it('muestra los grupos, los avisos y las pestañas; Ver cerradas las muestra', async () => {
      const { fixture, html } = await render(async () => DATOS);
      const titulos = [...html.querySelectorAll('section > h2')].map((h) =>
        h.textContent?.replace(/\s+/g, ' ').trim(),
      );
      expect(titulos).toEqual([
        'Stand Dos · 0 retos en horario · 1 pantalla',
        'Stand Uno · 3 retos en horario · 3 pantallas',
        'Sin lugar',
      ]);
      const avisos = [...html.querySelectorAll('[data-testid="aviso-lugar"]')].map((a) =>
        a.textContent?.trim(),
      );
      expect(avisos).toEqual([
        '«Seguir redes sociales» no está en ninguna pantalla.',
        '2 pantallas muestran «Selfie en el stand».',
      ]);
      expect(html.querySelectorAll('[data-testid="pestana"]')).toHaveLength(1);
      const ver = [...html.querySelectorAll('button')].find((b) =>
        b.textContent?.includes('Ver cerradas (1)'),
      );
      ver?.click();
      fixture.detectChanges();
      expect(html.querySelectorAll('[data-testid="pestana"]')).toHaveLength(2);
      expect(html.textContent).toContain('Pestaña cerrada.');
    });

    it('el selector marca los agotados como deshabilitados', async () => {
      const { html } = await render(async () => DATOS);
      const opcion = [...html.querySelectorAll('option')].find((o) =>
        o.textContent?.includes('Seguir redes sociales'),
      );
      expect(opcion?.textContent?.trim()).toBe('Seguir redes sociales · Agotado');
      expect(opcion?.disabled).toBe(true);
    });

    it('Cerrar una pestaña pide confirmación y la cierra', async () => {
      const { fixture, html, api } = await render(async () => DATOS);
      const cerrar = [...html.querySelectorAll('[data-testid="pestana"] button')].find(
        (b) => b.textContent?.trim() === 'Cerrar',
      ) as HTMLButtonElement;
      cerrar.click();
      await flush();
      fixture.detectChanges();
      expect(api.closePestana).toHaveBeenCalledWith('p-7');
      expect(api.list).toHaveBeenCalledTimes(2);
    });

    it('estados: cargando, vacío y error', async () => {
      const cargando = await render(() => new Promise<MisPantallas>(() => undefined));
      expect(cargando.html.textContent).not.toContain('No tienes pantallas asignadas.');
      const vacio = await render(async () => ({ items: [], retosPorLugar: {} }));
      expect(vacio.html.textContent).toContain('No tienes pantallas asignadas.');
      const error = await render(async () => {
        throw new Error('sin red');
      });
      expect(error.html.textContent).toContain('No pudimos cargar tus pantallas');
    });
  });
});
