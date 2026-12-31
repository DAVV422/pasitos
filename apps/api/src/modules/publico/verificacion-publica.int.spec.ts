import { mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { and, eq } from 'drizzle-orm';
import {
  bitacora,
  eventos,
  fichasRetos,
  lotes,
  reportesSellados,
  retos,
  sponsors,
} from '@pasitos/db';
import { startBaseDePrueba, type BaseDePrueba } from '@pasitos/db/pruebas';
import type { Reporte } from '@pasitos/dominio';
import { buildReportesSellados, listHojasFicha } from '@pasitos/libro';
import {
  buildRaizFicha,
  verifyHojaFicha,
  verifyReporteSellado,
  type ManifiestoVerificacion,
} from '@pasitos/verificacion';
import { uuidv7 } from 'uuidv7';
import { startApiDePrueba, type ApiDePrueba } from '../../pruebas/api-de-prueba';
import {
  addRol,
  createEventoDePrueba,
  createPersonaConSesion,
  type EventoDePrueba,
  type PersonaDePrueba,
} from '../../pruebas/equipo-de-prueba';

/** Los lotes, la evidencia y el manifiesto de un reporte compartido (T-M412), con PostgreSQL real. */
describe('Verificación pública de un reporte (HU-403 §2)', () => {
  let base: BaseDePrueba;
  let api: ApiDePrueba;
  let apagado: ApiDePrueba;
  let dueno: PersonaDePrueba;
  const archivosDir = join(tmpdir(), `pasitos-verificacion-${process.pid}`);

  beforeAll(async () => {
    base = await startBaseDePrueba();
    api = await startApiDePrueba(base, { archivosDir, config: { LOTES_PUBLICOS: 'si' } });
    apagado = await startApiDePrueba(base, { archivosDir });
    dueno = await createPersonaConSesion(base, 'Dueña verificación');
  }, 180_000);

  afterAll(async () => {
    await api?.close();
    await apagado?.close();
    await base?.stop();
    await rm(archivosDir, { recursive: true, force: true });
  }, 60_000);

  const pedir = (
    url: string,
    opciones: { quien?: PersonaDePrueba; body?: object; en?: ApiDePrueba } = {},
  ) =>
    (opciones.en ?? api).app.inject({
      method: opciones.body ? 'PATCH' : 'GET',
      url: `/api/v1${url}`,
      headers: opciones.quien ? { cookie: opciones.quien.cookie } : {},
      ...(opciones.body ? { payload: opciones.body } : {}),
    });

  /** Un evento cerrado con dos sponsors, un reto cada uno, y dos lotes publicados. */
  async function createEventoPublicado(marca: string) {
    const evento = await createEventoDePrueba(base, { estado: 'cerrado', nombre: 'Feria sellada' });
    const { eventoId, organizacionId } = evento;
    await addRol(base, evento, dueno, 'dueno');
    await base.sistema.db
      .update(eventos)
      .set({
        tipo: 'real',
        contratoId: `C${'A'.repeat(55)}`,
        cierreEstado: 'listo',
        lotesPublicados: 'completo',
        evidenciaSha256: 'e'.repeat(64),
      })
      .where(eq(eventos.id, eventoId));
    const [alfa, beta] = [uuidv7(), uuidv7()];
    await base.sistema.db.insert(sponsors).values([
      { id: alfa, organizacionId, eventoId, nombre: 'Marca Alfa', orden: 1 },
      { id: beta, organizacionId, eventoId, nombre: 'Marca Beta', orden: 2 },
    ]);
    const reto = { organizacionId, eventoId, puntos: 10, topeTotal: 50 };
    await base.sistema.db.insert(retos).values([
      { ...reto, id: uuidv7(), nombre: 'Reto Alfa', sponsorId: alfa },
      { ...reto, id: uuidv7(), nombre: 'Reto Beta', sponsorId: beta },
    ]);
    const carpeta = `publicos/${organizacionId}/${eventoId}`;
    await mkdir(join(archivosDir, carpeta, 'lotes'), { recursive: true });
    await writeFile(join(archivosDir, carpeta, 'evidencia-stellar.json'), `{"de":"${marca}"}`);
    for (const numero of [1, 2]) {
      const archivoRuta = `${carpeta}/lotes/lote-00${numero}.json`;
      await writeFile(join(archivosDir, archivoRuta), `{"lote":${numero},"de":"${marca}"}`);
      await base.sistema.db.insert(lotes).values({
        id: uuidv7(),
        organizacionId,
        eventoId,
        numero,
        huellaAnterior: Buffer.alloc(32),
        raiz: Buffer.alloc(32),
        huella: Buffer.alloc(32, numero),
        cantidadMovimientos: 1,
        conteosPorReto: [],
        estado: 'confirmado',
        archivoRuta,
        archivoSha256: String(numero).repeat(64),
      });
    }
    return { evento, alfa };
  }

  async function share(url: string, body: object = { publico: true }): Promise<string> {
    const respuesta = await pedir(url, { quien: dueno, body });
    const { enlacePublico } = respuesta.json<{ enlacePublico: string | null }>();
    return enlacePublico?.split('/').at(-1) ?? '';
  }
  const shareEvento = async ({ eventoId }: EventoDePrueba) => {
    await pedir(`/eventos/${eventoId}/reporte`, { quien: dueno });
    return share(`/eventos/${eventoId}/reporte`);
  };

  it('el enlace del evento: manifiesto, lotes y evidencia, solo de ese evento', async () => {
    const { evento } = await createEventoPublicado('uno');
    const otro = await createEventoPublicado('dos');
    const token = await shareEvento(evento);
    const respuesta = await pedir(`/publico/reportes/${token}/verificacion`);
    expect(respuesta.statusCode).toBe(200);
    expect(respuesta.headers).toMatchObject({
      'cache-control': 'public, max-age=300',
      'x-robots-tag': 'noindex',
    });
    const manifiesto = respuesta.json<ManifiestoVerificacion>();
    expect(manifiesto).toMatchObject({
      lotes: 2,
      detalle: 'completo',
      conEvidencia: true,
      requiereCheckIn: true,
    });
    expect(manifiesto.retos.map((r) => r.nombre)).toEqual(
      expect.arrayContaining(['Reto Alfa', 'Reto Beta']),
    );
    expect(manifiesto.reporte.puntos).not.toBeNull();
    // Ningún id interno: ni del evento, ni de sponsors, ni de retos.
    expect(respuesta.body).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-/);

    const lote = await pedir(`/publico/reportes/${token}/lotes/2`);
    expect(lote.json()).toEqual({ lote: 2, de: 'uno' });
    expect(lote.headers).toMatchObject({
      // En Cloudflare seguiría disponible después de dejar de compartir.
      'cache-control': 'private, max-age=86400',
      'x-contenido-sha256': '2'.repeat(64),
      'content-type': 'application/json; charset=utf-8',
    });
    const evidencia = await pedir(`/publico/reportes/${token}/evidencia`);
    expect(evidencia.json()).toEqual({ de: 'uno' });
    expect(evidencia.headers['cache-control']).toContain('private');
    for (const numero of ['3', '0', '-1', '1.0', 'x', '..%2f..%2fevidencia-stellar', otro.alfa]) {
      expect((await pedir(`/publico/reportes/${token}/lotes/${numero}`)).statusCode).toBe(404);
    }
  });

  it('el enlace de un sponsor: los mismos lotes, sin nombres de otros y sin los puntos', async () => {
    const { evento, alfa } = await createEventoPublicado('sponsor');
    const token = await share(`/eventos/${evento.eventoId}/reporte/sponsors/${alfa}`);
    const respuesta = await pedir(`/publico/reportes-sponsor/${token}/verificacion`);
    expect(respuesta.statusCode).toBe(200);
    expect(respuesta.body).toContain('Reto Alfa');
    expect(respuesta.body).not.toMatch(/Beta|Feria/);
    const { retos: reglas, reporte } = respuesta.json<ManifiestoVerificacion>();
    expect(reglas.filter((r) => r.nombre)).toHaveLength(1);
    expect(reglas.length).toBeGreaterThan(1);
    expect(reporte.puntos).toBeNull();
    expect(reporte.retos.map((r) => r.nombre)).toEqual(['Reto Alfa']);
    expect((await pedir(`/publico/reportes-sponsor/${token}/lotes/1`)).statusCode).toBe(200);
    expect((await pedir(`/publico/reportes-sponsor/${token}/evidencia`)).statusCode).toBe(200);
    // El de un sponsor no abre el del evento.
    expect((await pedir(`/publico/reportes/${token}/lotes/1`)).statusCode).toBe(404);
  });

  it('al dejar de compartir o cambiar el enlace, con el anterior todo responde 404', async () => {
    const { evento, alfa } = await createEventoPublicado('revocado');
    const urlEvento = `/eventos/${evento.eventoId}/reporte`;
    const casos = [
      ['reportes', await shareEvento(evento), urlEvento],
      [
        'reportes-sponsor',
        await share(`${urlEvento}/sponsors/${alfa}`),
        `${urlEvento}/sponsors/${alfa}`,
      ],
    ] as const;
    const caminos = ['verificacion', 'lotes/1', 'evidencia'];
    const getCodigos = async (ruta: string, token: string) =>
      Promise.all(
        caminos.map(async (c) => (await pedir(`/publico/${ruta}/${token}/${c}`)).statusCode),
      );
    for (const [ruta, token, url] of casos) {
      expect(await getCodigos(ruta, token)).toEqual([200, 200, 200]);
      const nuevo = await share(url, { publico: true, cambiarEnlace: true });
      expect(await getCodigos(ruta, token)).toEqual([404, 404, 404]);
      expect(await getCodigos(ruta, nuevo)).toEqual([200, 200, 200]);
      await share(url, { publico: false });
      expect(await getCodigos(ruta, nuevo)).toEqual([404, 404, 404]);
    }
    expect(await getCodigos('reportes', 'x'.repeat(43))).toEqual([404, 404, 404]);
  });

  it('apagado (LOTES_PUBLICOS=no), o con un lote sin publicar, no ofrece el detalle', async () => {
    const { evento } = await createEventoPublicado('apagado');
    const token = await shareEvento(evento);
    const url = `/publico/reportes/${token}`;
    const sinDetalle = await pedir(`${url}/verificacion`, { en: apagado });
    expect(sinDetalle.json()).toMatchObject({ detalle: null, conEvidencia: false });
    // HU-M518 §3: la página dice si se puede hacer la revisión completa, también en el panel.
    const hasDetalle = async (ruta: string, opciones = {}) =>
      (await pedir(ruta, opciones)).json<Reporte>().stellar.detallePublicado;
    const panel = `/eventos/${evento.eventoId}/reporte`;
    expect(await hasDetalle(url)).toBe(true);
    expect(await hasDetalle(url, { en: apagado })).toBe(false);
    expect(await hasDetalle(panel, { quien: dueno })).toBe(true);
    expect((await pedir(`${url}/lotes/1`, { en: apagado })).statusCode).toBe(404);
    expect((await pedir(`${url}/evidencia`, { en: apagado })).statusCode).toBe(404);

    await base.sistema.db
      .update(lotes)
      .set({ archivoRuta: null, archivoSha256: null })
      .where(and(eq(lotes.eventoId, evento.eventoId), eq(lotes.numero, 2)));
    expect((await pedir(`${url}/verificacion`)).json()).toMatchObject({ detalle: null });
    expect(await hasDetalle(url)).toBe(false);
    // Una ruta que sale de la carpeta pública no se lee, aunque esté en la base.
    await base.sistema.db
      .update(lotes)
      .set({ archivoRuta: 'publicos/../../secreto.json', archivoSha256: '2'.repeat(64) })
      .where(and(eq(lotes.eventoId, evento.eventoId), eq(lotes.numero, 2)));
    expect((await pedir(`${url}/lotes/2`)).statusCode).toBe(404);
  });

  it('las reglas que cambiaron con el evento en curso no se exigen a quien participó antes', async () => {
    const { evento } = await createEventoPublicado('reglas');
    const { eventoId, organizacionId } = evento;
    const [reto] = await base.sistema.db
      .select()
      .from(retos)
      .where(and(eq(retos.eventoId, eventoId), eq(retos.nombre, 'Reto Alfa')));
    const fila = {
      organizacionId,
      eventoId,
      actorTipo: 'usuario',
      actorId: dueno.usuarioId,
      actorNombre: 'Dueña',
    };
    await base.sistema.db.insert(bitacora).values([
      {
        ...fila,
        id: uuidv7(),
        accion: 'reto.update',
        objetoTipo: 'reto',
        objetoId: reto?.id ?? '',
        antes: { vecesPorPersona: 3 },
        despues: { vecesPorPersona: 1 },
      },
      {
        ...fila,
        id: uuidv7(),
        accion: 'puerta.config.update',
        objetoTipo: 'evento',
        objetoId: eventoId,
        antes: { retosRequierenCheckIn: false },
        despues: { retosRequierenCheckIn: true },
      },
    ]);
    const token = await shareEvento(evento);
    const manifiesto = (
      await pedir(`/publico/reportes/${token}/verificacion`)
    ).json<ManifiestoVerificacion>();
    expect(manifiesto.requiereCheckIn).toBeNull();
    expect(manifiesto.retos.find((r) => r.nombre === 'Reto Alfa')?.vecesPorPersona).toBe(3);
  });

  /** Como el trabajador al cerrar: la ficha y los reportes sellados (T-M416 y T-M417). */
  async function seal({ eventoId, organizacionId }: EventoDePrueba) {
    const { db } = base.sistema;
    const hojas = await listHojasFicha(db, eventoId);
    const raizFicha = await buildRaizFicha(hojas);
    await db.insert(fichasRetos).values({
      id: uuidv7(),
      organizacionId,
      eventoId,
      version: 1,
      raiz: Buffer.from(raizFicha, 'hex'),
      hojas,
      selladaAt: new Date(),
    });
    const { raiz, reportes } = await buildReportesSellados(db, eventoId, new Date());
    await db.insert(reportesSellados).values(
      reportes.map((r) => ({
        ...r,
        id: uuidv7(),
        organizacionId,
        eventoId,
        raiz: Buffer.from(raiz, 'hex'),
      })),
    );
    return { raiz, raizFicha };
  }

  it('con el reporte sellado, cada enlace entrega solo lo suyo, y se comprueba con la raíz', async () => {
    const { evento, alfa } = await createEventoPublicado('sellado');
    const { raiz, raizFicha } = await seal(evento);
    const casos = [
      [`reportes/${await shareEvento(evento)}`, 'evento'],
      [
        `reportes-sponsor/${await share(`/eventos/${evento.eventoId}/reporte/sponsors/${alfa}`)}`,
        'sponsor',
      ],
    ] as const;
    for (const [camino, de] of casos) {
      const respuesta = await pedir(`/publico/${camino}/verificacion`);
      const { ficha, sellado } = respuesta.json<ManifiestoVerificacion>();
      expect(ficha?.retos.length).toBeGreaterThan(0);
      for (const { hoja, prueba } of ficha?.retos ?? []) {
        expect(await verifyHojaFicha(hoja, prueba, raizFicha)).toBe(true);
      }
      if (!sellado) throw new Error('Falta el reporte sellado');
      expect(await verifyReporteSellado(sellado, raiz)).toBe(true);
      const datos = await pedir(`/publico/${camino}/sellado`);
      expect(datos.json()).toEqual(sellado.datos);
      // Ningún id interno (el de la dirección del evento de prueba no lo es), y en el de un sponsor nada de los otros.
      for (const { body } of [respuesta, datos]) {
        expect(body.replace(/evento-[0-9a-f-]{36}/g, '')).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-/);
        if (de === 'sponsor') expect(body).not.toMatch(/Beta/);
      }
      expect((await pedir(`/publico/${camino}/sellado`, { en: apagado })).statusCode).toBe(404);
      expect(
        (await pedir(`/publico/${camino}/verificacion`, { en: apagado })).json(),
      ).toMatchObject({ ficha: null, sellado: null });
    }
    const url = `/eventos/${evento.eventoId}/reporte`;
    for (const camino of ['', `/sponsors/${alfa}`]) {
      expect((await pedir(`${url}${camino}/sellado`, { quien: dueno })).statusCode).toBe(200);
      expect((await pedir(`${url}${camino}/sellado`)).statusCode).toBe(401);
    }
  });

  it('un evento piloto no trae ficha ni reporte sellado', async () => {
    const { evento } = await createEventoPublicado('piloto');
    const token = await shareEvento(evento);
    const respuesta = await pedir(`/publico/reportes/${token}/verificacion`);
    expect(respuesta.json()).toMatchObject({ ficha: null, sellado: null });
    expect((await pedir(`/publico/reportes/${token}/sellado`)).statusCode).toBe(404);
  });

  it('en el panel, las mismas rutas con sesión', async () => {
    const { evento, alfa } = await createEventoPublicado('panel');
    const url = `/eventos/${evento.eventoId}/reporte`;
    for (const camino of ['', `/sponsors/${alfa}`]) {
      const manifiesto = await pedir(`${url}${camino}/verificacion`, { quien: dueno });
      expect(manifiesto.json()).toMatchObject({ lotes: 2, detalle: 'completo' });
      const lote = await pedir(`${url}${camino}/lotes/1`, { quien: dueno });
      expect(lote.json()).toEqual({ lote: 1, de: 'panel' });
      const evidencia = await pedir(`${url}${camino}/evidencia`, { quien: dueno });
      expect(evidencia.json()).toEqual({ de: 'panel' });
      expect((await pedir(`${url}${camino}/lotes/1`)).statusCode).toBe(401);
    }
  });
});
