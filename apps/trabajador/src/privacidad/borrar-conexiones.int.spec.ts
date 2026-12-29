import { and, eq } from 'drizzle-orm';
import {
  alertas,
  asistentes,
  conexiones,
  eventos,
  idempotencia,
  movimientos,
  personasEvento,
  retoPersonaEscaneos,
  retos,
  solicitudesConexion,
  usuarios,
  withOrganizacion,
} from '@pasitos/db';
import { startBaseDePrueba, type BaseDePrueba } from '@pasitos/db/pruebas';
import { getParConexion } from '@pasitos/dominio';
import { LibroService } from '@pasitos/libro';
import { createAsistentes, createOrganizacionYEvento, createReto } from '@pasitos/libro/pruebas';
import { uuidv7 } from 'uuidv7';
import { VencerConexionesService } from '../eventos/vencer-conexiones.service';
import { buildContenidoLote, sortParaLote } from '../sellador/contenido-lote';
import { SelladorRepository } from '../sellador/sellador.repository';
import { BorrarRespuestasService } from './borrar-respuestas.service';

/** HU-M418 §6 y §7: vencer, borrar a pedido y lo que se publica. Requiere Docker. */
describe('conexiones en el trabajador', () => {
  let base: BaseDePrueba;
  const libro = new LibroService();

  beforeAll(async () => {
    base = await startBaseDePrueba();
  }, 180_000);
  afterAll(async () => {
    await base?.stop();
  });

  /** Ana escaneó a Beto y a Caro; las dos aceptaron. Con Dani quedó pendiente. */
  async function preparar() {
    const { db } = base.sistema;
    const { organizacionId, eventoId } = await createOrganizacionYEvento(db);
    const [ana = '', beto = '', caro = '', dani = ''] = await createAsistentes(
      base.app.db,
      organizacionId,
      eventoId,
      4,
    );
    const { id: retoId } = await createReto(base.app.db, organizacionId, eventoId, {});
    await db
      .update(retos)
      .set({
        tipo: 'conexion',
        formaPuntos: 'por_conexion',
        metaConexiones: 5,
        conQuien: 'cualquiera',
        vecesPorPersona: 5,
      })
      .where(eq(retos.id, retoId));
    const ganar = (asistenteId: string) =>
      withOrganizacion(base.app.db, organizacionId, async (tx) => {
        const { movimiento } = await libro.addMovimiento(tx, {
          eventoId,
          asistenteId,
          tipo: 'reto',
          origen: 'asistente',
          retoId,
        });
        return movimiento.id;
      });
    const pedir = async (otra: string, estado: 'aceptada' | 'pendiente', venceAt: Date) => {
      const id = uuidv7();
      await db.insert(solicitudesConexion).values({
        id,
        organizacionId,
        eventoId,
        solicitanteId: ana,
        solicitadoId: otra,
        retoIds: [retoId],
        estado,
        venceAt,
      });
      return id;
    };
    for (const otra of [beto, caro]) {
      const solicitudId = await pedir(otra, 'aceptada', new Date());
      const [a, b] = getParConexion(ana, otra);
      await db.insert(conexiones).values({
        id: uuidv7(),
        organizacionId,
        eventoId,
        retoId,
        solicitudId,
        asistenteAId: a,
        asistenteBId: b,
        escaneoDeId: ana,
        movimientoAId: await ganar(a),
        movimientoBId: await ganar(b),
      });
    }
    const pendienteId = await pedir(dani, 'pendiente', new Date(Date.now() - 1_000));
    return { organizacionId, eventoId, ana, beto, caro, dani, retoId, pendienteId };
  }

  it('las que nadie contestó quedan vencidas', async () => {
    const { pendienteId } = await preparar();
    const servicio = new VencerConexionesService(base.sistema.db, { now: () => new Date() });
    expect(await servicio.expire()).toBeGreaterThanOrEqual(1);
    const [fila] = await base.sistema.db
      .select({ estado: solicitudesConexion.estado })
      .from(solicitudesConexion)
      .where(eq(solicitudesConexion.id, pendienteId));
    expect(fila?.estado).toBe('vencida');
    expect(await servicio.expire()).toBe(0);
  });

  it('borrar a pedido: nada dice con quién fue y nadie pierde su avance', async () => {
    const { organizacionId, eventoId, ana, beto, caro, retoId } = await preparar();
    const { db } = base.sistema;
    await db.insert(alertas).values({
      id: uuidv7(),
      organizacionId,
      eventoId,
      tipo: 'A17',
      asistenteId: ana,
      datos: { motivo: 'huella', otroAsistenteId: beto },
      clave: `A17:huella:${ana}:${beto}`,
    });
    await db.insert(idempotencia).values({
      actor: `asistente:${beto}`,
      clave: uuidv7(),
      ruta: '/api/v1/app/conexiones/solicitudes/x/aceptar',
      hashCuerpo: Buffer.alloc(32),
      respuesta: { con: 'Ana P.' },
    });
    const [persona] = await db
      .select({ codigo: asistentes.codigoAsistente, slug: eventos.slug })
      .from(asistentes)
      .innerJoin(eventos, eq(eventos.id, asistentes.eventoId))
      .where(eq(asistentes.id, ana));
    const datos = { evento: persona?.slug ?? '', codigo: persona?.codigo ?? '' };
    const servicio = new BorrarRespuestasService(db);
    const delReto = () => db.select().from(conexiones).where(eq(conexiones.retoId, retoId));

    expect(await servicio.run({ ...datos, confirmar: false })).toMatchObject({
      conexiones: 2,
      solicitudes: 3,
      borrado: false,
    });
    expect(await delReto()).toHaveLength(2);

    expect(await servicio.run({ ...datos, confirmar: true })).toMatchObject({ borrado: true });
    const mitades = await delReto();
    expect(mitades).toHaveLength(4);
    expect(mitades.every((m) => m.asistenteBId === null && m.solicitudId === null)).toBe(true);
    const de = (id: string) => mitades.filter((m) => m.asistenteAId === id).length;
    expect([de(ana), de(beto), de(caro)]).toEqual([2, 1, 1]);
    // La mitad de Beto no nombra a Ana.
    expect(JSON.stringify(mitades.filter((m) => m.asistenteAId === beto))).not.toContain(ana);
    expect(await db.$count(solicitudesConexion, eq(solicitudesConexion.eventoId, eventoId))).toBe(
      0,
    );
    const [alerta] = await db.select().from(alertas).where(eq(alertas.eventoId, eventoId));
    expect(alerta?.datos).toEqual({ motivo: 'huella' });
    expect(alerta?.clave).not.toContain(beto);
    expect(await db.$count(idempotencia, eq(idempotencia.actor, `asistente:${beto}`))).toBe(0);
    // Los puntos no cambian.
    expect(
      await db.$count(movimientos, and(eq(movimientos.retoId, retoId), eq(movimientos.puntos, 20))),
    ).toBe(4);
    expect(await servicio.run({ ...datos, confirmar: true })).toMatchObject({ borrado: false });
  });

  it('borrar a pedido a quién escaneó (HU-M420): sigue el total, sin la persona ni la hora', async () => {
    const { organizacionId, eventoId, ana, retoId } = await preparar();
    const { db } = base.sistema;
    const personaId = uuidv7();
    await db.insert(personasEvento).values({
      id: personaId,
      organizacionId,
      eventoId,
      nombre: 'Mentora Prueba',
      aceptaAt: new Date(),
    });
    await db.insert(retoPersonaEscaneos).values({
      id: uuidv7(),
      organizacionId,
      eventoId,
      retoId,
      personaId,
      asistenteId: ana,
    });
    await db.insert(idempotencia).values({
      actor: `asistente:${ana}`,
      clave: uuidv7(),
      ruta: '/api/v1/app/retos/persona',
      hashCuerpo: Buffer.alloc(32),
      respuesta: { persona: { nombre: 'Mentora Prueba' } },
    });
    const [persona] = await db
      .select({ codigo: asistentes.codigoAsistente, slug: eventos.slug })
      .from(asistentes)
      .innerJoin(eventos, eq(eventos.id, asistentes.eventoId))
      .where(eq(asistentes.id, ana));
    const datos = { evento: persona?.slug ?? '', codigo: persona?.codigo ?? '' };
    const servicio = new BorrarRespuestasService(db);
    expect(await servicio.run({ ...datos, confirmar: false })).toMatchObject({
      escaneos: 1,
      borrado: false,
    });
    expect(await servicio.run({ ...datos, confirmar: true })).toMatchObject({ borrado: true });
    const filas = await db
      .select()
      .from(retoPersonaEscaneos)
      .where(eq(retoPersonaEscaneos.personaId, personaId));
    expect(filas).toMatchObject([{ asistenteId: null, movimientoId: null, createdAt: null }]);
    expect(await db.$count(idempotencia, eq(idempotencia.actor, `asistente:${ana}`))).toBe(0);
  });

  it('en el lote, los identificadores de una conexión no se repiten ni coinciden con otros', async () => {
    const { organizacionId, eventoId, ana, retoId } = await preparar();
    // Ana además hace otro reto: con ese sí se publica su identificador de siempre.
    const { id: otroReto } = await createReto(base.app.db, organizacionId, eventoId, {});
    await withOrganizacion(base.app.db, organizacionId, (tx) =>
      libro.addMovimiento(tx, {
        eventoId,
        asistenteId: ana,
        tipo: 'reto',
        origen: 'asistente',
        retoId: otroReto,
      }),
    );
    // Y se anula una de sus conexiones.
    const [suyo] = await base.sistema.db
      .select({ id: movimientos.id })
      .from(movimientos)
      .where(and(eq(movimientos.retoId, retoId), eq(movimientos.asistenteId, ana)));
    const autorId = uuidv7();
    await base.sistema.db
      .insert(usuarios)
      .values({ id: autorId, nombre: 'Equipo', email: `${autorId}@example.com` });
    await withOrganizacion(base.app.db, organizacionId, (tx) =>
      libro.addMovimiento(tx, {
        eventoId,
        asistenteId: ana,
        tipo: 'anulacion',
        origen: 'equipo',
        autorId,
        motivo: 'Prueba',
        puntos: -20,
        anulaMovimientoId: suyo?.id ?? '',
      }),
    );
    const repositorio = new SelladorRepository(base.sistema.db);
    const armar = (version: number) =>
      repositorio.transaction(async (tx) => {
        const lista = await repositorio.listMovimientosSinLote(
          tx,
          eventoId,
          new Date(Date.now() + 60_000),
          100,
        );
        return buildContenidoLote({
          eventoIdHash: new Uint8Array(32),
          numero: 1,
          huellaAnterior: new Uint8Array(32),
          movimientos: sortParaLote(lista).map((m, i) => ({ ...m, n: i + 1 })),
          autores: new Map(),
          version,
        });
      });
    const { publicos } = await armar(3);
    const [primero, ...resto] = publicos;
    expect(publicos).toHaveLength(6);
    // El de siempre va primero; los de conexiones, al final.
    const ids = resto.map((p) => p.asistente);
    expect(new Set([...ids, primero?.asistente]).size).toBe(6);
    expect(
      resto.every((p) => p.hora.endsWith(':00Z') && Number(p.hora.slice(14, 16)) % 5 === 0),
    ).toBe(true);
    const anulacion = publicos.find((p) => p.tipo === 'anulacion');
    expect(publicos.find((p) => p.n === anulacion?.anula)?.tipo).toBe('reto');
    // Un lote de la versión 2 sigue armándose como antes.
    const viejo = (await armar(2)).publicos;
    expect(viejo.filter((p) => p.asistente === primero?.asistente)).toHaveLength(4);
  });
});
