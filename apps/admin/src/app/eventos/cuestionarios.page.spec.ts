import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { ConfirmacionService } from '@pasitos/panel';
import { ErrorApi } from '@pasitos/web-core';
import { CuestionariosApi, type ResultadosPanel } from './cuestionarios-api.service';
import { EventoActualService } from './evento.layout';
import { EventosApi, type RetoPanel } from './eventos-api.service';
import { GruposApi } from './grupos-api.service';
import { PersonasApi } from './personas-api.service';
import { RetosPage } from './retos.page';
import { toDatosReto, toFormularioReto, VACIO, type FormularioReto } from './retos-vista';

const LUGAR = { id: 'l1', nombre: 'Sala A' };

function buildReto(cambios: Partial<RetoPanel> = {}): RetoPanel {
  return {
    ...toDatosReto({ ...VACIO, nombre: 'Trivia', tipo: 'cuestionario' }),
    id: 'r1',
    numero: 1,
    rotacionSegundos: 30,
    estado: 'desactivado',
    entregados: 0,
    registradoEnStellar: false,
    ...cambios,
  } as RetoPanel;
}

const RESULTADOS: ResultadosPanel = {
  variante: 'encuesta',
  anonima: true,
  cerrada: false,
  reservado: 'anonima',
  respuestas: 3,
  apuradas: 0,
  intentaron: null,
  aprobaron: null,
  promedio: null,
  masTiempo: 0,
  masFallada: null,
  preguntas: [],
};

describe('Cuestionarios en el panel (T-M406 a HU-M410)', () => {
  let retos: RetoPanel[];
  const createReto = vi.fn();
  const cuestionarios = {
    getContenido: vi.fn(),
    replaceContenido: vi.fn(),
    getResultados: vi.fn(),
    closeEncuesta: vi.fn(),
  };
  const confirm = vi.fn();

  beforeEach(async () => {
    retos = [];
    createReto.mockReset().mockImplementation(async (_: string, datos: Partial<RetoPanel>) => {
      const creado = buildReto({ ...datos, id: 'n1' });
      retos = [creado];
      return creado;
    });
    const vacio = { version: 0, claves: [], preguntas: [], respondiendoAhora: 0 };
    cuestionarios.getContenido.mockReset().mockResolvedValue({ ...vacio, conRespuestas: false });
    cuestionarios.replaceContenido.mockReset().mockResolvedValue({ ...vacio, version: 1 });
    cuestionarios.getResultados.mockReset().mockResolvedValue(RESULTADOS);
    cuestionarios.closeEncuesta.mockReset().mockResolvedValue({ cerradaAt: '' });
    confirm.mockReset().mockResolvedValue(true);
    await TestBed.configureTestingModule({
      imports: [RetosPage],
      providers: [
        provideRouter([]),
        {
          provide: EventosApi,
          useValue: {
            listRetos: async () => retos,
            listContenido: async (_: string, que: string) => (que === 'lugares' ? [LUGAR] : []),
            listMiembros: async () => [],
            createReto,
          },
        },
        { provide: CuestionariosApi, useValue: cuestionarios },
        { provide: ConfirmacionService, useValue: { confirm } },
        { provide: GruposApi, useValue: { list: async () => [] } },
        { provide: PersonasApi, useValue: { list: async () => [] } },
        {
          provide: EventoActualService,
          useValue: {
            refreshUso: async () => undefined,
            evento: signal({ id: 'e1', slug: 'feria', estado: 'en_curso', miRol: 'dueno' }),
          },
        },
      ],
    }).compileComponents();
  });

  async function render() {
    const fixture = TestBed.createComponent(RetosPage);
    const html = fixture.nativeElement as HTMLElement;
    const settle = async () => {
      for (let i = 0; i < 3; i++) {
        fixture.detectChanges();
        await new Promise((resolve) => setTimeout(resolve, 0));
      }
      fixture.detectChanges();
    };
    await settle();
    const get = <T extends HTMLElement>(selector: string) => {
      const elemento = html.querySelector<T>(selector);
      if (!elemento) throw new Error(`No está ${selector}`);
      return elemento;
    };
    return {
      html,
      get,
      settle,
      click: async (selector: string) => {
        get(selector).click();
        await settle();
      },
      escribir: async (elemento: Element | null | undefined, valor: string) => {
        const control = elemento as HTMLInputElement;
        control.value = valor;
        control.dispatchEvent(new Event(control.tagName === 'SELECT' ? 'change' : 'input'));
        await settle();
      },
      enviar: async (panel: string) => {
        get(`${panel} form`).dispatchEvent(new Event('submit', { cancelable: true }));
        await settle();
      },
      boton: async (texto: string) => {
        const b = [...html.querySelectorAll('button')].find((x) => x.textContent?.trim() === texto);
        if (!b) throw new Error(`No está ${texto}`);
        b.click();
        await settle();
      },
    };
  }

  it('crea una palabra clave con candado y sigue con escribir la palabra', async () => {
    const p = await render();
    await p.boton('Nuevo reto');
    [...p.html.querySelectorAll('label.pnl-opcion')]
      .find((l) => l.querySelector('.pnl-opcion__titulo')?.textContent === 'Cuestionario')
      ?.querySelector<HTMLInputElement>('input[name=tipo]')
      ?.click();
    await p.settle();
    await p.escribir(p.html.querySelector('input[maxlength="80"]'), 'La palabra');
    await p.escribir(p.html.querySelector('input[max="1000"]'), '60');
    expect(p.html.querySelector('[data-testid=aviso-whatsapp]')).not.toBeNull();
    await p.click('[data-testid=candado-qr]');
    expect(p.html.querySelector('[data-testid=aviso-whatsapp]')).toBeNull();
    await p.click('[data-testid=candado-sin-limite]');
    expect(p.html.textContent).toContain('se podrá responder desde otro lugar');
    await p.click('[data-testid=abre-operador]');
    await p.escribir(p.html.querySelector('[data-testid=lugar-cuestionario]'), 'l1');
    await p.enviar('adm-reto-formulario');
    expect(createReto.mock.calls[0]?.[1]).toMatchObject({
      tipo: 'cuestionario',
      activo: false,
      lugarId: 'l1',
      cuestionario: {
        variante: 'clave',
        candadoQr: true,
        minutosParaResponder: null,
        aperturaClave: 'manual',
        anonima: false,
      },
    });

    await p.enviar('adm-cuestionario-contenido');
    expect(cuestionarios.replaceContenido).not.toHaveBeenCalled();
    expect(p.html.textContent).toContain('Escribe la palabra clave.');
    await p.escribir(p.html.querySelector('[data-testid=palabra-clave]'), 'Stellar');
    await p.enviar('adm-cuestionario-contenido');
    expect(cuestionarios.replaceContenido).toHaveBeenCalledWith('n1', {
      version: 0,
      claves: ['Stellar'],
      preguntas: [],
    });
  });

  it('escribe preguntas: pide la correcta, ordena con botones y no manda ids inventados', async () => {
    retos = [
      buildReto({
        cuestionario: { ...(buildReto().cuestionario ?? {}), variante: 'evaluado' } as never,
      }),
    ];
    const p = await render();
    await p.click('[data-testid=editar-contenido]');
    const textos = () => [...p.html.querySelectorAll('[data-testid=texto-pregunta]')];
    const opciones = () => [...p.html.querySelectorAll('[data-testid=opcion]')];
    await p.escribir(textos()[0], '¿Cuál es la capital?');
    await p.escribir(opciones()[0], 'Sucre');
    await p.escribir(opciones()[1], 'Oruro');
    await p.enviar('adm-cuestionario-contenido');
    expect(cuestionarios.replaceContenido).not.toHaveBeenCalled();
    expect(p.html.textContent).toContain('Revisa la pregunta 1.');
    await p.click('[data-testid=correcta]');
    await p.click('[data-testid=agregar-pregunta]');
    await p.escribir(textos()[1], '¿Vino Ana?');
    await p.escribir(p.html.querySelectorAll('[data-testid=tipo-pregunta]')[1], 'si_no');
    p.html.querySelectorAll<HTMLElement>('[data-testid=correcta]')[2]?.click();
    await p.settle();
    await p.click('[aria-label="Subir la pregunta 2"]');
    await p.enviar('adm-cuestionario-contenido');
    const enviado = cuestionarios.replaceContenido.mock.calls[0]?.[1];
    expect(enviado.preguntas).toMatchObject([
      {
        texto: '¿Vino Ana?',
        opciones: [
          { texto: 'Sí', esCorrecta: true },
          { texto: 'No', esCorrecta: false },
        ],
      },
      { opciones: [{ texto: 'Sucre', esCorrecta: true }, { texto: 'Oruro' }] },
    ]);
    expect(JSON.stringify(enviado)).not.toContain('"id"');
  });

  it('si otra persona lo cambió, no pierde lo escrito y ofrece cargar lo último', async () => {
    retos = [buildReto()];
    cuestionarios.replaceContenido.mockRejectedValue(
      new ErrorApi('CONTENIDO_CAMBIADO', 409, 'Otra persona lo cambió.', null),
    );
    const p = await render();
    await p.click('[data-testid=editar-contenido]');
    await p.escribir(p.html.querySelector('[data-testid=palabra-clave]'), 'Stellar');
    await p.enviar('adm-cuestionario-contenido');
    expect(p.html.textContent).toContain('Cargar lo último');
    expect(p.get<HTMLInputElement>('[data-testid=palabra-clave]').value).toBe('Stellar');
  });

  it('una anónima abierta dice solo cuántas van; cerrarla avisa que es definitivo', async () => {
    retos = [
      buildReto({
        cuestionario: { ...buildReto().cuestionario, variante: 'encuesta', anonima: true } as never,
      }),
    ];
    const p = await render();
    await p.click('[data-testid=ver-resultados]');
    expect(p.get('[data-testid=cuantas-respuestas]').textContent).toContain('3 respuestas');
    expect(p.html.querySelector('[data-testid=reservada]')).not.toBeNull();
    expect(p.html.querySelector('[data-testid=descargar-resultados]')).toBeNull();
    cuestionarios.getResultados.mockResolvedValue({
      ...RESULTADOS,
      cerrada: true,
      reservado: null,
      preguntas: [
        {
          id: 'p1',
          texto: '¿Volverías?',
          tipo: 'si_no',
          respondieron: 3,
          aciertos: null,
          promedio: null,
          barras: [{ texto: 'Sí', total: 2, porcentaje: 67, esCorrecta: false }],
          textos: [],
        },
      ],
    });
    await p.click('[data-testid=cerrar-encuesta]');
    expect(confirm.mock.calls[0]?.[0].texto).toContain('no se puede volver a abrir');
    expect(cuestionarios.closeEncuesta).toHaveBeenCalledWith('r1');
    expect(p.get('[data-testid=resultado-pregunta]').textContent).toMatch(/2\s*·\s*67%/);
    expect(p.html.querySelector('[data-testid=descargar-resultados]')).not.toBeNull();
  });

  it('lo que no es de esa forma no se guarda, y el formulario vuelve igual', () => {
    const form: FormularioReto = {
      ...VACIO,
      tipo: 'cuestionario',
      cuestionario: {
        ...VACIO.cuestionario,
        variante: 'evaluado',
        anonima: true,
        abreOperador: true,
        tiempoLimite: '60',
        minimoCorrectas: '2',
      },
    };
    const datos = toDatosReto(form);
    expect(datos.cuestionario).toMatchObject({
      anonima: false,
      aperturaClave: 'horario',
      tiempoLimiteSegundos: 60,
      minimoCorrectas: 2,
    });
    const otra = toFormularioReto(buildReto({ ...datos } as never));
    expect(toDatosReto(otra).cuestionario).toEqual(datos.cuestionario);
    // Vacío no es «sin límite»: el servidor lo rechaza.
    const vacio = { ...form.cuestionario, candadoQr: true, minutosParaResponder: '' };
    expect(toDatosReto({ ...form, cuestionario: vacio }).cuestionario?.minutosParaResponder).toBe(
      0,
    );
  });
});
