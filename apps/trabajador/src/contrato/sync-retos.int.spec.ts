import { and, eq } from 'drizzle-orm';
import { outbox, retos } from '@pasitos/db';
import { startBaseDePrueba, type BaseDePrueba } from '@pasitos/db/pruebas';
import { createEntorno, createEventoConContrato } from '../pruebas/entorno';

/**
 * T-M201: anular un reto sube su tope en la base y lo deja esperando al contrato
 * (`registrado_en_stellar_at` nulo). El trabajador lo sube en la red con `raise_tope` y el tope
 * final: varias anulaciones del mismo reto antes de que corra, una sola llamada. Requiere Docker.
 */
describe('Subir el tope de un reto liberado por una anulación (T-M201)', () => {
  let base: BaseDePrueba;

  beforeAll(async () => {
    base = await startBaseDePrueba();
  }, 180_000);

  afterAll(async () => {
    await base?.stop();
  });

  it('dos anulaciones antes de que corra: un solo raise_tope con el tope final', async () => {
    const entorno = createEntorno(base);
    const { eventoId, contratoId } = await createEventoConContrato(base, entorno.contrato);
    const [reto] = await base.sistema.db
      .select({ id: retos.id, numero: retos.numero, tope: retos.topeTotal })
      .from(retos)
      .where(eq(retos.eventoId, eventoId))
      .limit(1);
    if (!reto) throw new Error('El evento de prueba no tiene retos');
    const antes = (await entorno.stellar.getReto(contratoId, reto.numero))?.tope;
    expect(antes).toBe(reto.tope);

    // Lo que deja AnulacionesService, dos veces.
    await base.sistema.db
      .update(retos)
      .set({ topeTotal: reto.tope + 2, registradoEnStellarAt: null })
      .where(eq(retos.id, reto.id));
    const enviadas = entorno.stellar.enviadas.length;
    await entorno.contrato.syncRetos(eventoId);

    const nuevas = entorno.stellar.enviadas.slice(enviadas);
    expect(nuevas).toEqual([
      expect.objectContaining({ operacion: 'raise_tope', reto: reto.numero, tope: reto.tope + 2 }),
    ]);
    expect((await entorno.stellar.getReto(contratoId, reto.numero))?.tope).toBe(reto.tope + 2);
    const [despues] = await base.sistema.db
      .select({ registrado: retos.registradoEnStellarAt })
      .from(retos)
      .where(eq(retos.id, reto.id));
    expect(despues?.registrado).not.toBeNull();

    // Otra pasada no vuelve a llamar.
    await entorno.contrato.syncRetos(eventoId);
    expect(entorno.stellar.enviadas.slice(enviadas)).toHaveLength(1);
  });

  it('anota el tope que conoce la red y avisa a las pantallas; si se cayó antes de anotarlo, lo recupera (T-M402)', async () => {
    const entorno = createEntorno(base);
    const { eventoId } = await createEventoConContrato(base, entorno.contrato);
    const leer = () =>
      base.sistema.db
        .select({
          id: retos.id,
          tope: retos.topeTotal,
          enRed: retos.topeEnStellar,
          at: retos.registradoEnStellarAt,
        })
        .from(retos)
        .where(eq(retos.eventoId, eventoId));
    const creados = await leer();
    expect(creados.every((r) => r.enRed === r.tope && r.at !== null)).toBe(true);

    // El trabajador se cayó con el reto ya en la red y sin anotarlo.
    const [reto] = creados;
    if (!reto) throw new Error('El evento de prueba no tiene retos');
    await base.sistema.db
      .update(retos)
      .set({ topeEnStellar: null, registradoEnStellarAt: null })
      .where(eq(retos.id, reto.id));
    const enviadas = entorno.stellar.enviadas.length;
    await entorno.contrato.syncRetos(eventoId);
    expect(entorno.stellar.enviadas).toHaveLength(enviadas);
    const despues = (await leer()).find((r) => r.id === reto.id);
    expect(despues?.enRed).toBe(reto.tope);
    expect(despues?.at).not.toBeNull();

    const avisos = await base.sistema.db
      .select({ payload: outbox.payload })
      .from(outbox)
      .where(and(eq(outbox.eventoId, eventoId), eq(outbox.tipo, 'reto.registrado')));
    expect(avisos.filter((a) => (a.payload as { retoId: string }).retoId === reto.id)).toHaveLength(
      2,
    );
  });
});
