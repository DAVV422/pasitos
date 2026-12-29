import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { ConfirmacionService } from '@pasitos/panel';
import { ErrorApi } from '@pasitos/web-core';
import { EventoActualService } from './evento.layout';
import { EventosApi } from './eventos-api.service';
import { PersonasApi, type PersonaPanel } from './personas-api.service';
import { PersonasPage } from './personas.page';
import { RetoPersonaComponent } from './reto-persona.component';
import { toDatosReto, VACIO, type ContextoRetos, type FormularioReto } from './retos-vista';

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

const persona = (id: string, nombre: string, cambio: Partial<PersonaPanel> = {}): PersonaPanel => ({
  id,
  nombre,
  cargo: null,
  descripcion: null,
  fotoArchivoId: null,
  enlace: null,
  sponsorId: null,
  papeles: [{ papel: 'mentor', etiqueta: null }],
  actividadIds: [],
  aceptaAt: '2026-12-28T10:00:00Z',
  tieneEntrada: false,
  entrada: null,
  retos: [],
  ...cambio,
});
const ANA = persona('p1', 'Ana Rojas', {
  tieneEntrada: true,
  entrada: { asistenteId: 'a1', codigo: 'PX-1', nombre: 'Ana Rojas', sirve: true },
  retos: [{ id: 'r1', nombre: 'Conoce a Ana', activo: true, escaneos: 3 }],
});
const BETO = persona('p2', 'Beto Paz');
const CARO = persona('p3', 'Caro Sol', {
  tieneEntrada: true,
  entrada: { asistenteId: 'a3', codigo: 'PX-3', nombre: 'Caro Sol', sirve: false },
});

describe('Personas en el panel (HU-M421)', () => {
  const api = {
    list: vi.fn(async () => [ANA, BETO, CARO]),
    create: vi.fn(async () => ({ id: 'nueva' })),
    setEntrada: vi.fn(async () => undefined),
    createEntrada: vi.fn(),
  };
  const confirm = vi.fn(async () => true);

  async function render(miRol = 'dueno') {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: PersonasApi, useValue: api },
        { provide: ConfirmacionService, useValue: { confirm } },
        {
          provide: EventosApi,
          useValue: {
            listContenido: async (_: string, recurso: string) =>
              recurso === 'actividades'
                ? [{ id: 'c1', titulo: 'Charla', inicioAt: '2026-12-05T13:00:00Z' }]
                : [],
          },
        },
        {
          provide: EventoActualService,
          useValue: { evento: signal({ id: 'e1', estado: 'publicado', miRol }) },
        },
      ],
    });
    const fixture = TestBed.createComponent(PersonasPage);
    const settle = async () => {
      await fixture.whenStable();
      await flush();
      await fixture.whenStable();
    };
    await settle();
    return { html: fixture.nativeElement as HTMLElement, settle };
  }
  const boton = (html: Element, texto: string) =>
    [...html.querySelectorAll('button')].find((b) => b.textContent.trim() === texto);
  const click = (elemento: Element | null | undefined) => {
    if (!elemento) throw new Error('No está');
    (elemento as HTMLElement).click();
  };

  beforeEach(() => vi.clearAllMocks());

  it('la lista: su entrada, si ya no sirve, y cuántas personas la escanearon', async () => {
    const { html } = await render();
    const fila = (id: string) => html.querySelector(`[data-fila="${id}"]`);
    expect(fila('p1')?.textContent).toContain('Entrada PX-1');
    expect(fila('p1')?.textContent).toContain('la escanearon 3 personas');
    expect(fila('p2')?.textContent).toContain('Sin entrada');
    expect(fila('p3')?.querySelector('[data-testid="entrada-no-sirve"]')).not.toBeNull();
    expect(html.querySelectorAll('[data-testid="crear-reto-persona"]')).toHaveLength(1);
  });

  it('quien solo mira no puede editar', async () => {
    const { html } = await render('registrador');
    expect(html.textContent).toContain('Ana Rojas');
    expect(boton(html, 'Agregar persona')).toBeUndefined();
    expect(boton(html, 'Borrar')).toBeUndefined();
  });

  it('crear: varios papeles, su charla y el permiso', async () => {
    const { html, settle } = await render();
    click(boton(html, 'Agregar persona'));
    await settle();
    click(html.querySelector('[data-papel="jurado"]'));
    click(html.querySelector('[data-papel="speaker"]'));
    click(html.querySelector('[data-actividad="c1"]'));
    click(html.querySelector('[data-testid="acepta-aparecer"]'));
    await settle();
    html.querySelector('form.pnl-panel__form')?.dispatchEvent(new Event('submit'));
    await settle();
    expect(api.create).toHaveBeenCalledWith(
      'e1',
      expect.objectContaining({
        papeles: [
          { papel: 'speaker', etiqueta: null },
          { papel: 'jurado', etiqueta: null },
        ],
        actividadIds: ['c1'],
        aceptaAparecer: true,
      }),
    );
  });

  it('desvincular a alguien con un reto avisa antes', async () => {
    const { html, settle } = await render();
    click(boton(html, 'Desvincular su entrada'));
    await settle();
    expect(confirm).toHaveBeenCalledWith(
      expect.objectContaining({ texto: expect.stringContaining('«Conoce a Ana»') }),
    );
    expect(api.setEntrada).toHaveBeenCalledWith('p1', null, true);
  });

  it('crear su entrada: si hay alguien parecido, pregunta', async () => {
    api.createEntrada.mockRejectedValueOnce(
      new ErrorApi('ASISTENTE_POSIBLE_DUPLICADO', 409, '', null),
    );
    const { html, settle } = await render();
    click(html.querySelector('[data-testid="vincular-entrada"]'));
    await settle();
    click(boton(html, 'Crear su entrada'));
    await settle();
    click(boton(html, 'Crear entrada'));
    await settle();
    expect(html.querySelector('[data-testid="entrada-duplicada"]')).not.toBeNull();
    api.createEntrada.mockResolvedValueOnce({ codigo: 'PX-9' });
    click(boton(html, 'Crear igual'));
    await settle();
    expect(api.createEntrada).toHaveBeenLastCalledWith('p2', {
      nombre: 'Beto Paz',
      email: null,
      celular: null,
      confirmarDuplicado: true,
    });
  });
});

describe('el reto con una persona (HU-M420)', () => {
  it('sin su entrada no se puede elegir, y lo que cuenta no pasa de las elegidas', async () => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const fixture = TestBed.createComponent(RetoPersonaComponent);
    fixture.componentRef.setInput('form', {
      ...VACIO,
      tipo: 'persona',
      persona: { personaIds: ['p1', 'p4'], cuantas: '2' },
    } satisfies FormularioReto);
    fixture.componentRef.setInput('contexto', {
      personas: [ANA, BETO, persona('p4', 'Dani Luz', { tieneEntrada: true })],
    } as unknown as ContextoRetos);
    fixture.componentRef.setInput('errores', {});
    await fixture.whenStable();
    const html = fixture.nativeElement as HTMLElement;
    const casilla = (id: string) => html.querySelector<HTMLInputElement>(`[data-persona="${id}"]`);
    expect(casilla('p2')?.disabled).toBe(true);
    expect(html.textContent).toContain('Falta vincular su entrada');
    casilla('p4')?.click();
    await fixture.whenStable();
    expect(fixture.componentInstance.form().persona).toEqual({ personaIds: ['p1'], cuantas: '1' });
  });

  it('manda a quién y cuántas; los demás tipos, nada', () => {
    const datos = toDatosReto({
      ...VACIO,
      tipo: 'persona',
      lugarId: 'l1',
      persona: { personaIds: ['p1', 'p4'], cuantas: '2' },
    });
    expect(datos).toMatchObject({
      lugarId: null,
      vecesPorPersona: 2,
      persona: { personaIds: ['p1', 'p4'], cuantas: 2 },
    });
    expect(toDatosReto(VACIO).persona).toBeNull();
  });
});
