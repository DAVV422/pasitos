import { and, eq, inArray, isNull } from 'drizzle-orm';
import {
  asistentes,
  movimientos,
  outbox,
  retos,
  rutaRetos,
  saldos,
  usuarios,
  withOrganizacion,
} from '@pasitos/db';
import { startBaseDePrueba, type BaseDePrueba } from '@pasitos/db/pruebas';
import {
  AVISOS_RUTA,
  closeEvento,
  LibroService,
  notifyRutaCambiada,
  RutasService,
} from '@pasitos/libro';
import {
  createAsistentes,
  createOrganizacionYEvento,
  createReto,
  createRuta,
} from '@pasitos/libro/pruebas';
import { uuidv7 } from 'uuidv7';
import { RELOJ_SISTEMA } from '../comun/reloj';
import { OutboxService } from './outbox.service';
import { EvaluarRutasService } from './rutas.service';

/** T-M403: el trabajador acredita las rutas. Requiere Docker. */
describe('evaluar-rutas', () => {
  let base: BaseDePrueba;
  const libro = new LibroService();
  const rutas = new RutasService();

  beforeAll(async () => {
    base = await startBaseDePrueba();
  }, 180_000);
  afterAll(async () => {
    await base?.stop();
  });

  async function preparar(cantidadRetos = 2, personas = 1) {
    const { organizacionId, eventoId } = await createOrganizacionYEvento(base.sistema.db);
    const gente = await createAsistentes(base.app.db, organizacionId, eventoId, personas);
    const ids: string[] = [];
    for (let i = 0; i < cantidadRetos; i++) {
      ids.push((await createReto(base.app.db, organizacionId, eventoId)).id);
    }
    const enTx = <T>(f: Parameters<typeof withOrganizacion<T>>[2]) =>
      withOrganizacion(base.app.db, organizacionId, f);
    return {
      organizacionId,
      eventoId,
      gente,
      retoIds: ids,
      enTx,
      cumplir: (asistenteId: string, retoId: string) =>
        enTx((tx) =>
          libro.addMovimiento(tx, {
            eventoId,
            asistenteId,
            tipo: 'reto',
            origen: 'asistente',
            retoId,
          }),
        ),
      ruta: (datos: Parameters<typeof createRuta>[4] = {}, de: readonly string[] = ids) =>
        createRuta(base.app.db, organizacionId, eventoId, de, datos),
      cambiada: () => enTx((tx) => notifyRutaCambiada(tx, eventoId)),
      ganaron: async (rutaId: string) =>
        (
          await base.sistema.db
            .select({ asistenteId: movimientos.asistenteId })
            .from(movimientos)
            .where(eq(movimientos.retoId, rutaId))
        ).map((m) => m.asistenteId),
      saldo: async (asistenteId: string) =>
        (
          await base.sistema.db
            .select({ puntos: saldos.puntos })
            .from(saldos)
            .where(eq(saldos.asistenteId, asistenteId))
        )[0]?.puntos,
      pendientes: async () =>
        (
          await base.sistema.db
            .select({ id: outbox.id })
            .from(outbox)
            .where(
              and(
                eq(outbox.eventoId, eventoId),
                inArray(outbox.tipo, [...AVISOS_RUTA]),
                isNull(outbox.procesadoAt),
              ),
            )
        ).length,
    };
  }
  const evaluar = () => new EvaluarRutasService(base.sistema.db, RELOJ_SISTEMA).processPendientes();

  it('la acredita una sola vez al completar el último reto, y avisa', async () => {
    const p = await preparar();
    const [ana = ''] = p.gente;
    const [a = '', b = ''] = p.retoIds;
    const rutaId = await p.ruta();
    await p.cumplir(ana, a);
    await evaluar();
    expect(await p.ganaron(rutaId)).toEqual([]);
    await p.cumplir(ana, b);
    expect(await evaluar()).toEqual({ dadas: 1, fallidas: 0 });
    await p.cambiada();
    await evaluar();
    expect(await p.ganaron(rutaId)).toEqual([ana]);
    expect(await p.saldo(ana)).toBe(90);
    expect(await p.pendientes()).toBe(0);
    const [aviso] = await base.sistema.db
      .select({ payload: outbox.payload })
      .from(outbox)
      .where(and(eq(outbox.eventoId, p.eventoId), eq(outbox.tipo, 'ruta.completada')));
    expect(aviso?.payload).toMatchObject({ asistenteId: ana, rutaId, puntos: 50, saldo: 90 });
  });

  it('sin rutas activas no escribe avisos', async () => {
    const p = await preparar();
    await p.ruta({ estado: 'desactivado' });
    await p.cumplir(p.gente[0] ?? '', p.retoIds[0] ?? '');
    expect(await p.pendientes()).toBe(0);
  });

  it('un reto que completa dos rutas da las dos, y una ruta no dispara otra', async () => {
    const p = await preparar();
    const [ana = ''] = p.gente;
    const una = await p.ruta();
    const otra = await p.ruta({ reglaRuta: 'todos' }, []);
    for (const id of p.retoIds) await p.cumplir(ana, id);
    expect((await evaluar()).dadas).toBe(2);
    expect(await p.ganaron(una)).toEqual([ana]);
    expect(await p.ganaron(otra)).toEqual([ana]);
    expect(await p.pendientes()).toBe(0);
  });

  it('dos evaluaciones a la vez no la dan dos veces', async () => {
    const p = await preparar(2, 10);
    const rutaId = await p.ruta();
    for (const persona of p.gente) for (const id of p.retoIds) await p.cumplir(persona, id);
    await Promise.all([evaluar(), evaluar(), evaluar()]);
    expect((await p.ganaron(rutaId)).sort()).toEqual([...p.gente].sort());
  });

  it('activarla tarde la da a quien ya cumplía, y quien se agotó entra al subir el tope', async () => {
    const p = await preparar(2, 3);
    const [a = '', b = ''] = p.retoIds;
    const [uno = '', dos = '', tres = ''] = p.gente;
    // El orden en que la completan: tres, uno, dos.
    for (const persona of p.gente) await p.cumplir(persona, a);
    for (const persona of [tres, uno, dos]) await p.cumplir(persona, b);
    const rutaId = await p.ruta({ topeTotal: 1 });
    await p.cambiada();
    await evaluar();
    expect(await p.ganaron(rutaId)).toEqual([tres]);
    expect(await p.pendientes()).toBe(0);
    await base.sistema.db.update(retos).set({ topeTotal: 2 }).where(eq(retos.id, rutaId));
    await p.cambiada();
    await evaluar();
    expect(await p.ganaron(rutaId)).toEqual([tres, uno]);
  });

  it('agotada: no la da y no afecta al reto que la completó', async () => {
    const p = await preparar(1, 2);
    const rutaId = await p.ruta({ topeTotal: 1 });
    for (const persona of p.gente) await p.cumplir(persona, p.retoIds[0] ?? '');
    expect(await evaluar()).toEqual({ dadas: 1, fallidas: 0 });
    expect(await p.ganaron(rutaId)).toHaveLength(1);
    expect(await p.saldo(p.gente[1] ?? '')).toBe(20);
  });

  it('a una persona sacada o quitada de la lista no se le da', async () => {
    const p = await preparar(1, 2);
    const rutaId = await p.ruta();
    for (const persona of p.gente) await p.cumplir(persona, p.retoIds[0] ?? '');
    const usuarioId = uuidv7();
    await base.sistema.db
      .insert(usuarios)
      .values({ id: usuarioId, email: 'organizador@example.com', nombre: 'Organizador' });
    await base.sistema.db
      .update(asistentes)
      .set({ sacadoAt: new Date(), sacadoPor: usuarioId, sacadoMotivo: 'Prueba de sacar' })
      .where(eq(asistentes.id, p.gente[0] ?? ''));
    await base.sistema.db
      .update(asistentes)
      .set({ estado: 'cancelado' })
      .where(eq(asistentes.id, p.gente[1] ?? ''));
    await evaluar();
    expect(await p.ganaron(rutaId)).toEqual([]);
  });

  it('un reto anulado deja de contar', async () => {
    const p = await preparar();
    const [ana = ''] = p.gente;
    const rutaId = await p.ruta();
    const { movimiento } = await p.cumplir(ana, p.retoIds[0] ?? '');
    const autorId = uuidv7();
    await base.sistema.db
      .insert(usuarios)
      .values({ id: autorId, email: 'autor@example.com', nombre: 'Autor' });
    await p.enTx((tx) =>
      libro.addMovimiento(tx, {
        eventoId: p.eventoId,
        asistenteId: ana,
        tipo: 'anulacion',
        puntos: -20,
        anulaMovimientoId: movimiento.id,
        origen: 'equipo',
        autorId,
        motivo: 'Prueba de anulación',
      }),
    );
    await p.cumplir(ana, p.retoIds[1] ?? '');
    await evaluar();
    expect(await p.ganaron(rutaId)).toEqual([]);
  });

  it('espera a que se abra su horario', async () => {
    const p = await preparar(1);
    const rutaId = await p.ruta({ disponibleDesde: new Date(Date.now() + 60_000) });
    await p.cumplir(p.gente[0] ?? '', p.retoIds[0] ?? '');
    let ahora = new Date();
    const servicio = new EvaluarRutasService(base.sistema.db, {
      now: () => ahora,
      sleep: async () => undefined,
    });
    await servicio.processPendientes();
    expect(await p.ganaron(rutaId)).toEqual([]);
    ahora = new Date(Date.now() + 120_000);
    expect((await servicio.processPendientes()).dadas).toBe(1);
    expect((await servicio.processPendientes()).dadas).toBe(0);
    expect(await p.ganaron(rutaId)).toHaveLength(1);
  });

  it('en orden: fuera de orden no se da nunca', async () => {
    const p = await preparar(2, 2);
    const [a = '', b = ''] = p.retoIds;
    const [bien = '', mal = ''] = p.gente;
    const rutaId = await p.ruta({ enOrden: true });
    for (const id of [a, b]) await p.cumplir(bien, id);
    for (const id of [b, a]) await p.cumplir(mal, id);
    await evaluar();
    expect(await p.ganaron(rutaId)).toEqual([bien]);
  });

  it('pregunta antes de perder la ruta, y no pregunta a quien ya la perdió o acepta', async () => {
    const p = await preparar(3, 2);
    const [a = '', b = '', c = ''] = p.retoIds;
    const [ana = '', beto = ''] = p.gente;
    await p.ruta({ enOrden: true });
    const revisar = (asistenteId: string, retoId: string, acepta = false) =>
      p.enTx((tx) => rutas.checkOrden(tx, { eventoId: p.eventoId, asistenteId, retoId, acepta }));
    await expect(revisar(ana, a)).resolves.toBeUndefined();
    await expect(revisar(ana, b)).rejects.toMatchObject({
      code: 'RETO_FUERA_DE_ORDEN',
      meta: { puntos: 20, rutas: [{ nombre: 'Ruta de prueba', puntos: 50 }] },
    });
    await expect(revisar(ana, b, true)).resolves.toBeUndefined();
    await p.cumplir(beto, b);
    await expect(revisar(beto, c)).resolves.toBeUndefined();
  });

  it('al cerrar, primero da las rutas pendientes y después vence los puntos', async () => {
    const p = await preparar();
    const [ana = ''] = p.gente;
    const rutaId = await p.ruta();
    for (const id of p.retoIds) await p.cumplir(ana, id);
    const cierre = await p.enTx((tx) =>
      closeEvento(tx, {
        eventoId: p.eventoId,
        cerradoPor: null,
        origen: 'dueno',
        ahora: new Date(),
      }),
    );
    expect(cierre.puntosVencidos).toBe(90);
    expect(await p.ganaron(rutaId)).toEqual([ana]);
    expect(await p.saldo(ana)).toBe(0);
    // El trabajador llega tarde: descarta los avisos sin dar nada.
    expect(await evaluar()).toEqual({ dadas: 0, fallidas: 0 });
    expect(await p.pendientes()).toBe(0);
  });

  it('dada a mano queda cumplida con 0 puntos', async () => {
    const p = await preparar();
    const [ana = ''] = p.gente;
    const rutaId = await p.ruta();
    const { movimiento } = await p.enTx((tx) =>
      libro.addMovimiento(tx, {
        eventoId: p.eventoId,
        asistenteId: ana,
        tipo: 'reto',
        origen: 'equipo',
        retoId: rutaId,
        motivo: 'Se cayó la red',
      }),
    );
    expect(movimiento.puntos).toBe(0);
    for (const id of p.retoIds) await p.cumplir(ana, id);
    await evaluar();
    expect(await p.ganaron(rutaId)).toHaveLength(1);
  });

  it('dice qué rutas dependían de un reto y arma el embudo', async () => {
    const p = await preparar(2, 2);
    const [a = '', b = ''] = p.retoIds;
    const [ana = '', beto = ''] = p.gente;
    const rutaId = await p.ruta();
    const { movimiento } = await p.cumplir(ana, a);
    await p.cumplir(ana, b);
    await p.cumplir(beto, a);
    await evaluar();
    expect(await p.enTx((tx) => rutas.listDependientes(tx, movimiento.id))).toMatchObject([
      { nombre: 'Ruta de prueba' },
    ]);
    expect(await p.enTx((tx) => rutas.getProgreso(tx, p.eventoId, rutaId))).toMatchObject({
      completaron: 1,
      embudo: [
        { sellos: 1, personas: 1 },
        { sellos: 2, personas: 1 },
      ],
      retos: [
        { id: a, personas: 2 },
        { id: b, personas: 1 },
      ],
    });
  });

  it('la purga borra los avisos de rutas procesados de más de 24 h y deja los pendientes', async () => {
    const p = await preparar();
    await p.cambiada();
    await p.cambiada();
    const filas = await base.sistema.db
      .select({ id: outbox.id })
      .from(outbox)
      .where(and(eq(outbox.eventoId, p.eventoId), eq(outbox.tipo, 'ruta.cambiada')));
    const viejo = new Date(Date.now() - 25 * 3_600_000);
    await base.sistema.db
      .update(outbox)
      .set({ createdAt: viejo })
      .where(eq(outbox.eventoId, p.eventoId));
    await base.sistema.db
      .update(outbox)
      .set({ procesadoAt: viejo })
      .where(eq(outbox.id, filas[0]?.id ?? ''));
    await new OutboxService(base.sistema.db, async () => undefined).purgeAvisos();
    expect(await p.pendientes()).toBe(1);
  });

  it('otra organización no ve los retos de la ruta', async () => {
    const p = await preparar();
    await p.ruta();
    const ajena = await preparar();
    expect(await ajena.enTx((tx) => tx.select().from(rutaRetos))).toEqual([]);
    expect(await p.enTx((tx) => tx.select().from(rutaRetos))).toHaveLength(2);
  });
});
