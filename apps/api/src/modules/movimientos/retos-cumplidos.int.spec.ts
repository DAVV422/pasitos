import { and, eq } from 'drizzle-orm';
import {
  alertas,
  asistentes,
  bitacora,
  eventos,
  movimientos,
  outbox,
  retos,
  saldos,
  withOrganizacion,
} from '@pasitos/db';
import { startBaseDePrueba, type BaseDePrueba } from '@pasitos/db/pruebas';
import { LibroRepository, LibroService } from '@pasitos/libro';
import { uuidv7 } from 'uuidv7';
import { startApiDePrueba, type ApiDePrueba } from '../../pruebas/api-de-prueba';
import {
  addRol,
  createEventoDePrueba,
  createPersonaConSesion,
  type EventoDePrueba,
  type PersonaDePrueba,
} from '../../pruebas/equipo-de-prueba';
import { getEstadoApp } from '../acceso/estado-app';

/** *Era trampa*: anular los retos de una persona (HU-M203) y liberar su cupo (T-M201). Requiere Docker. */
describe('Anular retos desde la alerta (HU-M203, T-M201)', () => {
  let base: BaseDePrueba;
  let api: ApiDePrueba;
  let evento: EventoDePrueba;
  let coorganizadora: PersonaDePrueba;
  let registrador: PersonaDePrueba;
  const libro = new LibroService(new LibroRepository());

  beforeAll(async () => {
    base = await startBaseDePrueba();
    api = await startApiDePrueba(base);
    evento = await createEventoDePrueba(base, { estado: 'en_curso' });
    await base.sistema.db
      .update(eventos)
      .set({ retosRequierenCheckIn: false })
      .where(eq(eventos.id, evento.eventoId));
    coorganizadora = await createPersonaConSesion(base, 'Carla Coorganiza');
    registrador = await createPersonaConSesion(base, 'Luis Condori');
    await addRol(base, evento, coorganizadora, 'coorganizador');
    await addRol(base, evento, registrador, 'registrador');
  }, 180_000);

  afterAll(async () => {
    await api?.close();
    await base?.stop();
  });

  async function newAsistente() {
    const id = uuidv7();
    await base.sistema.db.insert(asistentes).values({
      id,
      organizacionId: evento.organizacionId,
      eventoId: evento.eventoId,
      nombre: `Persona ${id.slice(-5)}`,
      estado: 'presente',
    });
    return id;
  }

  /** Un reto QR ya registrado en el contrato. */
  async function newReto(puntos: number, topeTotal = 50) {
    const id = uuidv7();
    await base.sistema.db.insert(retos).values({
      id,
      organizacionId: evento.organizacionId,
      eventoId: evento.eventoId,
      nombre: `Reto ${id.slice(-4)}`,
      tipo: 'qr',
      puntos,
      topeTotal,
      registradoEnStellarAt: new Date(),
    });
    return id;
  }

  /** La persona cumple el reto por el libro, como al escanear. */
  async function cumplir(asistenteId: string, retoId: string) {
    const { movimiento } = await withOrganizacion(base.app.db, evento.organizacionId, (tx) =>
      libro.addMovimiento(tx, {
        eventoId: evento.eventoId,
        asistenteId,
        tipo: 'reto',
        origen: 'asistente',
        retoId,
      }),
    );
    return movimiento.id;
  }

  /** Gasta puntos (un ajuste negativo hace de canje). */
  async function gastar(asistenteId: string, puntos: number) {
    await withOrganizacion(base.app.db, evento.organizacionId, (tx) =>
      libro.addMovimiento(tx, {
        eventoId: evento.eventoId,
        asistenteId,
        tipo: 'ajuste',
        origen: 'equipo',
        puntos: -puntos,
        autorId: coorganizadora.usuarioId,
        motivo: 'Corrección',
      }),
    );
  }

  function anular(
    movimientoId: string,
    cuerpo: object = { motivo: 'Alerta A5 del 10/12 15:32' },
    persona = coorganizadora,
    clave = uuidv7(),
  ) {
    return api.app.inject({
      method: 'POST',
      url: `/api/v1/movimientos/${movimientoId}/anular`,
      headers: {
        cookie: persona.cookie,
        'content-type': 'application/json',
        'idempotency-key': clave,
      },
      payload: JSON.stringify(cuerpo),
    });
  }

  function get(url: string, persona = coorganizadora) {
    return api.app.inject({
      method: 'GET',
      url: `/api/v1${url}`,
      headers: { cookie: persona.cookie },
    });
  }

  async function getReto(retoId: string) {
    const [fila] = await base.sistema.db
      .select({
        topeTotal: retos.topeTotal,
        entregados: retos.entregados,
        registrado: retos.registradoEnStellarAt,
      })
      .from(retos)
      .where(eq(retos.id, retoId));
    return fila;
  }

  async function getSaldo(asistenteId: string) {
    const [fila] = await base.sistema.db
      .select({ puntos: saldos.puntos })
      .from(saldos)
      .where(eq(saldos.asistenteId, asistenteId));
    return fila?.puntos;
  }

  it('T-M201: tope 2 y 2 entregados; anular uno sube el tope a 3 y otra persona lo completa', async () => {
    const retoId = await newReto(20, 2);
    const ana = await newAsistente();
    const beto = await newAsistente();
    const movAna = await cumplir(ana, retoId);
    await cumplir(beto, retoId);
    expect(await getReto(retoId)).toMatchObject({ topeTotal: 2, entregados: 2 });

    const respuesta = await anular(movAna);
    expect(respuesta.statusCode).toBe(200);
    expect(respuesta.json()).toMatchObject({ descontados: 20, faltaron: 0, saldo: 0 });

    // El tope sube, entregados no baja y el reto vuelve a esperar al contrato.
    expect(await getReto(retoId)).toEqual({ topeTotal: 3, entregados: 2, registrado: null });
    const avisos = await base.sistema.db
      .select({ payload: outbox.payload })
      .from(outbox)
      .where(eq(outbox.tipo, 'reto.cambiado'));
    expect(avisos.map((a) => (a.payload as { retoId: string }).retoId)).toContain(retoId);
    const [tope] = await base.sistema.db
      .select({ antes: bitacora.antes, despues: bitacora.despues })
      .from(bitacora)
      .where(and(eq(bitacora.objetoId, retoId), eq(bitacora.accion, 'reto.update')));
    expect(tope).toMatchObject({
      antes: { topeTotal: 2 },
      despues: { topeTotal: 3, motivo: 'anulacion', movimientoId: movAna },
    });

    // Otra persona ocupa el cupo liberado: 3/3.
    await cumplir(await newAsistente(), retoId);
    expect(await getReto(retoId)).toMatchObject({ topeTotal: 3, entregados: 3 });
    // Y Ana no puede volver a hacerlo.
    await expect(cumplir(ana, retoId)).rejects.toMatchObject({ code: 'RETO_YA_COMPLETADO' });
  });

  it('dos clics: la misma clave responde lo mismo; otra clave da YA_ANULADO y el tope sube una vez', async () => {
    const retoId = await newReto(10, 5);
    const persona = await newAsistente();
    const mov = await cumplir(persona, retoId);
    const clave = uuidv7();
    const primera = await anular(mov, undefined, coorganizadora, clave);
    const repetida = await anular(mov, undefined, coorganizadora, clave);
    expect(repetida.statusCode).toBe(200);
    expect(repetida.json()).toEqual(primera.json());
    const otra = await anular(mov);
    expect(otra.json().code).toBe('YA_ANULADO');
    expect((await getReto(retoId))?.topeTotal).toBe(6);
    const anulaciones = await base.sistema.db
      .select({ id: movimientos.id })
      .from(movimientos)
      .where(eq(movimientos.anulaMovimientoId, mov));
    expect(anulaciones).toHaveLength(1);
  });

  it('saldo parcial: descuenta hasta dejarlo en 0 y el motivo lo dice', async () => {
    const retoId = await newReto(30);
    const persona = await newAsistente();
    const mov = await cumplir(persona, retoId);
    await gastar(persona, 20);
    const respuesta = await anular(mov);
    expect(respuesta.json()).toMatchObject({ descontados: 10, faltaron: 20, saldo: 0 });
    const [anulacion] = await base.sistema.db
      .select({ puntos: movimientos.puntos, motivo: movimientos.motivo })
      .from(movimientos)
      .where(eq(movimientos.anulaMovimientoId, mov));
    expect(anulacion).toEqual({
      puntos: -10,
      motivo:
        'Alerta A5 del 10/12 15:32 · Parcial: se descontaron 10 de 30 pts (saldo insuficiente).',
    });
    const [registro] = await base.sistema.db
      .select({ despues: bitacora.despues })
      .from(bitacora)
      .where(and(eq(bitacora.objetoId, persona), eq(bitacora.accion, 'reto.anular')));
    expect(registro?.despues).toMatchObject({ descontados: 10, faltaron: 20 });
  });

  it('saldo en 0: la anulación de 0 pts se escribe y el cupo se libera', async () => {
    const retoId = await newReto(15, 4);
    const persona = await newAsistente();
    const mov = await cumplir(persona, retoId);
    await gastar(persona, 15);
    const respuesta = await anular(mov);
    expect(respuesta.json()).toMatchObject({ descontados: 0, faltaron: 15, saldo: 0 });
    expect((await getReto(retoId))?.topeTotal).toBe(5);
  });

  it('dos anulaciones a la vez sobre el mismo saldo: ninguna lo deja negativo', async () => {
    const persona = await newAsistente();
    const movA = await cumplir(persona, await newReto(30));
    const movB = await cumplir(persona, await newReto(30));
    await gastar(persona, 20);
    const [a, b] = await Promise.all([anular(movA), anular(movB)]);
    expect([a.statusCode, b.statusCode]).toEqual([200, 200]);
    expect(
      (a.json() as { descontados: number }).descontados +
        (b.json() as { descontados: number }).descontados,
    ).toBe(40);
    expect(await getSaldo(persona)).toBe(0);
  });

  it('solo retos: otro tipo de movimiento da VALIDACION; el registrador no puede', async () => {
    const persona = await newAsistente();
    const mov = await cumplir(persona, await newReto(10));
    await gastar(persona, 5);
    const [ajuste] = await base.sistema.db
      .select({ id: movimientos.id })
      .from(movimientos)
      .where(and(eq(movimientos.asistenteId, persona), eq(movimientos.tipo, 'ajuste')));
    expect((await anular(ajuste?.id ?? '')).json().code).toBe('VALIDACION');
    const sinPermiso = await anular(mov, undefined, registrador);
    expect(sinPermiso.statusCode).toBe(403);
    expect(sinPermiso.json().code).toBe('SIN_PERMISO');
    expect((await anular(mov, { motivo: 'ok' })).json().code).toBe('VALIDACION');
  });

  it('la lista: retos cumplidos con los anulados, los de la alerta y los canjes; la app dice Anulado', async () => {
    const persona = await newAsistente();
    const retoUno = await newReto(20);
    const retoDos = await newReto(30);
    const movUno = await cumplir(persona, retoUno);
    const movDos = await cumplir(persona, retoDos);
    const alertaId = uuidv7();
    await base.sistema.db.insert(alertas).values({
      id: alertaId,
      organizacionId: evento.organizacionId,
      eventoId: evento.eventoId,
      tipo: 'A5',
      asistenteId: persona,
      datos: { escaneos: [{ movimientoId: movDos, lugarId: null, pantallaId: null }], segundos: 8 },
      clave: `A5:${persona}:prueba`,
    });
    await anular(movUno, { motivo: 'Alerta A5 del 10/12 15:32', alertaId });

    const lista = await get(
      `/eventos/${evento.eventoId}/asistentes/${persona}/retos-cumplidos?alertaId=${alertaId}`,
    );
    expect(lista.statusCode).toBe(200);
    const items = lista.json().items as {
      movimientoId: string;
      enAlerta: boolean;
      como: string;
      puntos: number;
      anulado: { por: string; descontados: number } | null;
    }[];
    // Del más nuevo al más viejo.
    expect(items.map((i) => i.movimientoId)).toEqual([movDos, movUno]);
    expect(items[0]).toMatchObject({ enAlerta: true, como: 'qr', puntos: 30, anulado: null });
    expect(items[1]).toMatchObject({
      enAlerta: false,
      anulado: { por: 'Carla C.', descontados: 20 },
    });

    const canjes = await get(`/eventos/${evento.eventoId}/asistentes/${persona}/canjes`);
    expect(canjes.json()).toEqual({ items: [], pagination: { nextCursor: null } });
    expect(
      (await get(`/eventos/${evento.eventoId}/asistentes/${persona}/retos-cumplidos`, registrador))
        .statusCode,
    ).toBe(403);

    // La app: el anulado ya no es *Completado*.
    const estado = await withOrganizacion(base.app.db, evento.organizacionId, (tx) =>
      getEstadoApp(tx, persona),
    );
    const porId = new Map(estado.retos.map((r) => [r.id, r.estado]));
    expect(porId.get(retoUno)).toBe('anulado');
    expect(porId.get(retoDos)).toBe('completado');
  });
});
