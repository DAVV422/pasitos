import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { ErrorApi } from '@pasitos/web-core';
import { AsistenteApi, type EstadoCuestionario } from '../asistente-api.service';
import { getComoSeCompleta, groupRetos, type RetoVista } from '../retos-vista';
import { SesionAsistente } from '../sesion-asistente';
import { CuestionarioRetoComponent, formatDuracion } from './cuestionario-reto.component';
import { formatTiempo } from './cuestionario-intento.component';

const SITUACION: EstadoCuestionario = {
  desbloqueo: null,
  intentosRestantes: 3,
  puedeReintentarAt: null,
  abierto: null,
  claveAbierta: true,
  respondida: false,
  esperandoCupo: false,
  encuestaCerrada: false,
};

function buildReto(
  variante: 'clave' | 'evaluado' | 'encuesta',
  config: object = {},
  situacion: Partial<EstadoCuestionario> = {},
  persona: object = {},
): RetoVista {
  const cuestionario = {
    variante,
    candadoQr: false,
    minutosParaResponder: null,
    aperturaClave: 'horario',
    preguntas: variante === 'clave' ? 0 : 2,
    minimoCorrectas: null,
    tiempoLimiteSegundos: null,
    mostrarCorrectas: 'al_cerrar_el_reto',
    anonima: false,
    ...config,
  };
  return {
    id: 'r1',
    nombre: 'La trivia',
    tipo: 'cuestionario',
    puntos: 20,
    lugar: 'Sala A',
    disponibleHasta: null,
    cuestionario,
    variante,
    candadoQr: cuestionario.candadoQr,
    estadoPersona: {
      id: 'r1',
      estado: 'disponible',
      cuestionario: { ...SITUACION, ...situacion },
      ...persona,
    },
  } as unknown as RetoVista;
}

const PREGUNTAS = ['p1', 'p2'].map((id) => ({
  id,
  texto: `Pregunta ${id}`,
  tipo: 'opcion_unica',
  obligatoria: true,
  escalaMax: null,
  etiquetaMin: null,
  etiquetaMax: null,
  opciones: ['a', 'b'].map((o) => ({ id: `${id}${o}`, texto: `Opción ${o}` })),
}));

describe('responder un cuestionario (HU-M407 a HU-M409)', () => {
  const api = {
    submitClave: vi.fn(),
    startIntento: vi.fn(),
    submitIntento: vi.fn(),
    openEncuesta: vi.fn(),
    submitEncuesta: vi.fn(),
  };
  const sesion = {
    estado: signal({ evento: { estado: 'en_curso', nombrePuntos: 'puntos' }, saldo: 0 }),
    set: vi.fn(),
    refresh: vi.fn(async () => undefined),
  };

  beforeEach(() => {
    for (const f of Object.values(api)) f.mockReset();
    sesion.set.mockReset();
    TestBed.configureTestingModule({
      imports: [CuestionarioRetoComponent],
      providers: [
        provideRouter([]),
        { provide: AsistenteApi, useValue: api },
        { provide: SesionAsistente, useValue: sesion },
      ],
    });
  });
  afterEach(() => vi.useRealTimers());

  async function render(reto: RetoVista, motivo: string | null = null) {
    const fixture = TestBed.createComponent(CuestionarioRetoComponent);
    fixture.componentRef.setInput('reto', reto);
    fixture.componentRef.setInput('zona', 'America/La_Paz');
    fixture.componentRef.setInput('motivo', motivo);
    const html = fixture.nativeElement as HTMLElement;
    const settle = async () => {
      for (let i = 0; i < 6; i++) {
        fixture.detectChanges();
        await new Promise((resolve) => setTimeout(resolve, 0));
      }
      fixture.detectChanges();
    };
    await settle();
    const get = (id: string) => html.querySelector<HTMLElement>(`[data-testid="${id}"]`);
    const click = async (id: string) => {
      const boton = get(id);
      if (!boton) throw new Error(`No está ${id}: ${html.textContent ?? ''}`);
      boton.click();
      await settle();
    };
    return { fixture, html, get, click, settle };
  }

  it('con candado, primero manda a escanear', async () => {
    const reto = buildReto('clave', { candadoQr: true });
    const p = await render(reto);
    expect(p.html.textContent).toContain('Escanea el QR de Sala A para responder.');
    expect(p.get('campo-clave')).toBeNull();
    expect(getComoSeCompleta(reto)).toBe('Escanea el QR en Sala A y escribe la palabra clave');
    p.fixture.componentRef.setInput(
      'reto',
      buildReto('clave', { candadoQr: true }, { desbloqueo: { venceAt: '2030-01-01T15:10:00Z' } }),
    );
    await p.settle();
    expect(p.get('tiempo-candado')?.textContent).toContain('Tienes hasta las 11:10');
    expect(p.get('campo-clave')).not.toBeNull();
  });

  it('la palabra: falla sin perder lo escrito, acierta con el saldo del servidor', async () => {
    api.submitClave
      .mockResolvedValueOnce({ correcta: false, intentosRestantes: 2, puedeReintentarAt: null })
      .mockResolvedValueOnce({ correcta: true, puntos: 20, saldo: 80, intentosRestantes: 2 });
    const p = await render(buildReto('clave'));
    const campo = p.get('campo-clave') as HTMLInputElement;
    campo.value = ' Stelar ';
    campo.dispatchEvent(new Event('input'));
    await p.settle();
    await p.click('enviar-clave');
    expect(api.submitClave.mock.calls[0]?.[1]).toEqual({
      clave: 'Stelar',
      aceptaPerderRuta: false,
    });
    expect(p.get('resultado-cuestionario')?.textContent).toContain('Esa no es la palabra clave.');
    // Hasta saber cómo quedó el reto, no ofrece responder otra vez.
    let listo: () => void = () => undefined;
    sesion.refresh.mockReturnValueOnce(
      new Promise((resolve) => (listo = () => resolve(undefined))),
    );
    await p.click('enviar-clave');
    expect(p.get('resultado-cuestionario')?.textContent).toContain('¡Correcto! +20');
    expect(p.get('enviar-clave')).toBeNull();
    listo();
    await p.settle();
    expect(p.get('enviar-clave')).not.toBeNull();
    expect(sesion.set).toHaveBeenCalledWith(expect.objectContaining({ saldo: 80 }));
  });

  it('si la abre el operador, espera; y dice cuándo puede reintentar', async () => {
    const cerrada = await render(
      buildReto('clave', { aperturaClave: 'manual' }, { claveAbierta: false }),
    );
    expect(cerrada.get('clave-cerrada')).not.toBeNull();
    const espera = await render(
      buildReto('clave', {}, { puedeReintentarAt: '2030-01-01T15:10:30Z' }),
    );
    expect(espera.get('espera-intento')?.textContent).toContain('11:10:30');
    expect(espera.get('campo-clave')).toBeNull();
  });

  it('en una ruta en orden pregunta antes y manda otra vez solo si acepta', async () => {
    api.startIntento
      .mockRejectedValueOnce(
        new ErrorApi('RETO_FUERA_DE_ORDEN', 422, '', null, [], {
          puntos: 20,
          rutas: [{ nombre: 'La ruta', puntos: 50 }],
        }),
      )
      .mockResolvedValueOnce({ intentoId: 'i1', segundosRestantes: null, preguntas: PREGUNTAS });
    const p = await render(buildReto('evaluado'));
    await p.click('empezar-intento');
    expect(p.get('fuera-de-orden')?.textContent).toContain('pierdes la ruta «La ruta» (+50)');
    p.get('fuera-de-orden')?.querySelectorAll('button')[1]?.click();
    await p.settle();
    expect(api.startIntento.mock.calls.map((c) => c[1].aceptaPerderRuta)).toEqual([false, true]);
    expect(api.startIntento.mock.calls[0]?.[2]).not.toBe(api.startIntento.mock.calls[1]?.[2]);
    expect(p.get('progreso-preguntas')?.textContent).toContain('1 de 2');
  });

  it('las preguntas: más tiempo, ir y volver, avisa las que faltan y envía', async () => {
    api.startIntento.mockResolvedValue({
      intentoId: 'i2',
      segundosRestantes: 120,
      preguntas: PREGUNTAS,
    });
    api.submitIntento.mockResolvedValue({
      aprobado: false,
      vencido: false,
      correctas: 1,
      total: 2,
      puntos: 0,
      saldo: null,
      sinPuntos: null,
      intentosRestantes: 1,
    });
    const p = await render(buildReto('evaluado', { tiempoLimiteSegundos: 60, minimoCorrectas: 1 }));
    expect(p.get('de-que-se-trata')?.textContent).toBe(
      'Son 2 preguntas. Necesitas 1 correcta. Tienes 1 minuto desde que empiezas.',
    );
    await p.click('mas-tiempo');
    expect(p.get('de-que-se-trata')?.textContent).toContain('Tienes 2 minutos');
    await p.click('empezar-intento');
    expect(api.startIntento.mock.calls[0]?.[1]).toMatchObject({ masTiempo: true });
    expect(p.get('tiempo')?.textContent).toMatch(/2:00|1:59/);
    await p.click('siguiente-pregunta');
    p.html.querySelectorAll<HTMLInputElement>('input')[1]?.click();
    await p.settle();
    expect(p.get('faltan-preguntas')?.textContent).toContain('Te falta 1 pregunta.');
    await p.click('enviar-intento');
    expect(api.submitIntento.mock.calls[0]?.[1]).toEqual([
      { preguntaId: 'p2', opcionIds: ['p2b'] },
    ]);
    expect(p.get('resultado-cuestionario')?.textContent).toContain(
      'Esta vez no: 1 de 2 correctas.',
    );
  });

  it('sin red reintenta con la misma clave y no pierde las respuestas', async () => {
    const sinRed = new ErrorApi('SIN_CONEXION', 0, 'Sin conexión', null);
    api.startIntento.mockResolvedValue({
      intentoId: 'i3',
      segundosRestantes: null,
      preguntas: PREGUNTAS.slice(0, 1),
    });
    api.submitIntento.mockRejectedValue(sinRed);
    const p = await render(buildReto('evaluado'));
    await p.click('empezar-intento');
    p.html.querySelector<HTMLInputElement>('input')?.click();
    await p.settle();
    await p.click('enviar-intento');
    // Vuelve la red en cada espera: los tres reintentos y el aviso.
    for (let i = 0; i < 3; i++) {
      dispatchEvent(new Event('online'));
      await p.settle();
    }
    expect(p.get('enviando-respuestas')?.textContent).toContain('Falta enviar tus respuestas');
    api.submitIntento.mockResolvedValue({
      aprobado: true,
      correctas: 1,
      total: 1,
      puntos: 20,
      saldo: 20,
      sinPuntos: null,
    });
    dispatchEvent(new Event('online'));
    await p.settle();
    expect(p.get('resultado-cuestionario')?.textContent).toContain('¡Correcto! +20');
    const envios = api.submitIntento.mock.calls;
    expect(new Set(envios.map((c) => c[2])).size).toBe(1);
    expect(envios.at(-1)?.[1]).toEqual([{ preguntaId: 'p1', opcionIds: ['p1a'] }]);
  });

  it('la encuesta: marca las que faltan, dice que es anónima y no promete puntos si se agotó', async () => {
    api.openEncuesta.mockResolvedValue({
      anonima: true,
      daPuntos: false,
      preguntas: [PREGUNTAS[0], { ...PREGUNTAS[1], tipo: 'texto_corto', obligatoria: false }],
    });
    api.submitEncuesta.mockResolvedValue({ puntos: 0, saldo: null, esperandoCupo: true });
    const p = await render(buildReto('encuesta', { anonima: true }, {}, { estado: 'agotado' }));
    expect(p.get('es-anonima')?.textContent).toContain('sin nombres cuando cierre la encuesta');
    await p.click('abrir-encuesta');
    expect(p.get('encuesta-sin-puntos')).not.toBeNull();
    expect(p.html.textContent).toContain('No escribas datos personales.');
    await p.click('enviar-encuesta');
    expect(api.submitEncuesta).not.toHaveBeenCalled();
    expect(p.html.textContent).toContain('Falta responder esta pregunta.');
    p.html.querySelector<HTMLInputElement>('input')?.click();
    await p.settle();
    await p.click('enviar-encuesta');
    expect(api.submitEncuesta.mock.calls[0]?.[1].respuestas).toHaveLength(1);
    expect(p.get('resultado-cuestionario')?.textContent).toContain('Gracias por responder.');
  });

  it('dónde cae en la lista y cómo se dicen los tiempos', () => {
    const respondida = buildReto('encuesta', {}, { respondida: true }, { estado: 'agotado' });
    const sinIntentos = buildReto('evaluado', {}, { intentosRestantes: 0 });
    const g = groupRetos([respondida, sinIntentos, buildReto('clave')]);
    expect([g.porHacer.length, g.completados.length, g.cerrados.length]).toEqual([1, 1, 1]);
    expect([formatDuracion(30), formatDuracion(60), formatDuracion(300)]).toEqual([
      '30 segundos',
      '1 minuto',
      '5 minutos',
    ]);
    expect([formatTiempo(65), formatTiempo(9)]).toEqual(['1:05', '0:09']);
  });
});
