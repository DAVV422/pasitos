import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter, Router } from '@angular/router';
import { ConfirmacionService, SesionService, type PedidoMotivo } from '@pasitos/panel';
import { ErrorApi } from '@pasitos/web-core';
import { buildAvisoBloqueo } from './cuentas';
import { ListaCuentasComponent } from './lista-cuentas.component';
import { PlataformaApi, type CuentaDetalle, type CuentaFila } from './plataforma-api.service';
import { UsuarioPage } from './usuario.page';

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

const FILA: CuentaFila = {
  id: 'u1',
  nombre: 'María Núñez',
  email: 'maria@example.com',
  rolPlataforma: null,
  estado: 'activa',
  segundoFactor: true,
  ultimoUsoAt: null,
  organizaciones: 1,
  eventos: 3,
};

function buildCuenta(datos: Partial<CuentaDetalle> = {}): CuentaDetalle {
  return {
    id: 'u1',
    nombre: 'María Núñez',
    email: 'maria@example.com',
    rolPlataforma: null,
    estado: 'activa',
    createdAt: '2026-11-01T12:00:00.000Z',
    ultimoUsoAt: null,
    enEsperaHasta: null,
    segundoFactor: { appDeCodigos: true, passkeys: 2 },
    organizaciones: [
      { id: 'o1', nombre: 'Comunidad Tech', estado: 'activa', participa: true, eventos: 4 },
    ],
    eventos: 1,
    eventosEnCurso: [],
    sesiones: [
      { id: 's1', dispositivo: 'Chrome en Windows', ultimoUsoAt: '2026-11-15T12:00:00.000Z' },
      { id: 's2', dispositivo: null, ultimoUsoAt: '2026-11-15T12:00:00.000Z' },
    ],
    historial: [],
    ...datos,
  };
}

describe('Lista de usuarios (HU-M501)', () => {
  afterEach(() => vi.useRealTimers());

  async function render(
    searchCuentas: (filtros: object) => Promise<unknown>,
    consulta: Record<string, string> = {},
  ) {
    const api = {
      searchCuentas: vi.fn(searchCuentas),
      listOrganizaciones: vi.fn(async () => ({
        items: [{ id: 'o1', nombre: 'Comunidad Tech', slug: 'comunidad-tech' }],
        pagination: { nextCursor: null },
      })),
      getOrganizacion: vi.fn(async () => ({ nombre: 'Comunidad Tech', slug: 'comunidad-tech' })),
    };
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: PlataformaApi, useValue: api },
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { queryParamMap: convertToParamMap(consulta) } },
        },
      ],
    });
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const fixture = TestBed.createComponent(ListaCuentasComponent);
    fixture.detectChanges();
    const html = fixture.nativeElement as HTMLElement;
    const cargando = html.querySelector('[aria-busy="true"]') !== null;
    await flush();
    fixture.detectChanges();
    return { fixture, html, api, navigate, cargando };
  }
  const pagina = (items: readonly CuentaFila[], nextCursor: string | null = null) => ({
    items,
    pagination: { nextCursor },
  });

  it('cargando y después la lista, con dónde participa', async () => {
    const { html, cargando } = await render(async () => pagina([FILA]));
    expect(cargando).toBe(true);
    expect(html.textContent).toContain('Dueño de 1 organización · 3 eventos');
    expect(html.querySelector('a')?.getAttribute('href')).toBe('/usuarios/u1');
  });

  it('sin resultados y con error', async () => {
    const vacia = await render(async () => pagina([]));
    expect(vacia.html.textContent).toContain('No encontramos a nadie');
    TestBed.resetTestingModule();
    const rota = await render(async () => Promise.reject(new Error('sin red')));
    expect(rota.html.textContent).toContain('No pudimos cargar las personas');
    expect(rota.html.textContent).toContain('Reintentar');
  });

  it('lo buscado va en el pedido y nunca en la URL; los filtros sí', async () => {
    const { html, api, navigate } = await render(async () => pagina([FILA]), {
      estado: 'activa',
      organizacion: 'o1',
    });
    expect(api.searchCuentas).toHaveBeenCalledWith({ estado: 'activa', organizacionId: 'o1' });
    expect(html.querySelector<HTMLInputElement>('input[list]')?.value).toBe(
      'Comunidad Tech (comunidad-tech)',
    );
    const buscador = html.querySelector('input[pnlBuscador]') as HTMLInputElement;
    vi.useFakeTimers();
    buscador.value = 'maria@example.com';
    buscador.dispatchEvent(new Event('input'));
    vi.advanceTimersByTime(300);
    vi.useRealTimers();
    expect(api.searchCuentas).toHaveBeenLastCalledWith({
      q: 'maria@example.com',
      estado: 'activa',
      organizacionId: 'o1',
    });
    const rol = html.querySelector('select[aria-label="Rol"]') as HTMLSelectElement;
    rol.value = 'registrador';
    rol.dispatchEvent(new Event('change'));
    expect(navigate).toHaveBeenCalledOnce();
    expect(JSON.stringify(navigate.mock.calls[0]?.[1]?.queryParams)).toBe(
      '{"rol":"registrador","estado":"activa","organizacion":"o1"}',
    );
  });

  it('una respuesta lenta no pisa a la búsqueda siguiente', async () => {
    let resolver: (valor: unknown) => void = () => undefined;
    const { fixture, html, api } = await render(async () => pagina([FILA]));
    api.searchCuentas.mockImplementationOnce(() => new Promise((r) => (resolver = r)));
    const rol = html.querySelector('select[aria-label="Rol"]') as HTMLSelectElement;
    rol.value = 'dueno';
    rol.dispatchEvent(new Event('change'));
    api.searchCuentas.mockResolvedValueOnce(pagina([{ ...FILA, nombre: 'La segunda' }]));
    rol.value = 'soporte';
    rol.dispatchEvent(new Event('change'));
    await flush();
    resolver(pagina([{ ...FILA, nombre: 'La primera' }]));
    await flush();
    fixture.detectChanges();
    expect(html.textContent).toContain('La segunda');
    expect(html.textContent).not.toContain('La primera');
  });
});

describe('Ficha de una persona (HU-M502 y HU-M503)', () => {
  async function render(
    rolPlataforma: 'superadmin' | 'admin' | 'soporte',
    cuenta: CuentaDetalle | ErrorApi | Error = buildCuenta(),
    motivo: string | null = null,
  ) {
    const api = {
      getCuenta: vi.fn(async () => {
        if (cuenta instanceof Error) throw cuenta;
        return cuenta;
      }),
      listEventosDeCuenta: vi.fn(async () => ({
        items: [
          {
            id: 'e1',
            nombre: 'Encuentro de ejemplo',
            estado: 'cerrado',
            inicioAt: '2026-11-21T13:00:00.000Z',
            organizacion: 'Otra comunidad',
            rol: 'financiador',
            participa: false,
            sponsor: 'Empresa de ejemplo',
          },
        ],
        pagination: { nextCursor: null },
      })),
      updateEstadoCuenta: vi.fn(async () => undefined),
    };
    const askMotivo = vi.fn(async (_pedido: PedidoMotivo) => motivo);
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: PlataformaApi, useValue: api },
        { provide: ConfirmacionService, useValue: { askMotivo } },
        { provide: SesionService, useValue: { usuario: signal({ rolPlataforma }) } },
      ],
    });
    const fixture = TestBed.createComponent(UsuarioPage);
    fixture.componentRef.setInput('id', 'u1');
    fixture.detectChanges();
    const html = fixture.nativeElement as HTMLElement;
    const cargando = html.querySelector('[aria-busy="true"]') !== null;
    await flush();
    fixture.detectChanges();
    const acciones = () =>
      [...html.querySelectorAll<HTMLButtonElement>('px-tarjeta button')].map((b) =>
        b.textContent?.trim(),
      );
    return { fixture, html, api, askMotivo, acciones, cargando };
  }

  it('muestra dónde participa y su acceso', async () => {
    const { html, cargando } = await render('admin');
    expect(cargando).toBe(true);
    const texto = html.textContent?.replace(/\s+/g, ' ');
    expect(texto).toContain('Dueño de todos sus eventos (4)');
    expect(texto).toContain('Financiador de Empresa de ejemplo');
    expect(texto).toContain('Ya no participa');
    expect(texto).toContain('App de códigos y 2 passkeys');
    expect(texto).toContain('Sesiones abiertas (2)');
  });

  it('las acciones dependen del rol', async () => {
    const esperadas = {
      soporte: [],
      admin: ['Restablecer su segundo factor'],
      superadmin: ['Restablecer su segundo factor', 'Bloquear'],
    } as const;
    for (const [rol, botones] of Object.entries(esperadas)) {
      const { acciones } = await render(rol as keyof typeof esperadas);
      expect(acciones(), rol).toEqual(botones);
      TestBed.resetTestingModule();
    }
    const principal = await render('superadmin', buildCuenta({ rolPlataforma: 'superadmin' }));
    expect(principal.acciones()).toEqual(['Restablecer su segundo factor']);
  });

  it('bloquear pide el motivo y dice lo que va a pasar', async () => {
    const { html, api, askMotivo } = await render('superadmin', buildCuenta(), 'cuenta robada');
    [...html.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Bloquear')?.click();
    await flush();
    expect(askMotivo.mock.calls[0]?.[0].texto).toContain('Se cerrarán sus 2 sesiones.');
    expect(api.updateEstadoCuenta).toHaveBeenCalledWith('u1', 'bloqueado', 'cuenta robada');
    expect(api.getCuenta).toHaveBeenCalledTimes(2);
  });

  it('con error ofrece reintentar', async () => {
    const { html } = await render('soporte', new Error('sin red'));
    expect(html.textContent).toContain('No pudimos cargar a la persona');
  });

  it('el aviso nombra sus organizaciones y destaca el evento en curso', () => {
    const tranquila = buildAvisoBloqueo(buildCuenta({ organizaciones: [], sesiones: [] }));
    expect(tranquila.texto).not.toContain('dueño');
    expect(tranquila.texto).not.toContain('Se cerrar');
    expect(tranquila.advertencia).toBeUndefined();
    const enCurso = buildAvisoBloqueo(
      buildCuenta({ eventosEnCurso: [{ id: 'e1', nombre: 'Encuentro de ejemplo' }] }),
    );
    expect(enCurso.texto).toContain('Es dueño de Comunidad Tech.');
    expect(enCurso.advertencia).toBe('Tiene un evento en curso: Encuentro de ejemplo.');
  });
});
