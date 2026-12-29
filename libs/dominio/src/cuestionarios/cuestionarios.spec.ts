import { isA13 } from '../alertas/reglas';
import { isClaveAbierta, isClaveCorrecta, normalizeClave } from './claves';
import {
  correctIntento,
  getErrorPregunta,
  getErrorRespuesta,
  isRespuestaCorrecta,
} from './correccion';
import { esquemaConfigCuestionario, esquemaContenidoCuestionario } from './esquemas';
import {
  getResumenIntentos,
  getVenceIntento,
  isIntentoVencido,
  pickPreguntas,
  shuffle,
  type IntentoHecho,
} from './intentos';
import {
  buildResultadoPregunta,
  getMasFallada,
  isApurada,
  isEncuestaCerrada,
  isResultadoReservado,
  type EnvioResultado,
} from './resultados';
import { toPreguntaApp, type PreguntaPanel } from './tipos';

const AHORA = new Date('2026-12-01T15:00:00Z');
const en = (segundos: number) => new Date(AHORA.getTime() + segundos * 1000);

function pregunta(datos: Partial<PreguntaPanel> = {}): PreguntaPanel {
  return {
    id: 'p1',
    texto: '¿Cuál es?',
    tipo: 'opcion_unica',
    obligatoria: true,
    escalaMax: null,
    etiquetaMin: null,
    etiquetaMax: null,
    opciones: [
      { id: 'a', texto: 'A', esCorrecta: true },
      { id: 'b', texto: 'B', esCorrecta: false },
      { id: 'c', texto: 'C', esCorrecta: false },
    ],
    aceptadas: [],
    ...datos,
  };
}

describe('palabra clave (HU-M407)', () => {
  it.each([
    ['¡Stellár!', 'stellar'],
    ['  Mucho   ESPACIO ', 'mucho espacio'],
    ['Año-Nuevo', 'ano nuevo'],
    ['¿¡!?', ''],
  ])('%s se compara como «%s»', (texto, esperado) => {
    expect(normalizeClave(texto)).toBe(esperado);
  });

  it('acierta con cualquiera de las aceptadas y nunca con una vacía', () => {
    expect(isClaveCorrecta('SOROBAN.', ['stellar', 'soroban'])).toBe(true);
    expect(isClaveCorrecta('soro', ['soroban'])).toBe(false);
    expect(isClaveCorrecta('!!!', [''])).toBe(false);
  });

  it('no deja guardar dos que son la misma ni una que quede vacía', () => {
    const guardar = (claves: string[]) =>
      esquemaContenidoCuestionario.safeParse({ version: 0, claves }).success;
    expect(guardar(['Stellar', 'Soroban'])).toBe(true);
    expect(guardar(['Stellar', 'stellár'])).toBe(false);
    expect(guardar(['¿?'])).toBe(false);
  });

  it('por horario está siempre abierta; con operador, hasta su hora', () => {
    expect(isClaveAbierta({ aperturaClave: 'horario', claveAbiertaHasta: null }, AHORA)).toBe(true);
    expect(isClaveAbierta({ aperturaClave: 'manual', claveAbiertaHasta: null }, AHORA)).toBe(false);
    expect(isClaveAbierta({ aperturaClave: 'manual', claveAbiertaHasta: en(1) }, AHORA)).toBe(true);
    expect(isClaveAbierta({ aperturaClave: 'manual', claveAbiertaHasta: AHORA }, AHORA)).toBe(
      false,
    );
  });

  it('A13: más de 5', () => {
    expect([isA13(5), isA13(6)]).toEqual([false, true]);
  });
});

describe('corrección (T-M406)', () => {
  it('una opción: la correcta, y solo una', () => {
    expect(isRespuestaCorrecta(pregunta(), { preguntaId: 'p1', opcionIds: ['a'] })).toBe(true);
    expect(isRespuestaCorrecta(pregunta(), { preguntaId: 'p1', opcionIds: ['b'] })).toBe(false);
    expect(getErrorRespuesta(pregunta(), { preguntaId: 'p1', opcionIds: ['a', 'b'] })).toBe(
      'Elige una sola opción.',
    );
  });

  it('varias opciones: exactamente las correctas', () => {
    const p = pregunta({
      tipo: 'opcion_multiple',
      opciones: pregunta().opciones.map((o) => ({ ...o, esCorrecta: o.id !== 'b' })),
    });
    const con = (opcionIds: string[]) => isRespuestaCorrecta(p, { preguntaId: 'p1', opcionIds });
    expect(con(['c', 'a'])).toBe(true);
    expect(con(['a'])).toBe(false);
    expect(con(['a', 'b', 'c'])).toBe(false);
    expect(con([])).toBe(false);
    expect(con(['a', 'a', 'c'])).toBe(false);
    expect(con(['a', 'c', 'de-otra'])).toBe(false);
  });

  it('texto corto: como la palabra clave', () => {
    const p = pregunta({ tipo: 'texto_corto', opciones: [], aceptadas: ['La Paz'] });
    expect(isRespuestaCorrecta(p, { preguntaId: 'p1', texto: ' la paz. ' })).toBe(true);
    expect(isRespuestaCorrecta(p, { preguntaId: 'p1', texto: '' })).toBe(false);
  });

  it('una escala tiene sus valores', () => {
    const p = pregunta({ tipo: 'escala', opciones: [], escalaMax: 5 });
    expect(getErrorRespuesta(p, { preguntaId: 'p1', valor: 5 })).toBeNull();
    expect(getErrorRespuesta(p, { preguntaId: 'p1', valor: 6 })).not.toBeNull();
    expect(getErrorRespuesta(p, { preguntaId: 'p1', valor: 2.5 })).not.toBeNull();
  });

  it('aprueba con el mínimo; sin mínimo, con todas; en blanco no suma', () => {
    const preguntas = ['p1', 'p2', 'p3'].map((id) => pregunta({ id }));
    const respuestas = [
      { preguntaId: 'p1', opcionIds: ['a'] },
      { preguntaId: 'p2', opcionIds: ['a'] },
    ];
    expect(correctIntento(preguntas, respuestas, 2)).toMatchObject({
      correctas: 2,
      aprobado: true,
    });
    expect(correctIntento(preguntas, respuestas, null).aprobado).toBe(false);
    expect(correctIntento([], [], null).aprobado).toBe(false);
  });

  it('qué preguntas no se pueden guardar', () => {
    const sin = pregunta({ opciones: [{ id: 'a', texto: 'A', esCorrecta: false }] });
    expect(getErrorPregunta(sin, 'encuesta')).toContain('opciones');
    const dos = pregunta().opciones.map((o) => ({ ...o, esCorrecta: o.id !== 'b' }));
    expect(getErrorPregunta(pregunta({ opciones: dos }), 'evaluado')).toContain('una sola');
    expect(getErrorPregunta(pregunta(), 'evaluado')).toBeNull();
    expect(getErrorPregunta(pregunta(), 'encuesta')).toBeNull();
    expect(getErrorPregunta(pregunta({ tipo: 'escala', opciones: [] }), 'evaluado')).not.toBeNull();
    expect(getErrorPregunta(pregunta({ tipo: 'texto_corto', opciones: [] }), 'evaluado')).toContain(
      'aceptada',
    );
  });

  it('lo que ve la app no dice nada de las correctas', () => {
    const vista = JSON.stringify(toPreguntaApp(pregunta({ aceptadas: ['secreto'] }), ['c', 'a']));
    expect(vista).not.toMatch(/correcta|aceptadas|secreto/i);
    expect(toPreguntaApp(pregunta(), ['c', 'a', 'b']).opciones.map((o) => o.id)).toEqual([
      'c',
      'a',
      'b',
    ]);
  });
});

describe('intentos (HU-M408)', () => {
  const sinLimite = { tiempoLimiteSegundos: null, candadoQr: false, minutosParaResponder: null };
  const datos = { ahora: AHORA, masTiempo: false, desbloqueoVenceAt: null };

  it('cuándo vence: por el tiempo límite, por el candado o con el reto', () => {
    expect(getVenceIntento({ ...sinLimite, tiempoLimiteSegundos: 60 }, datos)).toEqual(en(60));
    expect(
      getVenceIntento({ ...sinLimite, tiempoLimiteSegundos: 60 }, { ...datos, masTiempo: true }),
    ).toEqual(en(120));
    const candado = { ...sinLimite, candadoQr: true, minutosParaResponder: 10 };
    const desde = { ...datos, desbloqueoVenceAt: en(300) };
    expect(getVenceIntento(candado, desde)).toEqual(en(300));
    expect(getVenceIntento(candado, { ...desde, masTiempo: true })).toEqual(en(900));
    expect(getVenceIntento({ ...candado, minutosParaResponder: null }, datos)).toBeNull();
    expect(getVenceIntento(sinLimite, datos)).toBeNull();
  });

  it('la gracia es solo al enviar', () => {
    expect(isIntentoVencido(AHORA, en(3))).toBe(true);
    expect(isIntentoVencido(AHORA, en(3), 5_000)).toBe(false);
    expect(isIntentoVencido(null, en(9_999))).toBe(false);
  });

  it('cuentan los fallados y los que vencieron; no los aprobados ni los de una pausa', () => {
    const intento = (estado: string, resto: Partial<IntentoHecho> = {}): IntentoHecho => ({
      estado,
      aprobado: false,
      venceAt: null,
      enviadoAt: null,
      ...resto,
    });
    const resumen = getResumenIntentos(
      [
        intento('anulado'),
        intento('enviado', { aprobado: true, enviadoAt: en(-5) }),
        intento('enviado', { enviadoAt: en(-90) }),
        intento('abierto', { venceAt: en(-30) }),
        intento('abierto', { venceAt: en(30) }),
      ],
      { intentosMax: 3, esperaEntreIntentosSegundos: 60 },
      AHORA,
    );
    expect(resumen).toEqual({ fallidos: 2, restantes: 1, puedeReintentarAt: en(30) });
  });

  it('saca las pedidas al azar y mezcla las opciones, menos Sí y No', () => {
    const banco = [1, 2, 3, 4].map((n) => ({
      id: `p${String(n)}`,
      tipo: n === 1 ? 'si_no' : 'opcion_unica',
      opciones: ['x', 'y', 'z'].map((id) => ({ id })),
    }));
    const elegidas = pickPreguntas(banco, 2, () => 0);
    expect(elegidas).toHaveLength(2);
    const todas = pickPreguntas(banco, null, () => 0);
    expect(todas).toHaveLength(4);
    expect(todas.find((p) => p.preguntaId === 'p1')?.opciones).toEqual(['x', 'y', 'z']);
    expect(todas.find((p) => p.preguntaId === 'p2')?.opciones).toEqual(['y', 'z', 'x']);
    expect([...shuffle([1, 2, 3], Math.random)].sort()).toEqual([1, 2, 3]);
  });
});

describe('resultados (HU-M409 y HU-M410)', () => {
  const envio = (valor: number, segundos: number | null = 30): EnvioResultado => ({
    id: 'e',
    aprobado: true,
    correctas: null,
    segundos,
    respuestas: ['p1', 'p2', 'p3', 'p4'].map((preguntaId) => ({
      preguntaId,
      opcionIds: [],
      texto: null,
      valor,
      correcta: null,
    })),
  });
  const escala = { ...pregunta({ tipo: 'escala', escalaMax: 5, opciones: [] }) };

  it('una anónima se ve recién al cerrarla, al terminar su horario o con el evento', () => {
    const reto = { anonima: true, encuestaCerradaAt: null, disponibleHasta: null };
    expect(isResultadoReservado(reto, 'en_curso', AHORA)).toBe(true);
    expect(isResultadoReservado(reto, 'cerrado', AHORA)).toBe(false);
    expect(isEncuestaCerrada({ ...reto, disponibleHasta: AHORA }, 'en_curso', AHORA)).toBe(true);
    expect(isResultadoReservado({ ...reto, encuestaCerradaAt: AHORA }, 'en_curso', AHORA)).toBe(
      false,
    );
    expect(isResultadoReservado({ ...reto, anonima: false }, 'en_curso', AHORA)).toBe(false);
  });

  it('barras, porcentaje y promedio', () => {
    const r = buildResultadoPregunta(escala, [envio(5), envio(5), envio(4)], false);
    expect(r).toMatchObject({ respondieron: 3, promedio: 4.7, aciertos: null });
    expect(r.barras[4]).toMatchObject({ texto: '5', total: 2, porcentaje: 67 });
    expect(buildResultadoPregunta(escala, [], false)).toMatchObject({ promedio: null });
  });

  it('apuradas: muy rápido o siempre lo mismo', () => {
    const preguntas = ['p1', 'p2', 'p3', 'p4'].map((id) => ({ ...escala, id }));
    expect(isApurada(envio(3, 5), preguntas)).toBe(true);
    expect(isApurada(envio(3, 60), preguntas)).toBe(true);
    const variada = envio(3, 60);
    const respuestas = variada.respuestas.map((r, i) => ({ ...r, valor: i + 1 }));
    expect(isApurada({ ...variada, respuestas }, preguntas)).toBe(false);
  });

  it('la más fallada, si alguien falló', () => {
    const r = { texto: '', tipo: 'si_no', respondieron: 4, promedio: null, barras: [], textos: [] };
    const con = (id: string, aciertos: number) => ({ ...r, tipo: 'si_no' as const, id, aciertos });
    expect(getMasFallada([con('a', 80), con('b', 25), con('c', 100)])).toBe('b');
    expect(getMasFallada([con('a', 100)])).toBeNull();
  });
});

it('no se piden más correctas que preguntas', () => {
  const config = { variante: 'evaluado', preguntasPorIntento: 3, minimoCorrectas: 4 };
  expect(esquemaConfigCuestionario.safeParse(config).success).toBe(false);
  expect(esquemaConfigCuestionario.safeParse({ ...config, minimoCorrectas: 3 }).success).toBe(true);
});
