import { and, eq } from 'drizzle-orm';
import {
  asistentes,
  bitacora,
  eventos,
  intentosCuestionario,
  movimientos,
  outbox,
  respuestasCuestionario,
  retoPreguntas,
  retos,
  saldos,
  usuarios,
  withOrganizacion,
} from '@pasitos/db';
import { startBaseDePrueba, type BaseDePrueba } from '@pasitos/db/pruebas';
import { closeEvento, LibroService, RutasService } from '@pasitos/libro';
import {
  createAsistentes,
  createOrganizacionYEvento,
  createReto,
  createRuta,
} from '@pasitos/libro/pruebas';
import { uuidv7 } from 'uuidv7';
import { BorrarRespuestasService } from '../privacidad/borrar-respuestas.service';
import { CuposEncuestaService } from './cupos-encuesta.service';

/** HU-M409: los cupos que se suman a una encuesta agotada. Requiere Docker. */
describe('cupos de una encuesta', () => {
  let base: BaseDePrueba;
  const libro = new LibroService();

  beforeAll(async () => {
    base = await startBaseDePrueba();
  }, 180_000);
  afterAll(async () => {
    await base?.stop();
  });

  /** Una encuesta con un solo cupo, que usó la primera persona. Las demás esperan, en orden. */
  async function preparar(personas = 4) {
    const { organizacionId, eventoId } = await createOrganizacionYEvento(base.sistema.db);
    const gente = await createAsistentes(base.app.db, organizacionId, eventoId, personas);
    const { id: retoId } = await createReto(base.app.db, organizacionId, eventoId, {
      topeTotal: 1,
    });
    const preguntaId = uuidv7();
    await base.sistema.db
      .update(retos)
      .set({ tipo: 'cuestionario', varianteCuestionario: 'encuesta' })
      .where(eq(retos.id, retoId));
    await base.sistema.db.insert(retoPreguntas).values({
      id: preguntaId,
      organizacionId,
      retoId,
      orden: 0,
      texto: '¿Qué mejorarías?',
      tipo: 'texto_corto',
    });
    const enTx = <T>(f: Parameters<typeof withOrganizacion<T>>[2]) =>
      withOrganizacion(base.app.db, organizacionId, f);
    const cumplir = (asistenteId: string, id = retoId) =>
      enTx((tx) =>
        libro.addMovimiento(tx, {
          eventoId,
          asistenteId,
          tipo: 'reto',
          origen: 'asistente',
          retoId: id,
        }),
      );
    await cumplir(gente[0] ?? '');
    const enviadoAt = (i: number) => new Date(Date.now() - 60_000 + i * 1_000);
    for (const [i, asistenteId] of gente.slice(1).entries()) {
      const intentoId = uuidv7();
      await base.sistema.db.insert(intentosCuestionario).values({
        id: intentoId,
        organizacionId,
        eventoId,
        retoId,
        asistenteId,
        intento: 1,
        estado: 'enviado',
        iniciadoAt: enviadoAt(i),
        enviadoAt: enviadoAt(i),
        aprobado: true,
        esperaCupo: true,
      });
      await base.sistema.db.insert(respuestasCuestionario).values({
        id: uuidv7(),
        organizacionId,
        intentoId,
        preguntaId,
        texto: `Más sillas, dice la persona ${String(i)}`,
      });
    }
    return {
      organizacionId,
      eventoId,
      retoId,
      gente,
      enTx,
      cumplir,
      subirTope: (topeTotal: number) =>
        base.sistema.db.update(retos).set({ topeTotal }).where(eq(retos.id, retoId)),
      recibieron: async () =>
        (
          await base.sistema.db
            .select({ id: movimientos.asistenteId })
            .from(movimientos)
            .where(and(eq(movimientos.retoId, retoId), eq(movimientos.tipo, 'reto')))
            .orderBy(movimientos.id)
        ).map((m) => m.id),
      esperan: () =>
        base.sistema.db.$count(
          intentosCuestionario,
          and(eq(intentosCuestionario.retoId, retoId), eq(intentosCuestionario.esperaCupo, true)),
        ),
    };
  }
  const repartir = () => new CuposEncuestaService(base.sistema.db).processPendientes();

  it('sin cupos nuevos no da nada; al subir el tope van por orden de respuesta, una sola vez', async () => {
    const p = await preparar();
    const [ana, beto, caro, dani] = p.gente;
    expect(await repartir()).toEqual({ dadas: 0 });
    await p.subirTope(3);
    expect(await repartir()).toEqual({ dadas: 2 });
    expect(await repartir()).toEqual({ dadas: 0 });
    expect(await p.recibieron()).toEqual([ana, beto, caro]);
    expect(await p.recibieron()).not.toContain(dani);
    expect(await p.esperan()).toBe(1);
    const avisos = await base.sistema.db
      .select({ payload: outbox.payload })
      .from(outbox)
      .where(and(eq(outbox.eventoId, p.eventoId), eq(outbox.tipo, 'encuesta.cupo')));
    expect(avisos.map((a) => a.payload)).toMatchObject([
      { asistenteId: beto, puntos: 20 },
      { asistenteId: caro, puntos: 20 },
    ]);
  });

  it('dos vueltas a la vez no los dan dos veces', async () => {
    const p = await preparar();
    await p.subirTope(3);
    await Promise.all([repartir(), repartir()]);
    expect(await p.recibieron()).toHaveLength(3);
  });

  it('no pasa el tope que conoce Stellar', async () => {
    const p = await preparar();
    await base.sistema.db
      .update(eventos)
      .set({ contratoId: 'C'.repeat(56) })
      .where(eq(eventos.id, p.eventoId));
    await base.sistema.db
      .update(retos)
      .set({ topeTotal: 4, topeEnStellar: 1 })
      .where(eq(retos.id, p.retoId));
    expect(await repartir()).toEqual({ dadas: 0 });
    await base.sistema.db.update(retos).set({ topeEnStellar: 4 }).where(eq(retos.id, p.retoId));
    expect(await repartir()).toEqual({ dadas: 3 });
  });

  it('se saltea a la persona sacada y a la que ya los recibió a mano', async () => {
    const p = await preparar(5);
    const [ana, beto, caro, , eli] = p.gente;
    const autorId = uuidv7();
    await base.sistema.db
      .insert(usuarios)
      .values({ id: autorId, email: `${autorId}@example.com`, nombre: 'Equipo' });
    await base.sistema.db
      .update(asistentes)
      .set({ sacadoAt: new Date(), sacadoPor: autorId, sacadoMotivo: 'Hizo trampa' })
      .where(eq(asistentes.id, beto ?? ''));
    await p.subirTope(5);
    await p.enTx((tx) =>
      libro.addMovimiento(tx, {
        eventoId: p.eventoId,
        asistenteId: caro ?? '',
        tipo: 'reto',
        origen: 'equipo',
        retoId: p.retoId,
        autorId,
      }),
    );
    expect(await repartir()).toEqual({ dadas: 2 });
    expect((await p.recibieron()).sort()).toEqual([ana, caro, p.gente[3], eli].sort());
    // La sacada sigue en su lugar, por si vuelve.
    expect(await p.esperan()).toBe(1);
  });

  it('al cerrar el evento se entregan antes de vencer los puntos', async () => {
    const p = await preparar();
    await p.subirTope(2);
    await p.enTx((tx) =>
      closeEvento(tx, {
        eventoId: p.eventoId,
        cerradoPor: null,
        origen: 'dueno',
        ahora: new Date(),
      }),
    );
    expect(await p.recibieron()).toEqual(p.gente.slice(0, 2));
    const [saldo] = await base.sistema.db
      .select({ puntos: saldos.puntos })
      .from(saldos)
      .where(eq(saldos.asistenteId, p.gente[1] ?? ''));
    expect(saldo?.puntos).toBe(0);
  });

  it('en una ruta en orden cuenta cuándo respondió, no cuándo llegaron los puntos', async () => {
    const p = await preparar(2);
    const beto = p.gente[1] ?? '';
    const segundo = await createReto(base.app.db, p.organizacionId, p.eventoId);
    const rutaId = await createRuta(
      base.app.db,
      p.organizacionId,
      p.eventoId,
      [p.retoId, segundo.id],
      { enOrden: true },
    );
    const rutas = new RutasService();
    // Respondió y espera el cupo: el segundo ya es su turno.
    await p.enTx((tx) =>
      rutas.checkOrden(tx, { eventoId: p.eventoId, asistenteId: beto, retoId: segundo.id }),
    );
    await p.cumplir(beto, segundo.id);
    await p.subirTope(2);
    await repartir();
    const porDar = await base.sistema.db.transaction((tx) =>
      rutas.findPorDar(tx, p.eventoId, new Date()),
    );
    expect(porDar).toMatchObject([{ asistenteId: beto }]);
    expect(JSON.stringify(porDar)).toContain(rutaId);
  });

  describe('borrado a pedido (T-M404)', () => {
    it('sin confirmar no borra; después nada une a la persona con lo que respondió', async () => {
      const p = await preparar(3);
      const [evento] = await base.sistema.db
        .select({ slug: eventos.slug })
        .from(eventos)
        .where(eq(eventos.id, p.eventoId));
      const servicio = new BorrarRespuestasService(base.sistema.db);
      const pedido = { evento: evento?.slug ?? '', codigo: 'a-0002' };
      const leer = () =>
        base.sistema.db
          .select({ intento: intentosCuestionario, respuesta: respuestasCuestionario })
          .from(intentosCuestionario)
          .leftJoin(
            respuestasCuestionario,
            eq(respuestasCuestionario.intentoId, intentosCuestionario.id),
          )
          .where(eq(intentosCuestionario.retoId, p.retoId));
      expect(await servicio.run({ ...pedido, confirmar: false })).toMatchObject({
        respuestas: 1,
        borrado: false,
      });
      expect(await leer()).toHaveLength(2);
      const puntos = await p.recibieron();
      expect(await servicio.run({ ...pedido, confirmar: true })).toMatchObject({ borrado: true });

      const filas = await leer();
      const suya = filas.find((f) => f.intento.asistenteId === p.gente[1]);
      expect(suya?.respuesta).toBeNull();
      expect(suya?.intento.borradoAt).not.toBeNull();
      const copia = filas.find((f) => f.intento.asistenteId === null);
      expect(copia?.respuesta).toMatchObject({ texto: '' });
      // Un id v7 lleva la hora: la copia no puede tener uno.
      expect(copia?.intento.id[14]).toBe('4');
      expect(copia?.respuesta?.id[14]).toBe('4');
      // El total de respuestas no cambia, ni los puntos; sigue esperando su cupo.
      expect(filas.filter((f) => f.respuesta !== null)).toHaveLength(2);
      expect(await p.recibieron()).toEqual(puntos);
      expect(await p.esperan()).toBe(2);
      expect(JSON.stringify(await leer())).not.toContain('dice la persona 0');
      const [fila] = await base.sistema.db
        .select()
        .from(bitacora)
        .where(
          and(
            eq(bitacora.eventoId, p.eventoId),
            eq(bitacora.accion, 'cuestionario.borrar_respuestas'),
          ),
        );
      expect(JSON.stringify(fila)).not.toContain('sillas');
      expect(await servicio.run({ ...pedido, confirmar: true })).toMatchObject({ borrado: false });
    });
  });
});
