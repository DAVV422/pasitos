import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { ContextoEventoService } from '@pasitos/panel';
import { EnVivoService } from '@pasitos/web-core';
import { EventoActualService } from './evento.layout';
import { PuertaApi, type AlertaPuerta, type FichaPuerta } from './puerta-api.service';
import { PuertaPage } from './puerta.page';

function buildFicha(datos: Partial<FichaPuerta> = {}): FichaPuerta {
  return {
    id: 'a1',
    codigo: 'A-001',
    nombre: 'Persona Uno',
    email: 'uno@example.com',
    celular: null,
    estado: 'registrado',
    saldo: 0,
    dispositivo: null,
    historial: [],
    checkIn: null,
    grupos: [],
    carnet: null,
    sacado: null,
    ...datos,
  };
}

const ALERTA = {
  id: 'al1',
  tipo: 'no_fui_yo',
  estado: 'abierta',
  prioridad: 'normal',
  at: '2026-11-21T13:15:00.000Z',
  asistente: { id: 'a1', nombre: 'Persona Uno', codigo: 'A-001' },
  atendidaPor: null,
  queNoReconoce: 'No reconoce un canje',
  desde: null,
} as unknown as AlertaPuerta;

const PRESENTE = buildFicha({
  estado: 'presente',
  checkIn: { at: '2026-11-21T13:15:00.000Z', por: null },
});

describe('PuertaPage (T-M309)', () => {
  const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

  async function render(
    rol = 'dueno',
    api: Record<string, unknown> = {},
    alertas = [] as unknown[],
  ) {
    const canal = new Map<string, (aviso: { datos: unknown }) => void>();
    const servicio = {
      getResumen: vi.fn(async () => ({ presentes: 3, total: 10, registrosRestantes: null })),
      listAlertas: vi.fn(async () => alertas),
      listLoQueSeHizo: vi.fn(async () => []),
      getFicha: vi.fn(async () => buildFicha()),
      search: vi.fn(async () => [
        { id: 'a1', codigo: 'A-001', nombre: 'Persona Uno', email: null, estado: 'registrado' },
      ]),
      register: vi.fn(async () => PRESENTE),
      undo: vi.fn(async () => buildFicha()),
      attendAlerta: vi.fn(async () => undefined),
      resolveAlerta: vi.fn(async () => undefined),
      ...api,
    };
    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({
      imports: [PuertaPage],
      providers: [
        provideRouter([]),
        { provide: PuertaApi, useValue: servicio },
        {
          provide: EnVivoService,
          useValue: { connect: () => ({ on: canal.set.bind(canal), estado: signal('conectado') }) },
        },
        {
          provide: ContextoEventoService,
          useValue: {
            rol: signal(rol),
            canDo: (p: string) => rol === 'dueno' && p !== 'bitacora.read',
          },
        },
        {
          provide: EventoActualService,
          useValue: {
            evento: signal({ id: 'e1', zonaHoraria: 'America/La_Paz', reglas: {}, miRol: rol }),
          },
        },
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(PuertaPage);
    const html = fixture.nativeElement as HTMLElement;
    const settle = async () => {
      fixture.detectChanges();
      await flush();
      fixture.detectChanges();
    };
    const click = async (texto: string) => {
      const boton = [...html.querySelectorAll<HTMLButtonElement>('button')].find((b) =>
        b.textContent?.trim().startsWith(texto),
      );
      if (!boton) throw new Error(`No hay un botón «${texto}»`);
      boton.click();
      await settle();
    };
    await settle();
    return { html, servicio, settle, click, canal };
  }

  async function openFicha(vista: Awaited<ReturnType<typeof render>>) {
    const campo = vista.html.querySelector<HTMLInputElement>('input[type="search"]');
    if (!campo) throw new Error('No hay buscador');
    campo.value = 'per';
    campo.dispatchEvent(new Event('input'));
    await new Promise((resolve) => setTimeout(resolve, 300));
    await vista.settle();
    await vista.click('Persona Uno');
  }

  it('busca, abre la ficha y marca presente; el contador sube', async () => {
    const vista = await render();
    expect(vista.html.querySelector('[data-testid="contador"]')?.textContent).toContain('3');
    await openFicha(vista);
    expect(vista.servicio.search).toHaveBeenCalledWith('e1', 'per');
    expect(vista.html.querySelector('[data-testid="nombre"]')?.textContent).toContain(
      'Persona Uno',
    );
    await vista.click('Marcar presente');
    expect(vista.servicio.register).toHaveBeenCalledWith('a1', 'busqueda');
    expect(vista.html.querySelector('[data-testid="contador"]')?.textContent).toContain('4');
    expect(vista.html.textContent).toContain('Presente desde las 09:15');
  });

  it('deshacer pide el motivo; si falla, muestra el error y el motivo no se pierde', async () => {
    const undo = vi.fn(async () => {
      throw new Error('falló');
    });
    const vista = await render('dueno', { getFicha: async () => PRESENTE, undo });
    await openFicha(vista);
    await vista.click('Deshacer el check-in');
    const motivos = vista.html.querySelectorAll<HTMLTextAreaElement>('textarea');
    const motivo = motivos[motivos.length - 1];
    if (!motivo) throw new Error('No hay motivo');
    motivo.value = 'Se marcó por error';
    motivo.dispatchEvent(new Event('input'));
    await vista.settle();
    const botones = [...vista.html.querySelectorAll<HTMLButtonElement>('button')];
    botones.filter((b) => b.textContent?.trim() === 'Deshacer')[0]?.click();
    await vista.settle();
    expect(undo).toHaveBeenCalledWith('a1', 'Se marcó por error');
    expect(vista.html.querySelector('px-aviso')).not.toBeNull();
    expect(motivo.value).toBe('Se marcó por error');
  });

  it('un registrador no puede deshacer ni sacar', async () => {
    const vista = await render('registrador', { getFicha: async () => PRESENTE });
    await openFicha(vista);
    expect(vista.html.querySelector('[data-testid="abrir-sacar"]')).toBeNull();
    const botones = [...vista.html.querySelectorAll('button')].map((b) => b.textContent?.trim());
    expect(botones).not.toContain('Deshacer el check-in');
  });

  it('atiende un «No fui yo» y, siendo registrador, lo pasa a un coorganizador', async () => {
    const vista = await render('registrador', {}, [ALERTA]);
    expect(vista.html.querySelector('[data-testid="aviso"]')?.textContent).toContain(
      'No reconoce un canje',
    );
    await vista.click('Atender');
    expect(vista.servicio.attendAlerta).toHaveBeenCalledWith('al1');
    await vista.click('Pasar a un coorganizador');
    expect(vista.servicio.resolveAlerta).toHaveBeenCalledWith('al1', { resolucion: 'derivar' });
    expect(vista.html.querySelector('[aria-label="Atender el aviso"]')).toBeNull();
  });

  it('si otra persona del equipo la saca, la ficha abierta se vuelve a pedir', async () => {
    const vista = await render();
    await openFicha(vista);
    vista.servicio.getFicha.mockClear();
    vista.canal.get('asistente.sacado')?.({ datos: { asistenteId: 'otra' } });
    expect(vista.servicio.getFicha).not.toHaveBeenCalled();
    vista.canal.get('asistente.sacado')?.({ datos: { asistenteId: 'a1' } });
    expect(vista.servicio.getFicha).toHaveBeenCalledWith('a1');
  });
});
