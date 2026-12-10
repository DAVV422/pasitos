import { and, eq, isNotNull } from 'drizzle-orm';
import { bitacora, eventos, lugares, outbox, pantallas, retos } from '@pasitos/db';
import { startBaseDePrueba, type BaseDePrueba } from '@pasitos/db/pruebas';
import { createParLlaves, exportLlavePublica, toLlaveCruda } from '@pasitos/firmas';
import { uuidv7 } from 'uuidv7';
import { startApiDePrueba, type ApiDePrueba } from '../../pruebas/api-de-prueba';
import {
  addRol,
  createEventoDePrueba,
  createPersonaConSesion,
  type EventoDePrueba,
  type PersonaDePrueba,
} from '../../pruebas/equipo-de-prueba';
import { createTokenAleatorio } from '../auth/auth.repository';
import { hashPassword } from '../auth/password';

const PIN = '4821';

interface Tablet {
  readonly id: string;
  readonly numero: number;
  readonly headers: { cookie: string; 'x-terminal': string };
}

/**
 * Pantallas rápidas en la feria (fase M2, etapa 3): el PIN configurable para cambiar de reto
 * (T-M202), el reparto entre las pantallas de un lugar (HU-M205), el estado para cambiar de reto
 * rápido (HU-M206), las pestañas (HU-M207) y *Mis pantallas* por lugar (HU-M208). Requiere Docker.
 */
describe('Pantallas rápidas en la feria (fase M2, etapa 3)', () => {
  let base: BaseDePrueba;
  let api: ApiDePrueba;
  let evento: EventoDePrueba;
  let dueno: PersonaDePrueba;
  let lugarId: string;
  let otroLugarId: string;
  let retoA: string;
  let retoB: string;
  let retoC: string;
  let retoOtroLugar: string;
  let ip = 0;

  beforeAll(async () => {
    base = await startBaseDePrueba();
    api = await startApiDePrueba(base);
    evento = await createEventoDePrueba(base, { estado: 'en_curso' });
    dueno = await createPersonaConSesion(base, 'Dueña');
    await addRol(base, evento, dueno, 'dueno');
    lugarId = await newLugar('Stand Uno');
    otroLugarId = await newLugar('Stand Dos');
    const ahora = api.reloj.now().getTime();
    // A empezó más tarde: va primero en la agenda. B y C a la misma hora: por número.
    retoA = await newReto('Reto Uno', lugarId, new Date(ahora - 10 * 60_000));
    retoB = await newReto('Reto Dos', lugarId, new Date(ahora - 60 * 60_000));
    retoC = await newReto('Reto Tres', lugarId, new Date(ahora - 60 * 60_000));
    retoOtroLugar = await newReto('Reto del Stand Dos', otroLugarId, null);
  }, 180_000);

  afterAll(async () => {
    await api?.close();
    await base?.stop();
  });

  async function newLugar(nombre: string): Promise<string> {
    const id = uuidv7();
    await base.sistema.db.insert(lugares).values({
      id,
      organizacionId: evento.organizacionId,
      eventoId: evento.eventoId,
      tipo: 'stand',
      nombre,
    });
    return id;
  }

  async function newReto(nombre: string, lugar: string, desde: Date | null): Promise<string> {
    const id = uuidv7();
    await base.sistema.db.insert(retos).values({
      id,
      organizacionId: evento.organizacionId,
      eventoId: evento.eventoId,
      nombre,
      puntos: 20,
      topeTotal: 100,
      lugarId: lugar,
      disponibleDesde: desde,
    });
    return id;
  }

  /** Una tablet ya conectada en el lugar, con su sesión. */
  async function newTablet(nombre: string, lugar = lugarId): Promise<Tablet> {
    const par = await createParLlaves();
    const { token, hash } = createTokenAleatorio();
    const id = uuidv7();
    await base.sistema.db.insert(pantallas).values({
      id,
      organizacionId: evento.organizacionId,
      eventoId: evento.eventoId,
      nombre,
      lugarId: lugar,
      estado: 'activa',
      llavePublica: Buffer.from(toLlaveCruda(await exportLlavePublica(par))),
      sessionTokenHash: hash,
      pinHash: await hashPassword(PIN),
    });
    const [fila] = await base.sistema.db
      .select({ numero: pantallas.numero })
      .from(pantallas)
      .where(eq(pantallas.id, id));
    return {
      id,
      numero: fila?.numero ?? 0,
      headers: { cookie: `px_terminal_${id}=${token}`, 'x-terminal': id },
    };
  }

  function pedir(
    method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
    url: string,
    persona: PersonaDePrueba = dueno,
    body?: object,
  ) {
    return api.app.inject({
      method,
      url: `/api/v1${url}`,
      headers: { cookie: persona.cookie },
      ...(body ? { payload: body } : {}),
    });
  }

  function estado(tablet: Tablet) {
    return api.app.inject({ method: 'GET', url: '/api/v1/sala/estado', headers: tablet.headers });
  }

  function control(tablet: Tablet, cuerpo: object) {
    return api.app.inject({
      method: 'POST',
      url: '/api/v1/sala/controles',
      headers: tablet.headers,
      payload: cuerpo,
    });
  }

  function abrirPestana(tablet: Tablet, cuerpo: object) {
    return api.app.inject({
      method: 'POST',
      url: '/api/v1/sala/pestanas',
      headers: tablet.headers,
      payload: cuerpo,
    });
  }

  async function setPinCambioReto(valor: boolean) {
    const respuesta = await pedir('PATCH', `/eventos/${evento.eventoId}`, dueno, {
      pinCambioReto: valor,
    });
    expect(respuesta.statusCode).toBe(200);
    return respuesta.json();
  }

  /** Cada pantalla de prueba en su lugar propio no se reparte con las demás. */
  async function soloEn(nombre: string): Promise<{ tablet: Tablet; lugar: string; reto: string }> {
    const lugar = await newLugar(`Stand ${nombre}`);
    const reto = await newReto(`Reto ${nombre}`, lugar, null);
    await newReto(`Otro reto ${nombre}`, lugar, null);
    return { tablet: await newTablet(`Tablet ${nombre}`, lugar), lugar, reto };
  }

  it('T-M202: los eventos piden el PIN por defecto; quitarlo avisa a las pantallas y va a la bitácora', async () => {
    const actual = await pedir('GET', `/eventos/${evento.eventoId}`);
    expect(actual.json().reglas.pinCambioReto).toBe(true);
    const { tablet } = await soloEn('Config');
    expect((await estado(tablet)).json().pinCambioReto).toBe(true);

    expect((await setPinCambioReto(false)).reglas.pinCambioReto).toBe(false);
    expect((await estado(tablet)).json().pinCambioReto).toBe(false);
    const [aviso] = await base.sistema.db
      .select()
      .from(outbox)
      .where(and(eq(outbox.eventoId, evento.eventoId), eq(outbox.tipo, 'pantalla.config')));
    expect(aviso?.payload).toMatchObject({ pinCambioReto: false });
    const filas = await base.sistema.db
      .select()
      .from(bitacora)
      .where(and(eq(bitacora.eventoId, evento.eventoId), eq(bitacora.accion, 'evento.update')));
    expect(filas.at(-1)).toMatchObject({
      antes: { pinCambioReto: true },
      despues: { pinCambioReto: false },
    });
    await setPinCambioReto(true);
  });

  it('T-M202: con PIN, cambiar de reto lo pide; sin PIN, solo cambiar de reto va sin él', async () => {
    const { tablet, reto } = await soloEn('Pin');
    const sinPin = await control(tablet, { accion: 'cambiar_reto', retoId: reto });
    expect([sinPin.statusCode, sinPin.json().code]).toEqual([403, 'PIN_INVALIDO']);
    expect(
      (await control(tablet, { accion: 'cambiar_reto', retoId: reto, pin: PIN })).statusCode,
    ).toBe(200);

    await setPinCambioReto(false);
    try {
      api.reloj.advance(3_000);
      const cambio = await control(tablet, { accion: 'cambiar_reto', retoId: null });
      expect(cambio.statusCode).toBe(200);
      const filas = await base.sistema.db
        .select({ tipo: bitacora.actorTipo, nombre: bitacora.actorNombre })
        .from(bitacora)
        .where(and(eq(bitacora.accion, 'pantalla.control'), eq(bitacora.objetoId, tablet.id)));
      expect(filas).toEqual([
        { tipo: 'sistema', nombre: 'PIN en la tablet' },
        { tipo: 'sistema', nombre: 'Pantalla, sin PIN' },
      ]);
      for (const accion of ['pausar', 'generar_otro']) {
        const respuesta = await control(tablet, { accion });
        expect([accion, respuesta.json().code]).toEqual([accion, 'PIN_INVALIDO']);
      }
      expect((await control(tablet, { accion: 'pausar', pin: PIN })).statusCode).toBe(200);
      expect((await control(tablet, { accion: 'reanudar', pin: PIN })).statusCode).toBe(200);
    } finally {
      await setPinCambioReto(true);
    }
  });

  it('T-M202: sin PIN, un cambio de reto cada 2 s por pantalla; con PIN, sin límite', async () => {
    const { tablet, reto } = await soloEn('Ritmo');
    await setPinCambioReto(false);
    try {
      api.reloj.advance(3_000);
      expect((await control(tablet, { accion: 'cambiar_reto', retoId: reto })).statusCode).toBe(
        200,
      );
      const rapido = await control(tablet, { accion: 'cambiar_reto', retoId: null });
      expect([rapido.statusCode, rapido.json().code]).toEqual([429, 'DEMASIADOS_INTENTOS']);
      expect(rapido.json().meta.reintentarEnSegundos).toBeGreaterThan(0);
      // Con el PIN, quien lo sabe puede cambiar seguido.
      expect(
        (await control(tablet, { accion: 'cambiar_reto', retoId: null, pin: PIN })).statusCode,
      ).toBe(200);
      api.reloj.advance(2_000);
      expect((await control(tablet, { accion: 'cambiar_reto', retoId: reto })).statusCode).toBe(
        200,
      );
    } finally {
      await setPinCambioReto(true);
    }
  });

  it('HU-M205 y HU-M206: dos pantallas del lugar muestran retos distintos y lo dicen en las opciones', async () => {
    const primera = await newTablet('Tablet Stand Uno');
    const antes = (await estado(primera)).json();
    expect(antes.reto.id).toBe(retoA);
    const segunda = await newTablet('Laptop Stand Uno');
    const [de1, de2] = [(await estado(primera)).json(), (await estado(segunda)).json()];
    // La primera no cambia al conectar la segunda.
    expect([de1.reto.id, de2.reto.id]).toEqual([retoA, retoB]);
    expect(de1.opciones).toEqual([
      expect.objectContaining({
        id: retoA,
        enPantalla: { numero: primera.numero, nombre: 'Tablet Stand Uno' },
        agotado: false,
      }),
      expect.objectContaining({
        id: retoB,
        enPantalla: { numero: segunda.numero, nombre: 'Laptop Stand Uno' },
      }),
      expect.objectContaining({ id: retoC, enPantalla: null }),
    ]);
    expect(de1.pestana).toBe(false);

    // La segunda fija A: la primera deja A y pasa al siguiente, y se le avisa en vivo.
    api.reloj.advance(3_000);
    expect(
      (await control(segunda, { accion: 'cambiar_reto', retoId: retoA, pin: PIN })).statusCode,
    ).toBe(200);
    expect((await estado(primera)).json().reto.id).toBe(retoB);
    const avisos = await base.sistema.db
      .select()
      .from(outbox)
      .where(and(eq(outbox.eventoId, evento.eventoId), eq(outbox.tipo, 'pantalla.reto')));
    expect(
      avisos.some((a) => (a.payload as Record<string, unknown>)['pantallaId'] === primera.id),
    ).toBe(true);

    // Un reto agotado no cambia el reparto: la segunda sigue en A, agotado.
    await base.sistema.db.update(retos).set({ entregados: 100 }).where(eq(retos.id, retoA));
    const agotada = (await estado(segunda)).json();
    expect([agotada.estado, agotada.reto.id]).toEqual(['agotado', retoA]);
    expect(agotada.opciones.find((o: { id: string }) => o.id === retoA).agotado).toBe(true);
    await base.sistema.db.update(retos).set({ entregados: 0 }).where(eq(retos.id, retoA));

    // Desconectar la segunda: la primera vuelve a A.
    expect((await pedir('DELETE', `/pantallas/${segunda.id}/conexion`)).statusCode).toBe(204);
    expect((await estado(primera)).json().reto.id).toBe(retoA);
    await pedir('DELETE', `/pantallas/${primera.id}/conexion`);
  });

  it('HU-M207: abrir otro reto en otra pestaña crea una pantalla fijada, ya con su enlace', async () => {
    const madre = await newTablet('Tablet Pestañas');
    const sinPin = await abrirPestana(madre, { retoId: retoC });
    expect([sinPin.statusCode, sinPin.json().code]).toEqual([403, 'PIN_INVALIDO']);
    const otroLugar = await abrirPestana(madre, { retoId: retoOtroLugar, pin: PIN });
    expect(otroLugar.json().code).toBe('VALIDACION');

    const respuesta = await abrirPestana(madre, { retoId: retoC, pin: PIN });
    expect(respuesta.statusCode).toBe(201);
    const { pantallaId, enlace } = respuesta.json();
    expect(enlace).toMatch(/\/sala\/conectar\/[\w-]+$/);
    const [nueva] = await base.sistema.db
      .select()
      .from(pantallas)
      .where(eq(pantallas.id, pantallaId));
    expect(nueva).toMatchObject({
      nombre: 'Tablet Pestañas · Reto Tres',
      lugarId,
      retoActualId: retoC,
      pantallaMadreId: madre.id,
      createdBy: null,
      estado: 'desconectada',
    });
    const [creada] = await base.sistema.db
      .select()
      .from(bitacora)
      .where(and(eq(bitacora.accion, 'pantalla.create'), eq(bitacora.objetoId, pantallaId)));
    expect([creada?.actorTipo, creada?.actorNombre]).toEqual([
      'sistema',
      `Pantalla ${madre.numero}`,
    ]);
    expect(creada?.despues).toEqual({ madre: madre.id, retoId: retoC });

    // La pestaña se conecta con su llave, como cualquier pantalla, y muestra su reto.
    ip++;
    const conectada = await api.app.inject({
      method: 'POST',
      url: '/api/v1/terminales/conectar',
      remoteAddress: `10.8.0.${ip}`,
      payload: {
        token: enlace.split('/').pop(),
        llavePublica: await exportLlavePublica(await createParLlaves()),
      },
    });
    expect(conectada.statusCode).toBe(200);
    const cookie = conectada.cookies.find((c) => c.name === `px_terminal_${pantallaId}`);
    const pestana: Tablet = {
      id: pantallaId,
      numero: nueva?.numero ?? 0,
      headers: { cookie: `${cookie?.name}=${cookie?.value}`, 'x-terminal': pantallaId },
    };
    const deLaPestana = (await estado(pestana)).json();
    expect([deLaPestana.reto.id, deLaPestana.fijado, deLaPestana.pestana]).toEqual([
      retoC,
      true,
      true,
    ]);
    // Su llave va a Stellar como la de cualquier pantalla (HU-209).
    const registro = await base.sistema.db
      .select()
      .from(outbox)
      .where(eq(outbox.tipo, 'pantalla.conectada'));
    expect(
      registro.some((a) => (a.payload as Record<string, unknown>)['pantallaId'] === pantallaId),
    ).toBe(true);

    // Desde una pestaña, la madre es la de esa pestaña (un solo nivel).
    const nieta = await abrirPestana(pestana, { retoId: retoB, pin: PIN });
    const [fila] = await base.sistema.db
      .select({ madre: pantallas.pantallaMadreId })
      .from(pantallas)
      .where(eq(pantallas.id, nieta.json().pantallaId));
    expect(fila?.madre).toBe(madre.id);
    await pedir('DELETE', `/pantallas/${madre.id}/conexion`);
  });

  it('HU-M207: sin PIN para cambiar de reto, abrir otra pestaña tampoco lo pide', async () => {
    const { tablet, reto } = await soloEn('Pestaña sin PIN');
    await setPinCambioReto(false);
    try {
      expect((await abrirPestana(tablet, { retoId: reto })).statusCode).toBe(201);
    } finally {
      await setPinCambioReto(true);
    }
  });

  it('HU-M207: como mucho 5 pestañas conectadas por pantalla', async () => {
    const { tablet, reto } = await soloEn('Cinco');
    for (let i = 0; i < 5; i++) {
      const { pantallaId } = (await abrirPestana(tablet, { retoId: reto, pin: PIN })).json();
      // Conectada: la cuenta es de las que no están desconectadas.
      await base.sistema.db
        .update(pantallas)
        .set({ estado: 'activa' })
        .where(eq(pantallas.id, pantallaId));
    }
    const sexta = await abrirPestana(tablet, { retoId: reto, pin: PIN });
    expect(sexta.json()).toMatchObject({
      code: 'VALIDACION',
      detail: 'Ya hay 5 pestañas abiertas de esta pantalla. Cierra alguna en Mis pantallas.',
    });
  });

  it('HU-M207 y HU-M208: el operador de stand ve sus pantallas por lugar, con sus pestañas, y las cierra', async () => {
    const { tablet, lugar, reto } = await soloEn('Operador');
    const { pantallaId } = (await abrirPestana(tablet, { retoId: reto, pin: PIN })).json();
    await base.sistema.db
      .update(pantallas)
      .set({ estado: 'activa' })
      .where(eq(pantallas.id, pantallaId));
    const operador = await createPersonaConSesion(base, 'Operador Stand');
    await addRol(base, evento, operador, 'operador_stand', { pantallas: [tablet.id] });

    const lista = (
      await pedir('GET', `/eventos/${evento.eventoId}/mis-pantallas`, operador)
    ).json();
    expect(lista.items.map((p: { id: string }) => p.id).sort()).toEqual(
      [tablet.id, pantallaId].sort(),
    );
    const laPestana = lista.items.find((p: { id: string }) => p.id === pantallaId);
    expect(laPestana).toMatchObject({
      pantallaMadreId: tablet.id,
      lugar: { id: lugar, nombre: 'Stand Operador', numeroMapa: null },
      reto: { id: reto },
      conectada: true,
    });
    expect(Object.keys(lista.retosPorLugar)).toEqual([lugar]);
    expect(lista.retosPorLugar[lugar]).toHaveLength(2);
    expect(lista.retosPorLugar[lugar][0]).toMatchObject({ agotado: false });

    // Controla la pestaña como a sus pantallas.
    expect(
      (
        await pedir('POST', `/pantallas/${pantallaId}/controles`, operador, {
          accion: 'generar_otro',
        })
      ).statusCode,
    ).toBe(200);
    // Solo las pestañas se cierran aquí; la pantalla se desconecta en Terminales.
    const madre = await pedir('POST', `/pantallas/${tablet.id}/cerrar`, operador);
    expect(madre.json().code).toBe('VALIDACION');
    expect((await pedir('POST', `/pantallas/${pantallaId}/cerrar`, operador)).statusCode).toBe(204);
    const [cerrada] = await base.sistema.db
      .select({ estado: pantallas.estado })
      .from(pantallas)
      .where(eq(pantallas.id, pantallaId));
    expect(cerrada?.estado).toBe('desconectada');
    // Una pestaña ajena, no.
    const ajena = await soloEn('Ajena');
    const deOtra = (await abrirPestana(ajena.tablet, { retoId: ajena.reto, pin: PIN })).json();
    expect(
      (await pedir('POST', `/pantallas/${deOtra.pantallaId}/cerrar`, operador)).statusCode,
    ).toBe(404);
  });

  it('HU-M209: el reto agotado se queda en su pantalla, no se elige y vuelve al QR al subir el tope', async () => {
    const { tablet, reto } = await soloEn('Agotado');
    const otro = (await estado(tablet)).json().opciones.find((o: { id: string }) => o.id !== reto)
      .id as string;
    expect(
      (await control(tablet, { accion: 'cambiar_reto', retoId: reto, pin: PIN })).statusCode,
    ).toBe(200);
    await base.sistema.db.update(retos).set({ entregados: 100 }).where(eq(retos.id, reto));
    await base.sistema.db.update(retos).set({ entregados: 100 }).where(eq(retos.id, otro));

    const agotada = (await estado(tablet)).json();
    expect([agotada.estado, agotada.reto.id]).toEqual(['agotado', reto]);
    expect(agotada.opciones.every((o: { agotado: boolean }) => o.agotado)).toBe(true);
    // El que ya está fijado puede quedarse; otro agotado, no (ni en otra pestaña).
    expect(
      (await control(tablet, { accion: 'cambiar_reto', retoId: reto, pin: PIN })).statusCode,
    ).toBe(200);
    for (const respuesta of [
      await control(tablet, { accion: 'cambiar_reto', retoId: otro, pin: PIN }),
      await abrirPestana(tablet, { retoId: otro, pin: PIN }),
    ]) {
      expect(respuesta.statusCode).toBe(400);
      expect(respuesta.json().errors).toEqual([
        { field: 'retoId', code: 'AGOTADO', message: 'Ese reto ya llegó a su límite.' },
      ]);
    }

    // Subir el tope (HU-207): aviso `reto.cambiado` y la pantalla vuelve sola al QR.
    expect((await pedir('PATCH', `/retos/${reto}`, dueno, { topeTotal: 150 })).statusCode).toBe(
      200,
    );
    const avisos = await base.sistema.db
      .select({ payload: outbox.payload })
      .from(outbox)
      .where(and(eq(outbox.eventoId, evento.eventoId), eq(outbox.tipo, 'reto.cambiado')));
    expect(avisos.some((a) => (a.payload as { retoId?: string }).retoId === reto)).toBe(true);
    expect((await estado(tablet)).json().estado).toBe('activa');
  });

  it('HU-M207: al cerrar el evento se desconectan todas las pestañas', async () => {
    const { tablet, reto } = await soloEn('Cierre');
    const { pantallaId } = (await abrirPestana(tablet, { retoId: reto, pin: PIN })).json();
    await base.sistema.db
      .update(pantallas)
      .set({ estado: 'activa', sessionTokenHash: Buffer.from('x'.repeat(32)) })
      .where(eq(pantallas.id, pantallaId));
    const cierre = await pedir('POST', `/eventos/${evento.eventoId}/cerrar`, dueno, {
      confirmacion: 'CERRAR',
    });
    expect(cierre.statusCode).toBe(202);
    const abiertas = await base.sistema.db
      .select({ id: pantallas.id, estado: pantallas.estado })
      .from(pantallas)
      .where(and(eq(pantallas.eventoId, evento.eventoId), isNotNull(pantallas.pantallaMadreId)));
    expect(abiertas.length).toBeGreaterThan(0);
    expect(abiertas.every((p) => p.estado === 'desconectada')).toBe(true);
    // Las pantallas madre no se tocan.
    const [laMadre] = await base.sistema.db
      .select({ estado: pantallas.estado })
      .from(pantallas)
      .where(eq(pantallas.id, tablet.id));
    expect(laMadre?.estado).toBe('activa');
    const [ev] = await base.sistema.db
      .select({ estado: eventos.estado })
      .from(eventos)
      .where(eq(eventos.id, evento.eventoId));
    expect(ev?.estado).toBe('cerrado');
  });
});
