import { type Type, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { completeCondiciones, formatMonto, type OpcionPlan } from '@pasitos/dominio';
import { ConfirmacionService, SesionService } from '@pasitos/panel';
import { ErrorApi } from '@pasitos/web-core';
import { OrganizacionesPage } from './organizaciones.page';
import { ExtrasComponent } from './extras.component';
import { PagosComponent } from './pagos.component';
import { PagosPage } from './pagos.page';
import { PlanPage } from './plan.page';
import { PlanesPage } from './planes.page';
import {
  toCodigoOpcion,
  type ExtraFila,
  type PagoFila,
  type PlanFila,
  type SuscripcionDetalle,
  type SuscripcionesDeOrganizacion,
} from './planes';
import { PlataformaApi } from './plataforma-api.service';
import { SuscripcionComponent } from './suscripcion.component';
import { SuscripcionesPage } from './suscripciones.page';

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));
const DIA_MS = 86_400_000;
const enDias = (dias: number) => new Date(Date.now() + dias * DIA_MS).toISOString();
const VERSION_ID = '01980000-0000-7000-8000-000000000001';

const CONDICIONES = completeCondiciones({
  eventos: { cantidad: 1, ventana: 'mes' },
  asistentesPorEvento: 500,
});
/** Los precios son inventados: los de verdad no van en el repositorio. */
const MENSUAL: OpcionPlan = {
  codigo: 'mensual',
  nombre: 'Mensual',
  unidad: 'meses',
  cantidad: 1,
  prueba: false,
  precioBob: '10.00',
  precioUsd: null,
};
const PRUEBA: OpcionPlan = {
  codigo: 'prueba',
  nombre: 'Prueba',
  unidad: 'dias',
  cantidad: 14,
  prueba: true,
  precioBob: null,
  precioUsd: null,
};

function buildPlan(datos: Partial<PlanFila> = {}): PlanFila {
  return {
    id: 'p1',
    codigo: 'programa',
    nombre: 'Programa',
    descripcion: '',
    interno: false,
    estado: 'activo',
    vigente: {
      id: VERSION_ID,
      numero: 2,
      estado: 'vigente',
      condiciones: CONDICIONES,
      opciones: [MENSUAL, PRUEBA],
      publicadaAt: enDias(-30),
    },
    tieneBorrador: false,
    organizaciones: 1,
    ...datos,
  };
}

function buildSuscripcion(datos: Partial<SuscripcionDetalle> = {}): SuscripcionDetalle {
  return {
    id: 's1',
    estado: 'activa',
    plan: { id: 'p1', nombre: 'Programa', interno: false, estado: 'activo' },
    version: { id: VERSION_ID, numero: 2, estado: 'vigente' },
    inicioAt: enDias(-10),
    finAt: enDias(20),
    opcion: { codigo: 'mensual', nombre: 'Mensual' },
    esPrueba: false,
    condicionesPlan: CONDICIONES,
    ajustes: {},
    condiciones: CONDICIONES,
    opciones: [MENSUAL, PRUEBA],
    precioAcordado: '8.00',
    moneda: 'BOB',
    motivo: null,
    renuevaA: null,
    uso: [{ desde: enDias(-10), hasta: enDias(20), usados: 1, maximo: 1 }],
    cortesias: [],
    pagos: [],
    saldo: { pagado: [], pendiente: '8.00', saldado: false },
    ...datos,
  };
}

function buildExtra(datos: Partial<ExtraFila> = {}): ExtraFila {
  return {
    id: 'x1',
    suscripcionId: 's1',
    suscripcion: { plan: 'Programa', finAt: enDias(20) },
    evento: null,
    tipo: 'eventos',
    condicion: null,
    cantidad: 3,
    sinGastar: 2,
    accesoDias: null,
    accesoHasta: null,
    precioAcordado: null,
    moneda: null,
    motivo: 'Lo pidió',
    createdAt: enDias(-5),
    anuladoAt: null,
    pagos: [],
    saldo: { pagado: [], pendiente: null, saldado: false },
    ...datos,
  };
}

function buildPago(datos: Partial<PagoFila> = {}): PagoFila {
  return {
    id: 'g1',
    organizacion: { id: 'o1', nombre: 'Comunidad de ejemplo' },
    concepto: 'Plan Programa',
    tipo: 'pago',
    monto: '5.00',
    moneda: 'BOB',
    metodo: 'transferencia',
    pagadoEl: '2026-11-14',
    referencia: 'TR-1',
    motivo: null,
    nota: null,
    registradoPor: 'Ana',
    anulado: null,
    ...datos,
  };
}

async function render<T>(
  pagina: Type<T>,
  api: Record<string, unknown>,
  opciones: {
    entradas?: Record<string, unknown>;
    rol?: 'superadmin' | 'admin' | 'soporte';
    confirmacion?: Record<string, unknown>;
  } = {},
) {
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: PlataformaApi, useValue: api },
      { provide: ConfirmacionService, useValue: opciones.confirmacion ?? {} },
      {
        provide: SesionService,
        useValue: { usuario: signal({ rolPlataforma: opciones.rol ?? 'superadmin' }) },
      },
    ],
  });
  const fixture = TestBed.createComponent(pagina);
  for (const [nombre, valor] of Object.entries(opciones.entradas ?? {})) {
    fixture.componentRef.setInput(nombre, valor);
  }
  const html = fixture.nativeElement as HTMLElement;
  const settle = async () => {
    for (let i = 0; i < 3; i += 1) {
      await flush();
      fixture.detectChanges();
    }
  };
  fixture.detectChanges();
  await settle();
  const findBoton = (texto: string) =>
    [...html.querySelectorAll('button')].find((b) => b.textContent?.trim() === texto);
  const click = async (texto: string) => {
    findBoton(texto)?.click();
    await settle();
  };
  const find = <E extends HTMLElement>(selector: string) => {
    const elemento = html.querySelector<E>(selector);
    if (!elemento) throw new Error(`No está ${selector}`);
    return elemento;
  };
  const write = async (selector: string, valor: string) => {
    const campo = find<HTMLInputElement>(selector);
    campo.value = valor;
    campo.dispatchEvent(new Event('input'));
    await settle();
  };
  const choose = async (selector: string, valor: string) => {
    const campo = find<HTMLSelectElement>(selector);
    campo.value = valor;
    campo.dispatchEvent(new Event('change'));
    await settle();
  };
  const toggle = async (selector: string) => {
    find<HTMLInputElement>(selector).click();
    await settle();
  };
  const texto = () => html.textContent?.replace(/\s+/g, ' ') ?? '';
  return { html, findBoton, click, find, write, choose, toggle, texto };
}

describe('Textos de los planes', () => {
  it('escribe los precios y arma el código de una duración', () => {
    expect(formatMonto('1234.50', 'BOB')).toBe('Bs 1.234,50');
    expect(formatMonto('7.00', 'USD')).toBe('USD 7,00');
    expect(toCodigoOpcion(' Año completo (12) ')).toBe('ano-completo-12');
  });
});

describe('Ficha de un plan (HU-M504)', () => {
  const vigente = {
    id: VERSION_ID,
    numero: 2,
    estado: 'vigente',
    condiciones: CONDICIONES,
    opciones: [MENSUAL],
    publicadaAt: enDias(-30),
    organizaciones: 3,
  };
  const plan = { ...buildPlan(), versiones: [vigente] };
  const borrador = {
    ...vigente,
    id: 'v3',
    numero: 3,
    estado: 'borrador',
    condiciones: { ...CONDICIONES, asistentesPorEvento: 600 },
    opciones: [{ ...MENSUAL, precioBob: '12.00' }],
    publicadaAt: null,
    organizaciones: 0,
  };

  it('«Sin límite» guarda null, y un límite vacío no se guarda', async () => {
    const api = { getPlan: async () => plan, saveBorradorPlan: vi.fn(async () => undefined) };
    const { click, toggle, write, find, texto } = await render(PlanPage, api, {
      entradas: { id: 'p1' },
    });
    await click('Cambiar condiciones o precios');
    await write('[name=asistentesPorEvento]', '');
    await click('Guardar borrador');
    expect(api.saveBorradorPlan).not.toHaveBeenCalled();
    expect(texto()).toContain('Asistentes por evento: Escribe un número.');

    await toggle('[name=asistentesPorEvento-sin-limite]');
    expect(find<HTMLInputElement>('[name=asistentesPorEvento]').disabled).toBe(true);
    await click('Guardar borrador');
    expect(api.saveBorradorPlan).toHaveBeenCalledWith(
      'p1',
      expect.objectContaining({
        condiciones: expect.objectContaining({ asistentesPorEvento: null }),
        opciones: [MENSUAL],
      }),
    );
  });

  it('compara el borrador con la vigente y pide confirmar antes de publicar', async () => {
    const api = {
      getPlan: async () => ({ ...plan, versiones: [borrador, vigente] }),
      publishPlan: vi.fn(async () => undefined),
    };
    const confirm = vi.fn(async (_pedido: { texto: string }) => false);
    const { click, find } = await render(PlanPage, api, {
      entradas: { id: 'p1' },
      confirmacion: { confirm },
    });
    const cambios = find('[data-testid=cambios]').textContent;
    expect(cambios).toContain('500 → 600');
    expect(cambios).toContain('Bs 10,00');
    expect(cambios).toContain('Bs 12,00');
    await click('Publicar la versión 3');
    expect(confirm.mock.calls[0]?.[0].texto).toContain(
      'Las 3 organizaciones que ya lo tienen conservan la versión 2.',
    );
    expect(api.publishPlan).not.toHaveBeenCalled();
    confirm.mockResolvedValue(true);
    await click('Publicar la versión 3');
    expect(api.publishPlan).toHaveBeenCalledWith('p1');
  });

  it('un administrador que no es el principal solo mira', async () => {
    const { findBoton } = await render(
      PlanPage,
      { getPlan: async () => ({ ...plan, versiones: [borrador, vigente] }) },
      { entradas: { id: 'p1' }, rol: 'admin' },
    );
    expect(findBoton('Publicar la versión 3')).toBeUndefined();
    expect(findBoton('Archivar')).toBeUndefined();
  });
});

describe('Suscripción de una organización (HU-M505)', () => {
  const organizacion = {
    id: 'o1',
    nombre: 'Comunidad de ejemplo',
    eventos: [
      {
        id: 'e1',
        nombre: 'Feria larga',
        tipo: 'real',
        estado: 'publicado',
        inicioAt: enDias(14),
        finAt: enDias(15),
      },
    ],
  };
  async function renderCon(
    items: SuscripcionDetalle[],
    opciones: {
      rol?: 'admin' | 'soporte';
      datos?: Partial<SuscripcionesDeOrganizacion>;
      confirmacion?: Record<string, unknown>;
      planes?: PlanFila[];
      extras?: ExtraFila[];
    } = {},
  ) {
    const api = {
      listSuscripcionesDe: vi.fn(async () => ({
        items,
        tuvoPrueba: false,
        excesos: [],
        ...opciones.datos,
      })),
      listExtras: vi.fn(async () => ({ items: opciones.extras ?? [], destinos: [] })),
      listPlanes: vi.fn(async () => ({
        items: opciones.planes ?? [
          buildPlan(),
          buildPlan({ id: 'p2', nombre: 'Piloto', interno: true }),
        ],
      })),
      createSuscripcion: vi.fn(async () => ({ id: 's2' })),
      continueSuscripcion: vi.fn(async () => ({ id: 's2' })),
      updateSuscripcion: vi.fn(async () => undefined),
      setSuscripcionSuspendida: vi.fn(async () => undefined),
      cancelSuscripcion: vi.fn(async () => undefined),
    };
    const pantalla = await render(SuscripcionComponent, api, {
      entradas: { organizacion },
      rol: opciones.rol ?? 'admin',
      ...(opciones.confirmacion ? { confirmacion: opciones.confirmacion } : {}),
    });
    return { api, ...pantalla };
  }

  it('sin suscripción lo dice y asigna un plan; Piloto no se ofrece', async () => {
    const { api, texto, click, choose, html, find } = await renderCon([]);
    expect(texto()).toContain('Sin suscripción');
    await click('Asignar un plan');
    expect(html.querySelector('[name=plan]')?.textContent).not.toContain('Piloto');
    await click('Asignar');
    expect(texto()).toContain('Elige un plan.');
    await choose('[name=plan]', VERSION_ID);
    await choose('[name=duracion]', 'mensual');
    expect(find<HTMLInputElement>('[name=precio]').value).toBe('10,00');
    expect(find('[data-testid=vigencia]').textContent).toContain('(1 mes)');
    await click('Asignar');
    expect(api.createSuscripcion).toHaveBeenCalledWith('o1', {
      planVersionId: VERSION_ID,
      opcion: 'mensual',
      hasta: null,
      inicio: null,
      ajustes: {},
      precioAcordado: '10.00',
      moneda: 'BOB',
      motivo: null,
    });
  });

  it('avisa si ya tuvo una prueba', async () => {
    const { texto, click, choose } = await renderCon([], { datos: { tuvoPrueba: true } });
    await click('Asignar un plan');
    await choose('[name=plan]', VERSION_ID);
    await choose('[name=duracion]', 'mensual');
    expect(texto()).not.toContain('ya tuvo una prueba');
    await choose('[name=duracion]', 'prueba');
    expect(texto()).toContain('Esta organización ya tuvo una prueba.');
  });

  it('marca lo que se ajusta y envía solo la diferencia', async () => {
    const { api, texto, click, write } = await renderCon([buildSuscripcion()]);
    await click('Ajustar condiciones');
    await write('[name=asistentesPorEvento]', '800');
    expect(texto()).toContain('500 → 800 · ajustado');
    await click('Guardar');
    expect(texto()).toContain('Cuenta el motivo.');
    await write('[name=motivo]', 'Acordado por teléfono');
    await click('Guardar');
    expect(api.updateSuscripcion).toHaveBeenCalledWith('s1', {
      ajustes: { asistentesPorEvento: 800 },
      motivo: 'Acordado por teléfono',
    });
  });

  it('renovar propone la versión vigente con su precio y muestra el último acordado', async () => {
    const vieja = buildSuscripcion({
      version: { id: '01980000-0000-7000-8000-000000000009', numero: 1, estado: 'retirada' },
      ajustes: { retosPorEvento: 5 },
    });
    const { api, texto, click, find } = await renderCon([vieja]);
    await click('Renovar');
    expect(find<HTMLSelectElement>('[name=plan]').value).toBe(VERSION_ID);
    expect(texto()).toContain('versión 1, la que ya tenía');
    expect(find<HTMLInputElement>('[name=precio]').value).toBe('10,00');
    expect(texto()).toContain('El último precio acordado fue Bs 8,00.');
    find('[name=plan]')
      .closest('form')
      ?.dispatchEvent(new Event('submit', { cancelable: true }));
    await flush();
    expect(api.continueSuscripcion).toHaveBeenCalledWith(
      's1',
      'renovar',
      expect.objectContaining({ opcion: 'mensual', ajustes: { retosPorEvento: 5 } }),
    );
  });

  it('al acortar muestra los eventos y los días que quedan sin cubrir', async () => {
    const actual = buildSuscripcion();
    const siguiente = buildSuscripcion({
      id: 's2',
      estado: 'programada',
      inicioAt: actual.finAt,
      finAt: enDias(50),
      uso: [],
    });
    const { texto, click, write, find } = await renderCon([siguiente, actual]);
    await click('Fechas y precio');
    const dia = enDias(5).slice(0, 10).split('-').reverse().join('/');
    await write('[name=hasta]', dia);
    expect(find('[data-testid=sin-cubrir]').textContent).toContain('Feria larga');
    expect(texto()).toMatch(/Quedan \d+ días sin cubrir/);
  });

  it('con una renovación cargada avisa al cambiar de plan y pregunta al cancelar', async () => {
    const siguiente = buildSuscripcion({
      id: 's2',
      estado: 'programada',
      inicioAt: enDias(20),
      finAt: enDias(50),
    });
    const { api, texto, click, write, toggle, findBoton } = await renderCon([
      siguiente,
      buildSuscripcion(),
    ]);
    expect(findBoton('Renovar')).toBeUndefined();
    await click('Cambiar de plan');
    expect(texto()).toContain('También se cancela la renovación que ya está cargada.');
    await click('Cancelar suscripción');
    await toggle('[name=cancelar-renovacion]');
    await write('[name=motivo]', 'Ya no va a usarlo');
    await write('[name=confirmacion]', 'Otra');
    await click('Cancelar definitivamente');
    expect(api.cancelSuscripcion).not.toHaveBeenCalled();
    await write('[name=confirmacion]', 'Comunidad de ejemplo');
    await click('Cancelar definitivamente');
    expect(api.cancelSuscripcion).toHaveBeenCalledWith('s1', {
      motivo: 'Ya no va a usarlo',
      confirmacion: 'Comunidad de ejemplo',
      cancelarRenovacion: true,
    });
  });

  it.each([
    ['activa', 'Activa', ['Renovar', 'Suspender suscripción', 'Cancelar suscripción']],
    ['por_vencer', 'Por vencer', ['Renovar', 'Suspender suscripción', 'Cancelar suscripción']],
    ['suspendida', 'Suspendida', ['Reactivar suscripción', 'Cancelar suscripción']],
    ['vencida', 'Vencida', ['Renovar']],
  ] as const)('%s ofrece lo que se puede hacer', async (estado, nombre, visibles) => {
    const { texto, findBoton } = await renderCon([buildSuscripcion({ estado })]);
    expect(texto()).toContain(nombre);
    const todos = [
      'Renovar',
      'Suspender suscripción',
      'Reactivar suscripción',
      'Cancelar suscripción',
    ];
    expect(todos.filter((t) => findBoton(t))).toEqual(
      todos.filter((t) => (visibles as readonly string[]).includes(t)),
    );
  });

  it('al renovar ofrece llevar los extras, sin marcar, y avisa que los eventos se pasan ya', async () => {
    const { api, texto, click, find, html } = await renderCon([buildSuscripcion()], {
      extras: [
        buildExtra(),
        buildExtra({ id: 'gastado', sinGastar: 0 }),
        buildExtra({ id: 'de-evento', evento: { id: 'e1', nombre: 'Feria' } }),
        buildExtra({ id: 'mesas', tipo: 'limite', condicion: 'mesasPorEvento', cantidad: 2 }),
      ],
    });
    await click('Renovar');
    const casillas = [...html.querySelectorAll<HTMLInputElement>('[name=extra]')];
    expect(casillas.map((c) => c.checked)).toEqual([false, false]);
    expect(texto()).toContain('2 eventos sin usar · se pasa');
    expect(texto()).not.toContain('se pasan apenas guardes');
    casillas[0]?.click();
    await flush();
    find('[name=plan]')
      .closest('form')
      ?.dispatchEvent(new Event('submit', { cancelable: true }));
    await flush();
    expect(api.continueSuscripcion).toHaveBeenCalledWith(
      's1',
      'renovar',
      expect.objectContaining({ extras: ['x1'] }),
    );
  });

  it('Piloto no se renueva: se le asigna el plan que sigue, desde el día en que termina', async () => {
    const finAt = enDias(20);
    const { click, find, findBoton } = await renderCon([
      buildSuscripcion({
        finAt,
        plan: { id: 'p2', nombre: 'Piloto', interno: true, estado: 'activo' },
      }),
    ]);
    expect(findBoton('Renovar')).toBeUndefined();
    await click('Asignar el plan que sigue');
    const plan = find<HTMLSelectElement>('[name=plan]');
    plan.value = VERSION_ID;
    plan.dispatchEvent(new Event('change'));
    await flush();
    await flush();
    expect(find<HTMLInputElement>('[name=inicio]').value).toMatch(/^\d\d\/\d\d\/\d{4}$/);
  });

  it('suspende con un motivo', async () => {
    const askMotivo = vi.fn(async () => 'Pago pendiente');
    const { api, click } = await renderCon([buildSuscripcion()], { confirmacion: { askMotivo } });
    await click('Suspender suscripción');
    expect(api.setSuscripcionSuspendida).toHaveBeenCalledWith('s1', true, 'Pago pendiente');
  });

  it('Soporte ve todo, también los excesos, y no cambia nada', async () => {
    const { texto, html } = await renderCon([buildSuscripcion()], {
      rol: 'soporte',
      datos: {
        excesos: [
          {
            condicion: 'colaboradoresPorEvento',
            evento: { id: 'e1', nombre: 'Feria larga' },
            actual: 12,
            maximo: 10,
          },
        ],
      },
    });
    expect(texto()).toContain('1 evento publicado de 1');
    expect(texto()).toContain('tiene 12 y permite 10');
    expect(html.querySelectorAll('px-tarjeta button')).toHaveLength(0);
  });
});

describe('Lista de suscripciones (HU-M505)', () => {
  it('muestra las que no tienen y filtra por estado y plan', async () => {
    const listSuscripciones = vi.fn(async () => ({
      items: [
        { organizacion: { id: 'o1', nombre: 'Sin plan' }, suscripcion: null },
        {
          organizacion: { id: 'o2', nombre: 'Con plan' },
          suscripcion: {
            id: 's1',
            estado: 'por_vencer',
            plan: { id: 'p1', nombre: 'Programa' },
            version: 2,
            inicioAt: enDias(-20),
            finAt: enDias(3),
            esPrueba: false,
            conRenovacion: true,
          },
        },
      ],
      pagination: { nextCursor: null },
    }));
    const { texto, choose } = await render(SuscripcionesPage, {
      listSuscripciones,
      listPlanes: async () => ({ items: [buildPlan()] }),
    });
    expect(texto()).toContain('Sin suscripción');
    expect(texto()).toContain('Ya renovada');
    await choose('[name=estado]', 'por_vencer');
    await choose('[name=plan]', 'p1');
    expect(listSuscripciones).toHaveBeenLastCalledWith({
      estado: 'por_vencer',
      planId: 'p1',
      conSaldo: null,
      cursor: null,
    });
  });
});

describe('Nueva organización (HU-M505 §1)', () => {
  it('no se crea sin plan, y muestra en su campo lo que rechaza el API', async () => {
    const createOrganizacion = vi.fn(async (_datos: object): Promise<{ id: string }> => {
      throw new ErrorApi('VALIDACION', 400, 'Revisa los campos.', null, [
        { field: 'suscripcion.motivo', code: 'NO_VALIDO', message: 'Falta el motivo.' },
      ]);
    });
    const { click, write, choose, texto } = await render(OrganizacionesPage, {
      listOrganizaciones: async () => ({ items: [], pagination: { nextCursor: null } }),
      listPlanes: async () => ({ items: [buildPlan()] }),
      createOrganizacion,
    });
    await click('Nueva organización');
    await write('[name=nombre]', 'Comunidad nueva');
    await write('[name=duenoNombre]', 'Dora Dueña');
    await write('[name=duenoEmail]', 'dora@example.com');
    await click('Crear e invitar');
    expect(createOrganizacion).not.toHaveBeenCalled();
    expect(texto()).toContain('Elige un plan.');
    await choose('[name=plan]', VERSION_ID);
    await choose('[name=duracion]', 'mensual');
    await click('Crear e invitar');
    expect(createOrganizacion).toHaveBeenCalledWith(
      expect.objectContaining({
        nombre: 'Comunidad nueva',
        suscripcion: expect.objectContaining({ planVersionId: VERSION_ID, opcion: 'mensual' }),
      }),
    );
    expect(texto()).toContain('Falta el motivo.');
  });
});

describe('Extras de una organización (HU-M510)', () => {
  const destinos = [
    {
      tipo: 'suscripcion',
      id: '01980000-0000-7000-8000-0000000000a1',
      nombre: 'Programa',
      estado: 'activa',
      finAt: enDias(20),
      condiciones: CONDICIONES,
    },
    {
      tipo: 'evento',
      id: '01980000-0000-7000-8000-0000000000e1',
      nombre: 'Hackathon',
      estado: 'publicado',
      finAt: enDias(10),
      condiciones: { ...CONDICIONES, duracionMaximaHoras: 24 },
    },
  ] as const;
  const renderExtras = async (items: ExtraFila[], rol?: 'soporte') => {
    const api = {
      listExtras: vi.fn(async () => ({ items, destinos })),
      createExtra: vi.fn(async () => ({ id: 'x2' })),
      annulExtra: vi.fn(async () => undefined),
    };
    const askMotivo = vi.fn(async () => 'Fue un error');
    const pantalla = await render(ExtrasComponent, api, {
      entradas: { organizacionId: 'o1' },
      confirmacion: { askMotivo },
      ...(rol ? { rol } : {}),
    });
    return { api, ...pantalla };
  };

  it('muestra cómo queda, y se lo da al evento', async () => {
    const { api, click, choose, write, find, texto } = await renderExtras([]);
    expect(texto()).toContain('No tiene extras.');
    await click('Dar un extra');
    await choose('[name=tipo-extra]', 'limite');
    // Lo publicado no cambia con uno de la suscripción: ofrece dárselo al evento.
    expect(texto()).toContain('Los eventos ya publicados no cambian');
    await click('Hackathon');
    await choose('[name=condicion]', 'duracionMaximaHoras');
    await write('[name=cantidad]', '12');
    expect(find('[data-testid=como-queda]').textContent).toBe('24 horas → 36 horas');
    await click('Dar el extra');
    expect(texto()).toContain('Cuenta el motivo.');
    expect(api.createExtra).not.toHaveBeenCalled();
    await write('[name=motivo-extra]', 'Hackathon de 36 horas');
    await click('Dar el extra');
    expect(api.createExtra).toHaveBeenCalledWith(
      'o1',
      expect.objectContaining({
        tipo: 'limite',
        condicion: 'duracionMaximaHoras',
        cantidad: 12,
        eventoId: destinos[1].id,
        suscripcionId: null,
        precioAcordado: null,
      }),
      expect.any(String),
    );
  });

  it('un módulo de un evento lleva su plazo, y avisa si termina antes que el evento', async () => {
    const { api, click, choose, toggle, write, texto } = await renderExtras([]);
    await click('Dar un extra');
    await choose('[name=destino]', destinos[1].id);
    await choose('[name=tipo-extra]', 'modulo');
    await toggle('[name=acceso][value=fecha]');
    await write('[name=acceso-hasta]', enDias(3).slice(0, 10).split('-').reverse().join('/'));
    expect(texto()).toContain('El acceso termina antes que el evento');
    await toggle('[name=acceso][value=dias]');
    await write('[name=motivo-extra]', 'Quiere ver sus reportes');
    await click('Dar el extra');
    expect(api.createExtra).toHaveBeenCalledWith(
      'o1',
      expect.objectContaining({ tipo: 'modulo', accesoDias: 30, accesoHasta: null }),
      expect.any(String),
    );
  });

  it('se anula con un motivo; Soporte solo mira', async () => {
    const con = await renderExtras([buildExtra()]);
    expect(con.texto()).toContain('Sin usar: 2');
    await con.click('Anular extra');
    expect(con.api.annulExtra).toHaveBeenCalledWith('x1', 'Fue un error');
    TestBed.resetTestingModule();
    const sin = await renderExtras(
      [buildExtra({ precioAcordado: '5.00', moneda: 'BOB' })],
      'soporte',
    );
    expect(sin.html.querySelectorAll('px-tarjeta button')).toHaveLength(0);
  });
});

describe('Pagos (HU-M509)', () => {
  const entradas = {
    suscripcionId: VERSION_ID,
    concepto: 'Por el plan Programa',
    acordado: { precioAcordado: '8.00', moneda: 'BOB' },
    pagos: [buildPago(), buildPago({ id: 'g2', anulado: { motivo: 'Era de otro', por: 'Ana' } })],
    saldo: { pagado: [{ moneda: 'BOB', monto: '5.00' }], pendiente: '3.00', saldado: false },
  };

  it('propone lo que falta, y una referencia repetida se confirma', async () => {
    const createPago = vi
      .fn<(id: string, datos: object, clave: string) => Promise<{ id: string }>>()
      .mockRejectedValueOnce(
        new ErrorApi('REFERENCIA_REPETIDA', 409, 'Ya hay un pago con esa referencia.', null),
      )
      .mockResolvedValue({ id: 'g3' });
    const confirm = vi.fn(async () => true);
    const { texto, click, choose, write, find, html } = await render(
      PagosComponent,
      { createPago },
      { entradas, confirmacion: { confirm } },
    );
    expect(find('[data-testid=saldo]').textContent?.replace(/\s+/g, ' ')).toContain(
      'Pagado Bs 5,00 de Bs 8,00 · Falta Bs 3,00',
    );
    expect(texto()).toContain('Anulado por Ana: Era de otro');
    // Solo se anula el que vale.
    expect(html.querySelectorAll('details button')).toHaveLength(1);
    await click('Registrar pago');
    expect(find<HTMLInputElement>('[name=monto]').value).toBe('3,00');
    await click('Registrar');
    expect(texto()).toContain('Elige cómo se pagó.');
    await choose('[name=metodo]', 'efectivo');
    await write('[name=referencia]', 'R-7');
    await click('Registrar');
    expect(confirm).toHaveBeenCalled();
    expect(createPago).toHaveBeenCalledTimes(2);
    expect(createPago.mock.calls[1]?.[1]).toMatchObject({
      tipo: 'pago',
      monto: '3.00',
      metodo: 'efectivo',
      aceptaRepetida: true,
    });
  });

  it('la página filtra y totaliza por moneda; Soporte no descarga', async () => {
    const listPagos = vi.fn(async () => ({
      items: [buildPago(), buildPago({ id: 'g2', tipo: 'devolucion' })],
      totales: [{ moneda: 'BOB', pagado: '5.00', devuelto: '5.00', neto: '0.00' }],
      pagination: { nextCursor: null },
    }));
    const api = { listPagos, listOrganizaciones: async () => ({ items: [] }) };
    const { texto, choose, findBoton } = await render(PagosPage, api, { rol: 'soporte' });
    expect(texto()).toContain('Pagado Bs 5,00 · Devuelto Bs 5,00');
    expect(texto()).toContain('Devolución');
    expect(findBoton('Descargar CSV')).toBeUndefined();
    await choose('[name=metodo]', 'usdc');
    expect(listPagos).toHaveBeenLastCalledWith({ metodo: 'usdc', cursor: null });
  });
});

describe('Avisos (HU-M511 §1, HU-M513 §7 y HU-M515 §3.1)', () => {
  it('los cambia solo el principal, y revisa lo escrito', async () => {
    const api = {
      listPlanes: async () => ({ items: [buildPlan()] }),
      getAvisosVencimiento: async () => ({
        dias: [7, 3, 1],
        diasModulos: 7,
        maximoAprobacionesMes: null,
      }),
      updateAvisosVencimiento: vi.fn(async () => undefined),
    };
    const { click, write, texto } = await render(PlanesPage, api);
    expect(texto()).toContain('7, 3, 1 días antes');
    expect(texto()).toContain('sin máximo por mes');
    await click('Cambiar los avisos');
    for (const mal of ['7, x', '3, 3', '0', '']) {
      await write('[name=dias-aviso]', mal);
      await click('Guardar');
    }
    expect(api.updateAvisosVencimiento).not.toHaveBeenCalled();
    await write('[name=dias-aviso]', '2, 10');
    await write('[name=maximo-aprobaciones]', '0');
    await click('Guardar');
    expect(texto()).toContain('Desde 1, o déjalo vacío.');
    await write('[name=maximo-aprobaciones]', '20');
    await write('[name=dias-modulos]', '5');
    await click('Guardar');
    expect(api.updateAvisosVencimiento).toHaveBeenCalledExactlyOnceWith({
      dias: [10, 2],
      diasModulos: 5,
      maximoAprobacionesMes: 20,
    });
    expect(texto()).toContain('hasta 20 por mes');
    TestBed.resetTestingModule();
    const otro = await render(PlanesPage, api, { rol: 'admin' });
    expect(otro.findBoton('Cambiar los avisos')).toBeUndefined();
  });
});
