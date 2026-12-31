import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import {
  completeCondiciones,
  type EstadoSuscripcion,
  type FranjaSuscripcion,
} from '@pasitos/dominio';
import { SesionService } from '@pasitos/panel';
import { BorrarBorradorComponent } from '../eventos/borrar-borrador.component';
import { EventoActualService } from '../eventos/evento.layout';
import { EventosApi } from '../eventos/eventos-api.service';
import { FranjaSuscripcionComponent } from './franja-suscripcion.component';
import { LimitePlanComponent } from './limite-plan.component';
import { MiPlanPage } from './mi-plan.page';
import { PlanApi, type MiPlan } from './plan-api.service';

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
const ORG = { id: 'org-1', nombre: 'Comunidad de Prueba', estado: 'activa' };

const POR_VENCER: FranjaSuscripcion = {
  tipo: 'por_vencer',
  dias: 3,
  piloto: false,
  frenado: false,
  clave: 's1:2026-12-20:3',
};

function buildPlan(estado: EstadoSuscripcion | null, datos: Partial<MiPlan> = {}): MiPlan {
  const finAt = new Date(Date.now() + 2.5 * 86_400_000).toISOString();
  return {
    organizacion: ORG,
    sinLimites: false,
    actual: estado && {
      estado,
      plan: 'Comunidad',
      piloto: false,
      inicioAt: '2026-12-01T04:00:00.000Z',
      finAt,
      eventosExtra: 1,
      condiciones: {
        ...completeCondiciones({}),
        eventos: { cantidad: 1, ventana: 'mes' },
        duracionMaximaHoras: 24,
        pantallasPorEvento: 2,
        correosPorEvento: 0,
        retosPorEvento: null,
        modulos: ['comparar_eventos'],
      },
      periodos: [{ desde: '2026-12-01T04:00:00.000Z', hasta: finAt, usados: 1, disponibles: 1 }],
    },
    siguientes: [],
    borradores: 0,
    eventos: [],
    franja: estado === 'por_vencer' ? POR_VENCER : null,
    cuenta: { cargos: [], pagos: [] },
    ...datos,
  };
}

describe('Mi plan (HU-M508)', () => {
  async function render(
    getMiPlan: () => Promise<MiPlan>,
    organizaciones: readonly object[] = [ORG],
    sendPedido = vi.fn(async () => undefined),
  ) {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [MiPlanPage],
      providers: [
        provideRouter([]),
        { provide: SesionService, useValue: { sesion: signal(null), usuario: signal(null) } },
        { provide: EventosApi, useValue: { listOrganizaciones: async () => organizaciones } },
        { provide: PlanApi, useValue: { getMiPlan, sendPedido } },
      ],
    });
    const fixture = TestBed.createComponent(MiPlanPage);
    const update = async () => {
      fixture.detectChanges();
      await settle();
      await settle();
      fixture.detectChanges();
    };
    fixture.detectChanges();
    const cargando = (fixture.nativeElement as HTMLElement).querySelector('px-estado') !== null;
    await update();
    return { html: fixture.nativeElement as HTMLElement, update, cargando, sendPedido };
  }
  const boton = (html: HTMLElement, texto: string) =>
    [...html.querySelectorAll('button')].find((b) => b.textContent.includes(texto));

  it('muestra lo que incluye, lo usado y los extras', async () => {
    const { html, cargando } = await render(async () => buildPlan('activa'));
    expect(cargando).toBe(true);
    expect(html.querySelector('[data-testid="plan-periodos"]')?.textContent).toContain(
      '1 de 1 usado',
    );
    expect(html.textContent).toContain('tienes 1 evento extra');
    const limites = html.querySelector('[data-testid="plan-limites"]')?.textContent ?? '';
    for (const texto of ['Hasta 24 horas', 'Hasta 2', 'No incluye', 'Sin límite']) {
      expect(limites).toContain(texto);
    }
    const modulos = [...html.querySelectorAll('[data-testid="plan-modulos"] px-chip')];
    expect(modulos.map((c) => c.textContent.trim())).toEqual([
      'No incluido',
      'No incluido',
      'Incluido',
    ]);
  });

  it.each([
    ['por_vencer', 'Tu suscripción vence en 3 días. Escríbenos para renovarla'],
    ['programada', 'Empieza el 01/12/2026'],
    ['vencida', 'Puedes seguir editando tus borradores'],
    ['suspendida', 'Está suspendida'],
    ['cancelada', 'Se canceló'],
    [null, 'todavía no tiene un plan'],
  ] as const)('%s: %s', async (estado, texto) => {
    const { html } = await render(async () => buildPlan(estado));
    expect(html.textContent).toContain(texto);
    expect(boton(html, 'Hablar con Pasitos')).toBeDefined();
  });

  it('con otra ya cargada, no avisa que vence', async () => {
    const siguiente = buildPlan('programada').actual;
    const { html } = await render(async () =>
      buildPlan('por_vencer', { siguientes: siguiente ? [siguiente] : [], franja: null }),
    );
    expect(html.textContent).not.toContain('vence en');
    expect(html.textContent).toContain('Después: Comunidad');
  });

  it('quien no es dueño ve que no le toca; si falla, puede reintentar', async () => {
    const sin = await render(async () => buildPlan('activa'), []);
    expect(sin.html.textContent).toContain('Esta página es para dueños');
    const falla = vi
      .fn(async () => buildPlan('activa'))
      .mockRejectedValueOnce(new Error('sin red'));
    const con = await render(falla);
    expect(con.html.textContent).toContain('No pudimos cargar tu plan');
    boton(con.html, 'Reintentar')?.click();
    await con.update();
    expect(con.html.querySelector('[data-testid="plan-estado"]')).not.toBeNull();
  });

  it('muestra lo acordado, lo que falta y los pagos (HU-M509 §4)', async () => {
    const { html } = await render(async () =>
      buildPlan('activa', {
        cuenta: {
          cargos: [
            {
              id: 's1',
              concepto: 'Plan Comunidad',
              detalle: 'Del 01/12/2026 al 31/12/2026',
              precioAcordado: '10.00',
              moneda: 'BOB',
              saldo: {
                pagado: [{ moneda: 'BOB', monto: '4.00' }],
                pendiente: '6.00',
                saldado: false,
              },
            },
          ],
          pagos: [
            {
              id: 'g1',
              concepto: 'Plan Comunidad',
              tipo: 'devolucion',
              monto: '1.00',
              moneda: 'BOB',
              metodo: 'efectivo',
              pagadoEl: '2026-12-02',
              referencia: 'R-1',
              anulado: true,
            },
          ],
        },
      }),
    );
    const cuenta = html.querySelector('[data-testid="plan-cuenta"]')?.textContent ?? '';
    for (const texto of [
      'Pagado Bs 4,00 de Bs 10,00',
      'Falta Bs 6,00',
      '02/12/2026',
      'Efectivo',
      'Devolución',
      'Anulado',
    ]) {
      expect(cuenta).toContain(texto);
    }
  });

  it.each(['por_vencer', 'vencida'] as const)(
    'Piloto %s nunca habla de renovar',
    async (estado) => {
      const plan = buildPlan(estado, { franja: { ...POR_VENCER, piloto: true } });
      const { html } = await render(async () => ({
        ...plan,
        actual: plan.actual && { ...plan.actual, piloto: true },
      }));
      const texto = html.querySelector('[data-testid="plan-estado"]')?.textContent ?? '';
      expect(texto).toMatch(/plan/);
      expect(texto).not.toMatch(/renu?ev/i);
      expect(texto).not.toMatch(/renov/i);
    },
  );

  it('el pedido pide un mensaje y se envía con lo que necesita', async () => {
    const { html, update, sendPedido } = await render(async () => buildPlan('por_vencer'));
    boton(html, 'Hablar con Pasitos')?.click();
    await update();
    const enviar = async () => {
      html.querySelector('form')?.dispatchEvent(new Event('submit', { cancelable: true }));
      await update();
    };
    await enviar();
    expect(html.textContent).toContain('al menos 10 letras');
    const area = html.querySelector('textarea');
    if (area) area.value = 'Quiero renovar por un año más.';
    area?.dispatchEvent(new Event('input'));
    await enviar();
    expect(sendPedido).toHaveBeenCalledExactlyOnceWith('org-1', {
      pedido: 'renovar',
      mensaje: 'Quiero renovar por un año más.',
      eventoId: null,
    });
  });
});

describe('franja de la suscripción (HU-M511 §4)', () => {
  function render(franja: FranjaSuscripcion | null, esDueno = true): HTMLElement {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [FranjaSuscripcionComponent],
      providers: [provideRouter([])],
    });
    const fixture = TestBed.createComponent(FranjaSuscripcionComponent);
    fixture.componentRef.setInput('franja', franja);
    fixture.componentRef.setInput('organizacionId', 'org-1');
    fixture.componentRef.setInput('esDueno', esDueno);
    fixture.autoDetectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  beforeEach(() => window.localStorage.clear());

  it('al dueño lo lleva a Mi plan; al coorganizador, solo le dice con quién hablar', () => {
    const dueno = render(POR_VENCER);
    expect(dueno.textContent).toContain('Tu suscripción vence en 3 días.');
    expect(dueno.querySelector('a')?.getAttribute('href')).toBe('/plan?organizacion=org-1');
    expect(dueno.querySelector('a')?.textContent).toContain('Renovar');
    const coorganizador = render({ ...POR_VENCER, clave: null }, false);
    expect(coorganizador.textContent).toContain('Habla con el dueño.');
    expect(coorganizador.querySelector('a, button')).toBeNull();
    expect(render(null).textContent.trim()).toBe('');
  });

  it('oculta vuelve con el aviso siguiente, y sin clave no se puede ocultar', async () => {
    const html = render(POR_VENCER);
    html.querySelector('button')?.click();
    await settle();
    expect(html.textContent.trim()).toBe('');
    expect(render(POR_VENCER).textContent.trim()).toBe('');
    const siguiente = { ...POR_VENCER, dias: 1, clave: 's1:2026-12-20:1' };
    expect(render(siguiente).textContent).toContain('vence mañana');
    const vencida = render({ ...POR_VENCER, tipo: 'vencida', dias: null, clave: null });
    expect(vencida.querySelector('button')).toBeNull();
  });
});

@Component({
  imports: [LimitePlanComponent],
  template: `<adm-limite-plan clave="pantallasPorEvento" />`,
})
class LimiteAnfitrion {}

describe('límite del plan en una página (HU-M507 §2)', () => {
  function render(maximo: number | null, usado: number, miRol = 'dueno'): HTMLElement {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [LimiteAnfitrion],
      providers: [
        provideRouter([]),
        {
          provide: EventoActualService,
          useValue: {
            evento: signal({
              organizacionId: 'org-1',
              estado: 'borrador',
              miRol,
              limites: { pantallasPorEvento: maximo },
              uso: { pantallasPorEvento: usado },
            }),
          },
        },
      ],
    });
    const fixture = TestBed.createComponent(LimiteAnfitrion);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('sin límite no muestra nada; con lugar, solo el número', () => {
    expect(render(null, 5).textContent.trim()).toBe('');
    const html = render(20, 18);
    expect(html.textContent).toContain('18 de 20 pantallas');
    expect(html.querySelector('[data-testid="limite-plan"]')).toBeNull();
  });

  it('lleno: al dueño lo lleva a Mi plan; al coorganizador, a hablar con el dueño', () => {
    const dueno = render(2, 2);
    expect(dueno.textContent).toContain('pide ampliar tu plan');
    expect(dueno.querySelector('a')?.getAttribute('href')).toBe('/plan?organizacion=org-1');
    const coorganizador = render(2, 2, 'coorganizador');
    expect(coorganizador.textContent).toContain('habla con el dueño');
    expect(coorganizador.querySelector('a')).toBeNull();
  });
});

describe('borrar un borrador (HU-M506 §1)', () => {
  it('pide su nombre y dice cuántos ya recibieron su invitación', async () => {
    const deleteEvento = vi.fn(async () => undefined);
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [BorrarBorradorComponent],
      providers: [
        provideRouter([{ path: 'eventos', children: [] }]),
        { provide: EventosApi, useValue: { deleteEvento } },
      ],
    });
    const fixture = TestBed.createComponent(BorrarBorradorComponent);
    fixture.componentRef.setInput('evento', {
      id: 'e1',
      nombre: 'Feria',
      personasConInvitacion: 3,
    });
    fixture.detectChanges();
    const html = fixture.nativeElement as HTMLElement;
    html.querySelector<HTMLButtonElement>('px-tarjeta button')?.click();
    fixture.detectChanges();
    expect(html.textContent).toContain('3 personas ya recibieron su invitación');
    const borrar = html.querySelector<HTMLButtonElement>('.px-boton--peligro');
    expect(borrar?.disabled).toBe(true);
    const campo = html.querySelector('input');
    if (campo) campo.value = 'Feria';
    campo?.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(borrar?.disabled).toBe(false);
    borrar?.click();
    await settle();
    expect(deleteEvento).toHaveBeenCalledExactlyOnceWith('e1', 'Feria');
  });
});
