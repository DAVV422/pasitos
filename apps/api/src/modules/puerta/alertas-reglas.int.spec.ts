import { and, eq } from 'drizzle-orm';
import {
  alertas,
  asistentes,
  bitacora,
  escaneos,
  lugares,
  pantallas,
  withOrganizacion,
} from '@pasitos/db';
import { startBaseDePrueba, type BaseDePrueba } from '@pasitos/db/pruebas';
import { VERSION_TERMINOS } from '@pasitos/dominio';
import { createParLlaves, exportLlavePublica } from '@pasitos/firmas';
import { uuidv7 } from 'uuidv7';
import { startApiDePrueba, type ApiDePrueba } from '../../pruebas/api-de-prueba';
import { checkA5 } from '../acceso/reglas-alertas';
import {
  addRol,
  createEventoDePrueba,
  createPersonaConSesion,
  type EventoDePrueba,
  type PersonaDePrueba,
} from '../../pruebas/equipo-de-prueba';

const CHROME_ANDROID =
  'Mozilla/5.0 (Linux; Android 14; SM-A145M) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';

/** Las reglas de alerta A3, A4, A5 y A7 y la lista del panel (HU-318, HU-M201). Requiere Docker. */
describe('Alertas de trampa (HU-318)', () => {
  let base: BaseDePrueba;
  let api: ApiDePrueba;
  let evento: EventoDePrueba;
  let registrador: PersonaDePrueba;
  let dueno: PersonaDePrueba;
  let ip = 0;

  beforeAll(async () => {
    base = await startBaseDePrueba();
    api = await startApiDePrueba(base);
    evento = await createEventoDePrueba(base, { estado: 'en_curso' });
    registrador = await createPersonaConSesion(base, 'Luis Condori');
    dueno = await createPersonaConSesion(base, 'Diana Dueña');
    await addRol(base, evento, registrador, 'registrador');
    await addRol(base, evento, dueno, 'dueno');
  }, 180_000);

  afterAll(async () => {
    await api?.close();
    await base?.stop();
  });

  function getAlertas(tipo: string) {
    return base.sistema.db
      .select()
      .from(alertas)
      .where(and(eq(alertas.eventoId, evento.eventoId), eq(alertas.tipo, tipo)));
  }

  function post(url: string, persona: PersonaDePrueba, cuerpo: object) {
    return api.app.inject({
      method: 'POST',
      url: `/api/v1${url}`,
      headers: {
        cookie: persona.cookie,
        'content-type': 'application/json',
        'idempotency-key': uuidv7(),
      },
      payload: JSON.stringify(cuerpo),
    });
  }

  async function vincularConQr(asistenteId: string, motivo?: object) {
    const acceso = (
      await post(`/asistentes/${asistenteId}/accesos`, registrador, motivo ? { motivo } : {})
    ).json();
    const par = await createParLlaves();
    ip++;
    const respuesta = await api.app.inject({
      method: 'POST',
      url: '/api/v1/acceso/vincular',
      remoteAddress: `10.3.${Math.floor(ip / 250)}.${(ip % 250) + 1}`,
      headers: { 'user-agent': CHROME_ANDROID },
      payload: {
        tipo: 'qr',
        token: (acceso.qr as string).split('/acceso/qr/')[1],
        llavePublica: await exportLlavePublica(par),
        deviceId: Buffer.from(crypto.getRandomValues(new Uint8Array(16))).toString('base64url'),
        terminos: { version: VERSION_TERMINOS, privacidad: VERSION_TERMINOS },
      },
    });
    expect(respuesta.statusCode).toBe(201);
    return `px_asistente=${respuesta.cookies.find((c) => c.name === 'px_asistente')?.value ?? ''}`;
  }

  async function newAsistente() {
    const id = uuidv7();
    await base.sistema.db.insert(asistentes).values({
      id,
      organizacionId: evento.organizacionId,
      eventoId: evento.eventoId,
      nombre: `Persona ${id.slice(-6)}`,
      estado: 'registrado',
    });
    return id;
  }

  /** Una pantalla en un lugar nuevo (HU-M201). */
  async function newPantallaEn(nombreLugar: string) {
    const lugarId = uuidv7();
    await base.sistema.db.insert(lugares).values({
      id: lugarId,
      organizacionId: evento.organizacionId,
      eventoId: evento.eventoId,
      tipo: 'stand',
      nombre: nombreLugar,
    });
    const pantallaId = uuidv7();
    await base.sistema.db.insert(pantallas).values({
      id: pantallaId,
      organizacionId: evento.organizacionId,
      eventoId: evento.eventoId,
      nombre: `Tablet ${nombreLugar}`,
      lugarId,
      estado: 'activa',
    });
    return pantallaId;
  }

  /** A mitad de un minuto: la clave de la A5 es por minuto y no debe partirse la ráfaga. */
  const T0 = Date.UTC(2026, 11, 10, 15, 0, 20);
  const enSegundo = (s: number) => new Date(T0 + s * 1000);

  /** Un escaneo aceptado escrito como lo deja el reclamo, y la regla A5 en la misma transacción. */
  async function escanear(asistenteId: string, pantallaId: string, segundo: number) {
    await withOrganizacion(base.app.db, evento.organizacionId, async (tx) => {
      await tx.insert(escaneos).values({
        id: uuidv7(),
        organizacionId: evento.organizacionId,
        eventoId: evento.eventoId,
        pantallaId,
        asistenteId,
        resultado: 'aceptado',
        createdAt: enSegundo(segundo),
      });
      await checkA5(tx, {
        organizacionId: evento.organizacionId,
        eventoId: evento.eventoId,
        asistenteId,
        ahora: enSegundo(segundo),
      });
    });
  }

  describe('A5 (HU-M201): 3 escaneos en 10 s en al menos 2 lugares', () => {
    let standCuatro: string;
    let standCinco: string;

    beforeAll(async () => {
      standCuatro = await newPantallaEn('Stand Cuatro');
      standCinco = await newPantallaEn('Stand Cinco');
    });

    const deLaPersona = async (asistenteId: string) =>
      (await getAlertas('A5')).filter((a) => a.asistenteId === asistenteId);

    it('stands pegados a 1 s: sin alerta', async () => {
      const asistenteId = await newAsistente();
      await escanear(asistenteId, standCuatro, 0);
      await escanear(asistenteId, standCinco, 1);
      expect(await deLaPersona(asistenteId)).toHaveLength(0);
    });

    it('tres retos del mismo stand en 5 s: sin alerta', async () => {
      const asistenteId = await newAsistente();
      await escanear(asistenteId, standCuatro, 0);
      await escanear(asistenteId, standCuatro, 2);
      await escanear(asistenteId, standCuatro, 5);
      expect(await deLaPersona(asistenteId)).toHaveLength(0);
    });

    it('tres en 11 s: sin alerta', async () => {
      const asistenteId = await newAsistente();
      await escanear(asistenteId, standCuatro, 0);
      await escanear(asistenteId, standCinco, 5);
      await escanear(asistenteId, standCuatro, 11);
      expect(await deLaPersona(asistenteId)).toHaveLength(0);
    });

    it('Stand Cuatro → Stand Cinco → Stand Cuatro en 8 s: alerta con los lugares y los segundos', async () => {
      const asistenteId = await newAsistente();
      await escanear(asistenteId, standCuatro, 0);
      await escanear(asistenteId, standCinco, 4);
      await escanear(asistenteId, standCuatro, 8);
      const a5 = await deLaPersona(asistenteId);
      expect(a5).toHaveLength(1);
      expect(a5[0]?.clave).toBe(`A5:${asistenteId}:${String(Math.floor(T0 / 60_000))}`);
      expect(a5[0]?.datos).toMatchObject({
        segundos: 8,
        escaneos: [
          { pantallaId: standCuatro },
          { pantallaId: standCinco },
          { pantallaId: standCuatro },
        ],
      });
      // Sin datos personales en la alerta.
      expect(JSON.stringify(a5[0]?.datos)).not.toMatch(/Persona|@/);

      const lista = await api.app.inject({
        method: 'GET',
        url: `/api/v1/eventos/${evento.eventoId}/alertas?tipo=A5`,
        headers: { cookie: dueno.cookie },
      });
      const item = (lista.json().items as { id: string; frase: string }[]).find(
        (i) => i.id === a5[0]?.id,
      );
      expect(item?.frase).toBe(
        `Persona ${asistenteId.slice(-6)} escaneó 3 veces en 8 s en Stand Cuatro, Stand Cinco y Stand Cuatro`,
      );
    });

    it('una ráfaga de 6 escaneos en 10 s en 2 lugares: una sola alerta', async () => {
      const asistenteId = await newAsistente();
      for (let i = 0; i < 6; i++) {
        await escanear(asistenteId, i % 2 === 0 ? standCuatro : standCinco, i * 2);
      }
      expect(await deLaPersona(asistenteId)).toHaveLength(1);
    });

    it('una A5 de antes (con `pantallas`) conserva su frase', async () => {
      const asistenteId = await newAsistente();
      const id = uuidv7();
      await base.sistema.db.insert(alertas).values({
        id,
        organizacionId: evento.organizacionId,
        eventoId: evento.eventoId,
        tipo: 'A5',
        asistenteId,
        datos: { pantallas: [standCuatro, standCinco] },
        clave: `A5:${asistenteId}:vieja`,
      });
      const lista = await api.app.inject({
        method: 'GET',
        url: `/api/v1/eventos/${evento.eventoId}/alertas?tipo=A5`,
        headers: { cookie: dueno.cookie },
      });
      const item = (lista.json().items as { id: string; frase: string }[]).find((i) => i.id === id);
      expect(item?.frase).toBe(
        `Persona ${asistenteId.slice(-6)} reclamó en dos lugares distintos en menos de un minuto`,
      );
    });
  });

  it('A3: más de 15 personas registradas por el mismo registrador en 10 minutos, una sola alerta', async () => {
    for (let i = 0; i < 15; i++) {
      expect(
        (
          await post(`/eventos/${evento.eventoId}/puerta/registros`, registrador, {
            nombre: `Fila ${i} Ñandú${i * 7}`,
            confirmarDuplicado: true,
          })
        ).statusCode,
      ).toBe(201);
    }
    expect(await getAlertas('A3')).toHaveLength(0);
    for (let i = 15; i < 18; i++) {
      await post(`/eventos/${evento.eventoId}/puerta/registros`, registrador, {
        nombre: `Fila ${i} Quinua${i * 11}`,
        confirmarDuplicado: true,
      });
    }
    const a3 = await getAlertas('A3');
    expect(a3).toHaveLength(1);
    expect(a3[0]?.datos).toMatchObject({ registradorId: registrador.usuarioId, personas: 16 });
  });

  it('A4: más de 2 revinculaciones del mismo asistente', async () => {
    const asistenteId = await newAsistente();
    await vincularConQr(asistenteId);
    await vincularConQr(asistenteId, { tipo: 'cambio_celular' });
    await vincularConQr(asistenteId, { tipo: 'borro_datos' });
    expect((await getAlertas('A4')).filter((a) => a.asistenteId === asistenteId)).toHaveLength(0);
    await vincularConQr(asistenteId, { tipo: 'cambio_celular' });
    expect((await getAlertas('A4')).filter((a) => a.asistenteId === asistenteId)).toHaveLength(1);
  });

  it('A7: el celular anulado que intenta más de 3 veces', async () => {
    const asistenteId = await newAsistente();
    const viejo = await vincularConQr(asistenteId);
    await vincularConQr(asistenteId, { tipo: 'cambio_celular' });
    for (let i = 0; i < 4; i++) {
      const r = await api.app.inject({
        method: 'GET',
        url: '/api/v1/app/estado',
        headers: { cookie: viejo },
      });
      expect(r.json().code).toBe('DISPOSITIVO_NO_VINCULADO');
    }
    const a7 = (await getAlertas('A7')).filter((a) => a.asistenteId === asistenteId);
    expect(a7).toHaveLength(1);
  });

  it('la lista del dueño: la frase y el modelo, sin IP ni huella; marcar revisada pide nota', async () => {
    const respuesta = await api.app.inject({
      method: 'GET',
      url: `/api/v1/eventos/${evento.eventoId}/alertas`,
      headers: { cookie: dueno.cookie },
    });
    expect(respuesta.statusCode).toBe(200);
    expect(respuesta.body).not.toMatch(/huella|"ip"|10\.3\./);
    const items = respuesta.json().items as {
      id: string;
      tipo: string;
      frase: string;
      modelo: string | null;
    }[];
    const a3 = items.find((i) => i.tipo === 'A3');
    expect(a3?.frase).toBe('Luis C. registró o vinculó 16 personas en 10 minutos');
    const a7 = items.find((i) => i.tipo === 'A7');
    expect(a7?.frase).toMatch(
      /El celular anulado de Persona \w+ \(Chrome en Android\) sigue intentando entrar/,
    );

    const sinNota = await post(`/alertas/${a3?.id}/resolver`, dueno, { resolucion: 'revisada' });
    expect(sinNota.json().code).toBe('VALIDACION');
    const revisada = await post(`/alertas/${a3?.id}/resolver`, dueno, {
      resolucion: 'revisada',
      nota: 'Era la fila de la mañana, todo bien',
    });
    expect(revisada.json()).toMatchObject({ estado: 'resuelta', resolucion: 'revisada' });
    const [fila] = await base.sistema.db
      .select({ despues: bitacora.despues })
      .from(bitacora)
      .where(and(eq(bitacora.objetoId, a3?.id ?? ''), eq(bitacora.accion, 'alerta.resolver')));
    expect(fila?.despues).toMatchObject({ resolucion: 'revisada' });
    // El registrador no ve las A1–A11.
    const delRegistrador = await api.app.inject({
      method: 'GET',
      url: `/api/v1/eventos/${evento.eventoId}/alertas`,
      headers: { cookie: registrador.cookie },
    });
    expect(
      (delRegistrador.json().items as { tipo: string }[]).every((i) => i.tipo === 'no_fui_yo'),
    ).toBe(true);
  });
});
