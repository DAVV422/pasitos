import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { and, eq } from 'drizzle-orm';
import {
  alertas,
  asistentes,
  bitacora,
  dispositivos,
  enviosCorreo,
  eventos,
  invitaciones,
  personasEvento,
  retoPersonaEscaneos,
  saldos,
  vinculaciones,
} from '@pasitos/db';
import { startBaseDePrueba, type BaseDePrueba } from '@pasitos/db/pruebas';
import { VERSION_TERMINOS } from '@pasitos/dominio';
import { createParLlaves, exportLlavePublica, hashCuerpo, signPedido } from '@pasitos/firmas';
import { uuidv7 } from 'uuidv7';
import { startApiDePrueba, type ApiDePrueba } from '../../pruebas/api-de-prueba';
import {
  addRol,
  createEventoDePrueba,
  createPersonaConSesion,
  type EventoDePrueba,
  type PersonaDePrueba,
} from '../../pruebas/equipo-de-prueba';
import { buildQrEntrada, buildQrEntradaFija } from '../acceso/entrada';
import { buildMultipart, createImagen } from '../archivos/pruebas/archivos-de-prueba';
import { createTokenAleatorio } from '../auth/auth.repository';

interface Celular {
  readonly asistenteId: string;
  readonly nombre: string;
  readonly codigo: string;
  readonly par: CryptoKeyPair;
  readonly cookie: string;
}
interface FilaPersona {
  id: string;
  nombre: string;
  tieneEntrada: boolean;
  entrada: { codigo: string; sirve: boolean } | null;
  papeles: { papel: string; etiqueta: string | null }[];
  retos: { id: string; escaneos: number }[];
}

/** Las personas invitadas (HU-M421) y escanear su entrada (HU-M420). Requiere Docker. */
describe('Personas invitadas', () => {
  let base: BaseDePrueba;
  let api: ApiDePrueba;
  let carpeta: string;
  let evento: EventoDePrueba;
  let dueno: PersonaDePrueba;
  let ip = 0;
  /** Todo lo que recibió la app: al final se revisa que no diga datos de otras personas. */
  const recibido: string[] = [];
  const privados: string[] = [];

  beforeAll(async () => {
    base = await startBaseDePrueba();
    carpeta = await mkdtemp(join(tmpdir(), 'pasitos-personas-'));
    api = await startApiDePrueba(base, { archivosDir: carpeta });
    dueno = await createPersonaConSesion(base, 'Dueña');
  }, 180_000);
  afterAll(async () => {
    await api?.close();
    await base?.stop();
    await rm(carpeta, { recursive: true, force: true });
  });

  beforeEach(async () => {
    evento = await createEventoDePrueba(base, { estado: 'en_curso' });
    await addRol(base, evento, dueno, 'dueno');
    const ahora = api.reloj.now().getTime();
    await base.sistema.db
      .update(eventos)
      .set({ inicioAt: new Date(ahora - 3_600_000), finAt: new Date(ahora + 8 * 3_600_000) })
      .where(eq(eventos.id, evento.eventoId));
  });

  function panel(
    method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
    url: string,
    body?: object,
    quien = dueno,
  ) {
    return api.app.inject({
      method,
      url: `/api/v1${url}`,
      headers: { cookie: quien.cookie, ...(body ? { 'idempotency-key': uuidv7() } : {}) },
      ...(body ? { payload: body } : {}),
    });
  }

  const ficha = (datos: object = {}) => ({
    nombre: 'Ana Rojas',
    papeles: [{ papel: 'mentor' }],
    aceptaAparecer: true,
    ...datos,
  });
  async function newPersona(datos: object = {}): Promise<string> {
    const creada = await panel('POST', `/eventos/${evento.eventoId}/personas`, ficha(datos));
    expect(creada.statusCode, creada.body).toBe(201);
    return (creada.json() as { id: string }).id;
  }
  const listar = async (quien = dueno) =>
    (
      (await panel('GET', `/eventos/${evento.eventoId}/personas`, undefined, quien)).json() as {
        items: FilaPersona[];
      }
    ).items;
  const vincular = (id: string, asistenteId: string | null, confirmar = false) =>
    panel('PUT', `/personas/${id}/entrada`, { asistenteId, confirmar });
  async function newActividad(datos: object = {}): Promise<string> {
    const creada = await panel('POST', `/eventos/${evento.eventoId}/actividades`, {
      titulo: 'Charla de apertura',
      inicioAt: api.reloj.now().toISOString(),
      ...datos,
    });
    expect(creada.statusCode, creada.body).toBe(201);
    return (creada.json() as { id: string }).id;
  }

  async function newCelular(nombre = 'Persona Prueba', estado = 'presente'): Promise<Celular> {
    const asistenteId = uuidv7();
    const email = `${asistenteId}@example.com`;
    const [persona] = await base.sistema.db
      .insert(asistentes)
      .values({
        id: asistenteId,
        organizacionId: evento.organizacionId,
        eventoId: evento.eventoId,
        nombre,
        email,
        estado,
      })
      .returning({ codigo: asistentes.codigoAsistente });
    privados.push(email, persona?.codigo ?? '');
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
      remoteAddress: `10.9.${String(Math.floor(ip / 250))}.${String(ip % 250)}`,
      headers: { 'user-agent': 'Mozilla/5.0 (Linux; Android 14; SM-A145M) Chrome/131.0.0.0' },
      payload: {
        tipo: 'invitacion',
        token,
        llavePublica: await exportLlavePublica(par),
        deviceId: Buffer.from(crypto.getRandomValues(new Uint8Array(16))).toString('base64url'),
        terminos: { version: VERSION_TERMINOS, privacidad: VERSION_TERMINOS },
      },
    });
    expect(respuesta.statusCode, respuesta.body).toBe(201);
    const cookie = respuesta.cookies.find((c) => c.name === 'px_asistente')?.value ?? '';
    return {
      asistenteId,
      nombre,
      codigo: persona?.codigo ?? '',
      par,
      cookie: `px_asistente=${cookie}`,
    };
  }
  async function firmado(celular: Celular, url: string, cuerpo: object = {}, clave = uuidv7()) {
    const texto = JSON.stringify(cuerpo);
    const pedido = {
      metodo: 'POST',
      ruta: `/api/v1/app${url}`,
      clave,
      timestamp: api.reloj.now().getTime(),
      hashCuerpo: await hashCuerpo(texto),
    };
    const respuesta = await api.app.inject({
      method: 'POST',
      url: pedido.ruta,
      headers: {
        cookie: celular.cookie,
        'content-type': 'application/json',
        'idempotency-key': clave,
        'x-pasitos-timestamp': String(pedido.timestamp),
        'x-pasitos-firma': await signPedido(celular.par.privateKey, pedido),
      },
      payload: texto,
    });
    recibido.push(respuesta.body);
    return respuesta;
  }

  async function saldoDe(celular: Celular): Promise<number> {
    const [fila] = await base.sistema.db
      .select({ puntos: saldos.puntos })
      .from(saldos)
      .where(eq(saldos.asistenteId, celular.asistenteId));
    return fila?.puntos ?? 0;
  }
  const codeDe = (r: { json: () => unknown }) => (r.json() as { code?: string }).code;

  async function getApp(celular: Celular, url: string) {
    const respuesta = await api.app.inject({
      method: 'GET',
      url: `/api/v1/app${url}`,
      headers: { cookie: celular.cookie },
    });
    return respuesta.json() as Record<string, never>;
  }
  async function getLlave(): Promise<Buffer> {
    const [fila] = await base.sistema.db
      .select({ llave: eventos.llaveEntradas })
      .from(eventos)
      .where(eq(eventos.id, evento.eventoId));
    if (!fila) throw new Error('sin evento');
    return fila.llave;
  }
  const getEntrada = async (celular: Celular) =>
    buildQrEntrada(await getLlave(), celular.asistenteId, api.reloj.now().getTime()).qr;
  const escanear = async (quien: Celular, aQuien: Celular, datos: object = {}) =>
    firmado(quien, '/retos/persona', { qr: await getEntrada(aQuien), ...datos });

  /** Un mentor con su celular y su ficha. */
  async function newMentor(nombre: string): Promise<{ celular: Celular; personaId: string }> {
    const celular = await newCelular(nombre);
    const personaId = await newPersona({ nombre });
    expect((await vincular(personaId, celular.asistenteId)).statusCode).toBe(204);
    return { celular, personaId };
  }
  async function newReto(personaIds: string[], cuantas = 1, datos: object = {}): Promise<string> {
    const creado = await panel('POST', `/eventos/${evento.eventoId}/retos`, {
      nombre: 'Habla con un mentor',
      tipo: 'persona',
      puntos: 10,
      topeTotal: 100,
      activo: true,
      persona: { personaIds, cuantas },
      ...datos,
    });
    expect(creado.statusCode, creado.body).toBe(201);
    return (creado.json() as { id: string }).id;
  }

  // ── HU-M421 ────────────────────────────────────────────────────────────────

  it('una persona con tres papeles y dos charlas se carga una vez', async () => {
    const charlas = [await newActividad(), await newActividad({ titulo: 'Taller de prototipos' })];
    await newPersona({
      papeles: [
        { papel: 'jurado', etiqueta: 'Jurado de innovación' },
        { papel: 'speaker' },
        { papel: 'mentor' },
      ],
      actividadIds: charlas,
    });
    const celular = await newCelular();
    const app = (await getApp(celular, '/evento')) as unknown as {
      personas: { nombre: string; papeles: { papel: string }[] }[];
      agenda: { expositor: string; personas: { nombre: string }[] }[];
    };
    expect(app.personas).toHaveLength(1);
    expect(app.personas[0]?.papeles.map((p) => p.papel)).toEqual(['speaker', 'mentor', 'jurado']);
    const suyas = app.agenda.filter((a) => a.personas.length > 0);
    expect(suyas.map((a) => a.expositor)).toEqual(['Ana Rojas', 'Ana Rojas']);
    expect(suyas[1]?.personas[0]?.nombre).toBe('Ana Rojas');
  });

  it('pide confirmar que está de acuerdo en aparecer y guarda quién lo confirmó', async () => {
    const sin = await panel(
      'POST',
      `/eventos/${evento.eventoId}/personas`,
      ficha({ aceptaAparecer: false }),
    );
    expect(sin.json()).toMatchObject({
      code: 'VALIDACION',
      errors: [{ field: 'aceptaAparecer' }],
    });
    const id = await newPersona();
    const [fila] = await base.sistema.db
      .select()
      .from(personasEvento)
      .where(eq(personasEvento.id, id));
    expect(fila?.aceptaConfirmadoPor).toBe(dueno.usuarioId);
    expect(fila?.aceptaAt).toBeInstanceOf(Date);
  });

  it('solo D y C la cargan; el resto la ve sin su entrada, y otra organización no la ve', async () => {
    const { personaId } = await newMentor('Ana Rojas');
    const mesa = await createPersonaConSesion(base, 'Operador');
    await addRol(base, evento, mesa, 'operador_mesa');
    const otro = await panel('POST', `/eventos/${evento.eventoId}/personas`, ficha(), mesa);
    expect(codeDe(otro)).toBe('SIN_PERMISO');
    expect((await listar(mesa))[0]).toMatchObject({ tieneEntrada: true, entrada: null });
    expect((await listar())[0]?.entrada).toMatchObject({ sirve: true });

    const ajeno = await createPersonaConSesion(base, 'Ajena');
    const otroEvento = await createEventoDePrueba(base);
    await addRol(base, otroEvento, ajeno, 'dueno');
    expect((await panel('PUT', `/personas/${personaId}`, ficha(), ajeno)).statusCode).toBe(404);
    // Ni con el sponsor o la actividad de otro evento.
    const cruzada = await panel(
      'POST',
      `/eventos/${evento.eventoId}/personas`,
      ficha({ actividadIds: [uuidv7()] }),
    );
    expect(cruzada.json()).toMatchObject({ errors: [{ field: 'actividadIds' }] });
  });

  it('crear su entrada no envía nada; su QR de acceso sirve y queda en la bitácora', async () => {
    const id = await newPersona();
    const correo = 'ana.rojas@example.com';
    const creada = await panel('POST', `/personas/${id}/entrada`, {
      nombre: 'Ana Rojas',
      email: correo,
    });
    expect(creada.statusCode, creada.body).toBe(201);
    expect(await base.sistema.db.$count(enviosCorreo, eq(enviosCorreo.destinatario, correo))).toBe(
      0,
    );
    const acceso = await panel('POST', `/personas/${id}/entrada/acceso`, {});
    expect(acceso.statusCode, acceso.body).toBe(200);
    expect((acceso.json() as { enlace: string }).enlace).toContain('/app/acceso/invitacion/');
    expect(
      await base.sistema.db.$count(
        bitacora,
        and(eq(bitacora.eventoId, evento.eventoId), eq(bitacora.accion, 'persona.entrada.view')),
      ),
    ).toBe(1);
    // La que ya se abrió no da otro acceso.
    const { personaId } = await newMentor('Luis Prueba');
    expect(codeDe(await panel('POST', `/personas/${personaId}/entrada/acceso`, {}))).toBe(
      'INVITACION_YA_USADA',
    );
  });

  it('una entrada es de una sola ficha, y si la quitan la ficha avisa', async () => {
    const { celular } = await newMentor('Ana Rojas');
    const otra = await newPersona({ nombre: 'Luis Prueba' });
    expect(codeDe(await vincular(otra, celular.asistenteId))).toBe('ENTRADA_YA_VINCULADA');
    await panel('POST', `/asistentes/${celular.asistenteId}/cancelar`, {});
    const [ana] = await listar();
    expect(ana).toMatchObject({ tieneEntrada: false, entrada: { sirve: false } });
    expect(codeDe(await vincular(otra, celular.asistenteId))).toBe('ENTRADA_NO_SIRVE');
  });

  it('cambiar o borrar la ficha borra la foto del disco', async () => {
    const subir = async () => {
      const { payload, contentType } = buildMultipart(
        'ana.png',
        'image/png',
        await createImagen('png', 300, 300),
      );
      const subida = await api.app.inject({
        method: 'POST',
        url: `/api/v1/eventos/${evento.eventoId}/archivos?proposito=foto_persona`,
        headers: { cookie: dueno.cookie, 'content-type': contentType },
        payload,
      });
      expect(subida.statusCode, subida.body).toBe(201);
      return (subida.json() as { id: string }).id;
    };
    const enDisco = () =>
      readdir(join(carpeta, 'eventos', evento.organizacionId, evento.eventoId)).catch(() => []);
    const primera = await subir();
    const id = await newPersona({ fotoArchivoId: primera });
    const segunda = await subir();
    // Con otra foto hay que confirmar de nuevo.
    const sin = await panel(
      'PUT',
      `/personas/${id}`,
      ficha({ fotoArchivoId: segunda, aceptaAparecer: false }),
    );
    expect(sin.json()).toMatchObject({ errors: [{ field: 'aceptaAparecer' }] });
    expect(
      (await panel('PUT', `/personas/${id}`, ficha({ fotoArchivoId: segunda }))).statusCode,
    ).toBe(200);
    expect(await enDisco()).toEqual([segunda]);
    expect((await panel('DELETE', `/personas/${id}`)).statusCode).toBe(204);
    expect(await enDisco()).toEqual([]);
  });

  it('la página pública no muestra «Personas» hasta que se marca; la agenda las nombra igual', async () => {
    await newActividad({ expositor: 'Texto de antes' });
    const conFicha = await newActividad({ titulo: 'Con ficha', expositor: 'No se ve' });
    await newPersona({ actividadIds: [conFicha], papeles: [{ papel: 'speaker' }] });
    const [{ slug } = { slug: '' }] = await base.sistema.db
      .update(eventos)
      .set({ visibilidad: 'publico', seccionesPublicas: ['agenda'] })
      .where(eq(eventos.id, evento.eventoId))
      .returning({ slug: eventos.slug });
    interface Publica {
      personas: { nombre: string }[];
      agenda: { titulo: string; expositor: string; personas: unknown[] }[];
    }
    const ver = async () =>
      (
        await api.app.inject({ method: 'GET', url: `/api/v1/publico/eventos/${slug}` })
      ).json() as Publica;
    const apagada = await ver();
    expect(apagada.personas).toEqual([]);
    const deAgenda = (p: Publica, titulo: string) => p.agenda.find((a) => a.titulo === titulo);
    expect(deAgenda(apagada, 'Con ficha')).toMatchObject({ expositor: 'Ana Rojas', personas: [] });
    expect(deAgenda(apagada, 'Charla de apertura')?.expositor).toBe('Texto de antes');

    await base.sistema.db
      .update(eventos)
      .set({ seccionesPublicas: ['agenda', 'personas'] })
      .where(eq(eventos.id, evento.eventoId));
    const prendida = await ver();
    expect(prendida.personas).toMatchObject([{ nombre: 'Ana Rojas' }]);
    expect(deAgenda(prendida, 'Con ficha')?.personas).toEqual([
      { nombre: 'Ana Rojas', posicion: 0 },
    ]);
  });

  // ── HU-M420 ────────────────────────────────────────────────────────────────

  it('escanear a la mentora da puntos una vez, aunque sean dos escaneos a la vez', async () => {
    const { celular: ana, personaId } = await newMentor('Ana Rojas');
    const retoId = await newReto([personaId]);
    const beto = await newCelular('Beto Prueba');
    const [a, b] = await Promise.all([escanear(beto, ana), escanear(beto, ana)]);
    const codigos = [a.statusCode, b.statusCode].sort();
    expect(codigos, a.body + b.body).toEqual([201, 409]);
    const buena = a.statusCode === 201 ? a : b;
    expect(buena.json()).toMatchObject({
      tipo: 'puntos',
      persona: { nombre: 'Ana Rojas' },
      puntos: 10,
      saldo: 10,
      hechas: 1,
      cuantas: 1,
    });
    expect(await saldoDe(beto)).toBe(10);
    // A quien escanean no le pasa nada.
    expect(await saldoDe(ana)).toBe(0);
    expect(codeDe(await escanear(beto, ana))).toBe('PERSONA_YA_ESCANEADA');
    expect((await listar())[0]?.retos).toMatchObject([{ id: retoId, escaneos: 1 }]);
  });

  it('con «3 personas», tres dan puntos tres veces y la cuarta no', async () => {
    const mentores = [];
    for (const n of ['Uno', 'Dos', 'Tres', 'Cuatro']) mentores.push(await newMentor(`Mentor ${n}`));
    await newReto(
      mentores.map((m) => m.personaId),
      3,
    );
    const beto = await newCelular('Beto Prueba');
    const resultados = [];
    for (const m of mentores) resultados.push(await escanear(beto, m.celular));
    expect(resultados.map((r) => r.statusCode)).toEqual([201, 201, 201, 409]);
    expect(codeDe(resultados[3] as never)).toBe('RETO_YA_COMPLETADO');
    expect(await saldoDe(beto)).toBe(30);
  });

  it('una captura vencida, la tarjeta impresa, la propia y otra cualquiera se rechazan', async () => {
    const { celular: ana, personaId } = await newMentor('Ana Rojas');
    await newReto([personaId]);
    const beto = await newCelular('Beto Prueba');
    const caro = await newCelular('Caro Prueba');
    const vieja = await getEntrada(ana);
    api.reloj.advance(61_000);
    const enviar = (qr: string, quien = beto) => firmado(quien, '/retos/persona', { qr });
    expect(codeDe(await enviar(vieja))).toBe('QR_VENCIDO');
    expect(codeDe(await enviar(buildQrEntradaFija(await getLlave(), ana.asistenteId)))).toBe(
      'ENTRADA_IMPRESA',
    );
    expect(codeDe(await enviar(await getEntrada(ana), ana))).toBe('ENTRADA_PROPIA');
    const sinReto = await escanear(beto, caro);
    expect(codeDe(sinReto)).toBe('PERSONA_SIN_RETO');
    expect(sinReto.body).not.toContain('Caro');
    expect(codeDe(await enviar('PXE1.x.y.z'))).toBe('QR_INVALIDO');
    expect(await saldoDe(beto)).toBe(0);
  });

  it('con varios retos pregunta cuál, y la respuesta vale aunque el QR ya haya cambiado', async () => {
    const { celular: ana, personaId } = await newMentor('Ana Rojas');
    await newReto([personaId], 1, { nombre: 'Conoce a Ana' });
    const segundo = await newReto([personaId], 1, { nombre: 'Habla con mentores', puntos: 25 });
    const beto = await newCelular('Beto Prueba');
    const pregunta = (await escanear(beto, ana)).json() as {
      tipo: string;
      retos: { id: string; nombre: string }[];
      prueba: string;
    };
    expect(pregunta.tipo).toBe('elegir');
    expect(pregunta.retos.map((r) => r.nombre)).toEqual(['Conoce a Ana', 'Habla con mentores']);
    expect(await saldoDe(beto)).toBe(0);
    api.reloj.advance(90_000);
    // La prueba es de quien escaneó.
    const caro = await newCelular('Caro Prueba');
    const elegir = { prueba: pregunta.prueba, retoId: segundo };
    expect(codeDe(await firmado(caro, '/retos/persona', elegir))).toBe('QR_INVALIDO');
    const elegido = await firmado(beto, '/retos/persona', elegir);
    expect(elegido.json()).toMatchObject({ reto: { id: segundo }, puntos: 25 });
    // El otro reto sigue libre, y con uno solo ya no pregunta.
    expect((await escanear(beto, ana)).json()).toMatchObject({ reto: { nombre: 'Conoce a Ana' } });
    api.reloj.advance(121_000);
    expect(codeDe(await firmado(beto, '/retos/persona', elegir))).toBe('QR_VENCIDO');
  });

  it('en una ruta en orden pregunta antes de perderla', async () => {
    const { celular: ana, personaId } = await newMentor('Ana Rojas');
    const { personaId: luisId } = await newMentor('Luis Prueba');
    const primero = await newReto([luisId], 1, { nombre: 'Conoce a Luis' });
    const segundo = await newReto([personaId], 1, { nombre: 'Conoce a Ana' });
    const ruta = await panel('POST', `/eventos/${evento.eventoId}/retos`, {
      nombre: 'Ruta de mentores',
      tipo: 'ruta',
      puntos: 50,
      topeTotal: 100,
      activo: true,
      config: {
        regla: 'seleccion',
        enOrden: true,
        retos: [primero, segundo].map((retoId) => ({ retoId, obligatorio: true })),
      },
    });
    expect(ruta.statusCode, ruta.body).toBe(201);
    const beto = await newCelular('Beto Prueba');
    const aviso = await escanear(beto, ana);
    expect(codeDe(aviso)).toBe('RETO_FUERA_DE_ORDEN');
    const { prueba } = (aviso.json() as { meta: { prueba: string } }).meta;
    const aceptado = await firmado(beto, '/retos/persona', { prueba, aceptaPerderRuta: true });
    expect(aceptado.statusCode, aceptado.body).toBe(201);
    expect(await saldoDe(beto)).toBe(10);
  });

  it('sin entrada no se activa; desvincular y borrar avisan, y el reto no queda roto', async () => {
    const sola = await newPersona({ nombre: 'Sin Entrada' });
    const inactivo = await newReto([sola], 1, { activo: false });
    const activar = await panel('POST', `/retos/${inactivo}/activar`);
    expect(activar.statusCode).not.toBe(200);

    const { celular: ana, personaId } = await newMentor('Ana Rojas');
    const { personaId: luisId } = await newMentor('Luis Prueba');
    const retoId = await newReto([personaId, luisId], 1);
    expect(codeDe(await vincular(personaId, null))).toBe('PERSONA_CON_RETO');
    expect((await vincular(personaId, null, true)).statusCode).toBe(204);
    expect((await vincular(personaId, ana.asistenteId)).statusCode).toBe(204);

    const beto = await newCelular('Beto Prueba');
    expect((await escanear(beto, ana)).statusCode).toBe(201);
    expect(codeDe(await panel('DELETE', `/personas/${personaId}`))).toBe('PERSONA_CON_RETO');
    expect((await panel('DELETE', `/personas/${personaId}?confirmar=true`)).statusCode).toBe(204);
    // Beto conserva lo suyo, y el escaneo queda sin decir a quién.
    expect(await saldoDe(beto)).toBe(10);
    const [escaneo] = await base.sistema.db
      .select()
      .from(retoPersonaEscaneos)
      .where(eq(retoPersonaEscaneos.retoId, retoId));
    expect(escaneo?.personaId).toBeNull();
    // Luis es la única que queda: sin ella el reto no se podría completar.
    expect(codeDe(await panel('DELETE', `/personas/${luisId}?confirmar=true`))).toBe(
      'RECURSO_EN_USO',
    );
  });

  it('con la misma huella vale igual y queda una alerta A17', async () => {
    const { celular: ana, personaId } = await newMentor('Ana Rojas');
    await newReto([personaId]);
    const beto = await newCelular('Beto Prueba');
    for (const c of [ana, beto]) {
      const [v] = await base.sistema.db
        .select({ id: vinculaciones.dispositivoId })
        .from(vinculaciones)
        .where(eq(vinculaciones.asistenteId, c.asistenteId));
      await base.sistema.db
        .update(dispositivos)
        .set({ huella: Buffer.alloc(32, 7) })
        .where(eq(dispositivos.id, v?.id ?? ''));
    }
    expect((await escanear(beto, ana)).statusCode).toBe(201);
    const filas = await base.sistema.db
      .select()
      .from(alertas)
      .where(and(eq(alertas.eventoId, evento.eventoId), eq(alertas.tipo, 'A17')));
    expect(filas).toHaveLength(1);
    expect(filas[0]?.datos).toMatchObject({ motivo: 'huella_persona', personaId });
  });

  it('al asistente nunca le llega el correo ni el código de la persona escaneada', () => {
    const todo = recibido.join('\n');
    expect(recibido.length).toBeGreaterThan(10);
    for (const dato of privados.filter(Boolean)) expect(todo).not.toContain(dato);
  });
});
