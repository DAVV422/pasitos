import { and, eq } from 'drizzle-orm';
import {
  alertas,
  asistentes,
  bitacora,
  eventos,
  invitaciones,
  outbox,
  retos,
  saldos,
  withOrganizacion,
} from '@pasitos/db';
import { startBaseDePrueba, type BaseDePrueba } from '@pasitos/db/pruebas';
import { VERSION_TERMINOS } from '@pasitos/dominio';
import { createParLlaves, exportLlavePublica } from '@pasitos/firmas';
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
import { checkA12 } from '../acceso/reglas-alertas';
import { createTokenAleatorio } from '../auth/auth.repository';
import { describeAlerta } from '../puerta/alertas-puerta';

const CHROME_ANDROID =
  'Mozilla/5.0 (Linux; Android 14; SM-A145M) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';

/** Sacar a una persona del evento (HU-M204). Requiere Docker. */
describe('Sacar a una persona del evento (HU-M204)', () => {
  let base: BaseDePrueba;
  let api: ApiDePrueba;
  let evento: EventoDePrueba;
  let coorganizadora: PersonaDePrueba;
  let registrador: PersonaDePrueba;
  const libro = new LibroService(new LibroRepository());
  let ip = 0;

  beforeAll(async () => {
    base = await startBaseDePrueba();
    api = await startApiDePrueba(base);
    evento = await createEventoDePrueba(base, { estado: 'en_curso' });
    await base.sistema.db
      .update(eventos)
      .set({ retosRequierenCheckIn: false, registroPuertaActivo: true, pedirCelular: 'opcional' })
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

  async function newAsistente(datos: Partial<typeof asistentes.$inferInsert> = {}) {
    const id = uuidv7();
    await base.sistema.db.insert(asistentes).values({
      id,
      organizacionId: evento.organizacionId,
      eventoId: evento.eventoId,
      nombre: `Ana Pérez ${id.slice(-5)}`,
      estado: 'presente',
      ...datos,
    });
    return id;
  }

  /** Una persona con su celular vinculado (la sesión de la app). */
  async function newCelular(): Promise<{ asistenteId: string; cookie: string }> {
    const asistenteId = await newAsistente();
    const { token, hash } = createTokenAleatorio();
    await base.sistema.db.insert(invitaciones).values({
      id: uuidv7(),
      organizacionId: evento.organizacionId,
      eventoId: evento.eventoId,
      asistenteId,
      tokenHash: hash,
      tokenCifrado: Buffer.from('cifrado-de-prueba'),
      estado: 'enviada',
    });
    const par = await createParLlaves();
    ip++;
    const respuesta = await api.app.inject({
      method: 'POST',
      url: '/api/v1/acceso/vincular',
      remoteAddress: `10.9.${Math.floor(ip / 250)}.${(ip % 250) + 1}`,
      headers: { 'user-agent': CHROME_ANDROID },
      payload: {
        tipo: 'invitacion',
        token,
        llavePublica: await exportLlavePublica(par),
        deviceId: Buffer.from(crypto.getRandomValues(new Uint8Array(16))).toString('base64url'),
        terminos: { version: VERSION_TERMINOS, privacidad: VERSION_TERMINOS },
      },
    });
    expect(respuesta.statusCode).toBe(201);
    const cookie = respuesta.cookies.find((c) => c.name === 'px_asistente')?.value ?? '';
    return { asistenteId, cookie: `px_asistente=${cookie}` };
  }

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

  async function cumplir(asistenteId: string, retoId: string) {
    await withOrganizacion(base.app.db, evento.organizacionId, (tx) =>
      libro.addMovimiento(tx, {
        eventoId: evento.eventoId,
        asistenteId,
        tipo: 'reto',
        origen: 'asistente',
        retoId,
      }),
    );
  }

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

  function post(url: string, cuerpo: object, persona = coorganizadora, clave = uuidv7()) {
    return api.app.inject({
      method: 'POST',
      url: `/api/v1${url}`,
      headers: {
        cookie: persona.cookie,
        'content-type': 'application/json',
        'idempotency-key': clave,
      },
      payload: JSON.stringify(cuerpo),
    });
  }

  function get(url: string, cookie = coorganizadora.cookie) {
    return api.app.inject({ method: 'GET', url: `/api/v1${url}`, headers: { cookie } });
  }

  const sacar = (asistenteId: string, cuerpo: object, persona = coorganizadora) =>
    post(`/eventos/${evento.eventoId}/asistentes/${asistenteId}/sacar`, cuerpo, persona);
  const readmitir = (asistenteId: string, motivo: string, persona = coorganizadora) =>
    post(`/eventos/${evento.eventoId}/asistentes/${asistenteId}/readmitir`, { motivo }, persona);

  async function getPersona(asistenteId: string) {
    const [fila] = await base.sistema.db
      .select({
        estado: asistentes.estado,
        sacadoAt: asistentes.sacadoAt,
        sacadoMotivo: asistentes.sacadoMotivo,
        saldo: saldos.puntos,
      })
      .from(asistentes)
      .leftJoin(saldos, eq(saldos.asistenteId, asistentes.id))
      .where(eq(asistentes.id, asistenteId));
    return fila;
  }

  /** Las rutas de la app que hacen participar, sin firma: el guard responde antes. */
  async function getRespuestasApp(cookie: string) {
    const pedidos = [
      { url: '/api/v1/app/reclamos', payload: '{}' },
      { url: `/api/v1/app/cobros/${'x'.repeat(43)}/confirmar`, payload: '' },
      { url: `/api/v1/app/retos/${uuidv7()}/fotos`, payload: '' },
    ];
    const codigos: string[] = [];
    for (const pedido of pedidos) {
      const respuesta = await api.app.inject({
        method: 'POST',
        url: pedido.url,
        headers: {
          cookie,
          'idempotency-key': uuidv7(),
          ...(pedido.payload ? { 'content-type': 'application/json' } : {}),
        },
        payload: pedido.payload,
      });
      codigos.push(`${String(respuesta.statusCode)} ${String(respuesta.json().code)}`);
    }
    return codigos;
  }

  it('sacar sin anular retos: la sesión sigue, la app rechaza participar y la puerta dice por qué', async () => {
    const { asistenteId, cookie } = await newCelular();
    await cumplir(asistenteId, await newReto(20));
    const antes = await getRespuestasApp(cookie);
    expect(antes.every((c) => !c.endsWith('ASISTENTE_SACADO'))).toBe(true);

    const respuesta = await sacar(asistenteId, { motivo: 'Alerta A5 del 10/12 15:32' });
    expect(respuesta.statusCode).toBe(200);
    expect(respuesta.json()).toMatchObject({ retosAnulados: 0, descontados: 0, saldo: 20 });
    expect(await getPersona(asistenteId)).toMatchObject({
      estado: 'cancelado',
      sacadoMotivo: 'Alerta A5 del 10/12 15:32',
      saldo: 20,
    });
    const [registro] = await base.sistema.db
      .select({ antes: bitacora.antes, despues: bitacora.despues })
      .from(bitacora)
      .where(and(eq(bitacora.objetoId, asistenteId), eq(bitacora.accion, 'asistente.sacar')));
    expect(registro).toMatchObject({
      antes: { estado: 'presente' },
      despues: { motivo: 'Alerta A5 del 10/12 15:32', retosAnulados: 0 },
    });
    const avisos = await base.sistema.db
      .select({ payload: outbox.payload })
      .from(outbox)
      .where(eq(outbox.tipo, 'asistente.sacado'));
    expect(avisos.map((a) => a.payload)).toContainEqual({
      eventoId: evento.eventoId,
      asistenteId,
    });

    // La sesión no se corta: ve su estado, con la franja.
    const estado = await get('/app/estado', cookie);
    expect(estado.statusCode).toBe(200);
    expect(estado.json()).toMatchObject({ sacado: true, saldo: 20 });
    // Escanear, canjear y enviar fotos: ASISTENTE_SACADO, sin datos personales.
    expect(await getRespuestasApp(cookie)).toEqual([
      '403 ASISTENTE_SACADO',
      '403 ASISTENTE_SACADO',
      '403 ASISTENTE_SACADO',
    ]);
    // La puerta: ASISTENTE_CANCELADO con la frase para el equipo.
    const checkIn = await post(`/asistentes/${asistenteId}/check-in`, { metodo: 'busqueda' });
    expect(checkIn.json()).toMatchObject({
      code: 'ASISTENTE_CANCELADO',
      detail: 'Fue sacada del evento: Alerta A5 del 10/12 15:32',
    });
    // Acceso nuevo: no, hasta volver a admitirla.
    const acceso = await post(`/asistentes/${asistenteId}/accesos`, {}, registrador);
    expect(acceso.json().code).toBe('ASISTENTE_SACADO');
    // La ficha lo dice.
    expect((await get(`/asistentes/${asistenteId}/ficha`)).json().sacado).toMatchObject({
      motivo: 'Alerta A5 del 10/12 15:32',
      por: 'Carla C.',
    });
    // Sacarla otra vez no hace nada.
    expect((await sacar(asistenteId, { motivo: 'Otra vez más' })).json().code).toBe('VALIDACION');
  });

  it('volver a admitir: vuelve a su estado, puede participar y el acceso nuevo funciona; no devuelve puntos', async () => {
    const { asistenteId, cookie } = await newCelular();
    await cumplir(asistenteId, await newReto(25));
    await sacar(asistenteId, { motivo: 'Hizo trampa en el stand', anularRetos: true });
    expect((await getPersona(asistenteId))?.saldo).toBe(0);

    // El registrador no puede volver a admitir.
    expect((await readmitir(asistenteId, 'Fue un error', registrador)).statusCode).toBe(403);
    const respuesta = await readmitir(asistenteId, 'Fue un error del stand');
    expect(respuesta.statusCode).toBe(200);
    expect(respuesta.json()).toEqual({ asistenteId, estado: 'presente' });
    expect(await getPersona(asistenteId)).toMatchObject({
      estado: 'presente',
      sacadoAt: null,
      sacadoMotivo: null,
      // Los retos anulados no vuelven.
      saldo: 0,
    });
    expect((await get('/app/estado', cookie)).json().sacado).toBe(false);
    expect((await getRespuestasApp(cookie)).every((c) => !c.endsWith('ASISTENTE_SACADO'))).toBe(
      true,
    );
    expect((await post(`/asistentes/${asistenteId}/accesos`, {}, registrador)).statusCode).toBe(
      422, // Ya tiene celular: pide el motivo, como a cualquiera (HU-304).
    );
    expect(
      (
        await post(
          `/asistentes/${asistenteId}/accesos`,
          { motivo: { tipo: 'cambio_celular' } },
          registrador,
        )
      ).statusCode,
    ).toBe(201);

    // *Lo que se hizo*: la anulación, la sacada y la vuelta, del más nuevo al más viejo.
    const historial = await get(
      `/eventos/${evento.eventoId}/asistentes/${asistenteId}/lo-que-se-hizo`,
      registrador.cookie,
    );
    expect(historial.statusCode).toBe(200);
    const tipos = (historial.json().items as { tipo: string }[]).map((i) => i.tipo);
    expect(tipos[0]).toBe('readmitida');
    expect(tipos).toEqual(expect.arrayContaining(['sacada', 'reto_anulado']));
  });

  it('con anular sus retos y saldo insuficiente: el saldo queda en 0 y los cupos se liberan', async () => {
    const persona = await newAsistente();
    const retoUno = await newReto(20, 5);
    const retoDos = await newReto(30, 5);
    await cumplir(persona, retoUno);
    await cumplir(persona, retoDos);
    await gastar(persona, 40);

    const respuesta = await sacar(persona, { motivo: 'Alerta A5 del 10/12', anularRetos: true });
    expect(respuesta.json()).toMatchObject({
      retosAnulados: 2,
      descontados: 10,
      faltaron: 40,
      saldo: 0,
    });
    const topes = await base.sistema.db
      .select({ id: retos.id, tope: retos.topeTotal })
      .from(retos)
      .where(eq(retos.eventoId, evento.eventoId));
    const tope = new Map(topes.map((t) => [t.id, t.tope]));
    expect([tope.get(retoUno), tope.get(retoDos)]).toEqual([6, 6]);
  });

  it('solo D y C sacan; el registrador ve Lo que se hizo sin las frases de las alertas', async () => {
    const persona = await newAsistente();
    expect((await sacar(persona, { motivo: 'No corresponde' }, registrador)).statusCode).toBe(403);
    expect((await sacar(persona, { motivo: 'ok' })).json().code).toBe('VALIDACION');
    await base.sistema.db.insert(alertas).values({
      id: uuidv7(),
      organizacionId: evento.organizacionId,
      eventoId: evento.eventoId,
      tipo: 'A5',
      asistenteId: persona,
      datos: {},
      clave: `A5:${persona}:prueba`,
    });
    const deCoorganizadora = (
      await get(`/eventos/${evento.eventoId}/asistentes/${persona}/lo-que-se-hizo`)
    ).json().items as { titulo: string; detalle: string | null }[];
    expect(deCoorganizadora[0]?.titulo).toBe('Alerta A5 · Por revisar');
    expect(deCoorganizadora[0]?.detalle).toMatch(/reclamó en dos lugares/);
    const deRegistrador = (
      await get(
        `/eventos/${evento.eventoId}/asistentes/${persona}/lo-que-se-hizo`,
        registrador.cookie,
      )
    ).json().items as { detalle: string | null }[];
    expect(deRegistrador[0]?.detalle).toBeNull();
  });

  it('A12: registrarse de nuevo con el correo o el teléfono de una persona sacada; Quitar de la lista no cuenta', async () => {
    const sacada = await newAsistente({
      email: 'ana.perez@example.com',
      celular: '+59171234567',
      estado: 'registrado',
    });
    const quitada = await newAsistente({ celular: '+59170000001' });
    await sacar(sacada, { motivo: 'Trampa confirmada' });
    expect(
      (await post(`/asistentes/${quitada}/cancelar`, { motivo: 'Ya no viene' })).statusCode,
    ).toBeLessThan(300);

    const registrar = (cuerpo: object) =>
      post(`/eventos/${evento.eventoId}/puerta/registros`, cuerpo, registrador);
    const porCorreo = await registrar({ nombre: 'Ana P. Nueva', email: 'Ana.Perez@example.com' });
    expect(porCorreo.statusCode).toBe(201);
    const porTelefono = await registrar({
      nombre: 'Anita Otra',
      celular: '+59171234567',
      confirmarDuplicado: true,
    });
    expect(porTelefono.statusCode).toBe(201);
    const deQuitada = await registrar({
      nombre: 'Rosa Nueva',
      celular: '+59170000001',
      confirmarDuplicado: true,
    });
    expect(deQuitada.statusCode).toBe(201);

    const a12 = await base.sistema.db
      .select({
        asistenteId: alertas.asistenteId,
        prioridad: alertas.prioridad,
        datos: alertas.datos,
      })
      .from(alertas)
      .where(and(eq(alertas.eventoId, evento.eventoId), eq(alertas.tipo, 'A12')));
    const porId = new Map(a12.map((a) => [a.asistenteId, a]));
    expect(porId.get(porCorreo.json().id)).toEqual({
      asistenteId: porCorreo.json().id,
      prioridad: 'alta',
      datos: { otroAsistenteId: sacada, coincide: ['correo'] },
    });
    expect(porId.get(porTelefono.json().id)?.datos).toEqual({
      otroAsistenteId: sacada,
      coincide: ['telefono'],
    });
    expect(porId.has(deQuitada.json().id)).toBe(false);
    // Nunca el dato.
    expect(JSON.stringify(a12)).not.toContain('example.com');

    // Volver a admitir la cuenta vieja: su correo ya lo usa la nueva.
    const choque = await readmitir(sacada, 'Fue un error del stand');
    expect(choque.json()).toMatchObject({ code: 'ASISTENTE_YA_REGISTRADO' });
    expect((await getPersona(sacada))?.estado).toBe('cancelado');

    // La alerta se ve también en *Lo que se hizo* de la persona sacada.
    const historial = (
      await get(`/eventos/${evento.eventoId}/asistentes/${sacada}/lo-que-se-hizo`)
    ).json().items as { titulo: string; detalle: string }[];
    expect(historial.map((h) => h.titulo)).toContain(
      'Alerta A12 de una cuenta nueva · Por revisar',
    );
  });

  it('A12 por carnet (autorregistro o verificación): compara el número normalizado', async () => {
    const cifrador = { decrypt: (datos: Buffer) => datos };
    const sacada = await newAsistente({ ciCifrado: Buffer.from('4567890 LP') });
    await sacar(sacada, { motivo: 'Trampa confirmada' });
    const nueva = await newAsistente({ estado: 'registrado' });
    const otra = await newAsistente({ estado: 'registrado' });
    await withOrganizacion(base.app.db, evento.organizacionId, async (tx) => {
      const datos = { organizacionId: evento.organizacionId, eventoId: evento.eventoId };
      await checkA12(
        tx,
        { ...datos, asistenteId: nueva, email: null, celular: null, ci: ' 4567890 cb ' },
        cifrador,
      );
      await checkA12(
        tx,
        { ...datos, asistenteId: otra, email: null, celular: null, ci: '1234567' },
        cifrador,
      );
    });
    const a12 = await base.sistema.db
      .select({ asistenteId: alertas.asistenteId, datos: alertas.datos })
      .from(alertas)
      .where(and(eq(alertas.eventoId, evento.eventoId), eq(alertas.tipo, 'A12')));
    expect(a12.find((a) => a.asistenteId === nueva)?.datos).toEqual({
      otroAsistenteId: sacada,
      coincide: ['carnet'],
    });
    expect(a12.some((a) => a.asistenteId === otra)).toBe(false);
  });

  it('describeAlerta A12: qué coincide y con quién, sin el dato', () => {
    expect(
      describeAlerta('A12', {
        nombre: 'Ana Pérez',
        modelo: null,
        datos: { otroAsistenteId: 'x', coincide: ['correo', 'carnet'] },
        nombres: new Map([['x', 'Ana Paola Pérez']]),
      }),
    ).toBe(
      'Ana Pérez se registró de nuevo: coincide el correo y el carnet con Ana P., a quien sacaron del evento',
    );
  });
});
