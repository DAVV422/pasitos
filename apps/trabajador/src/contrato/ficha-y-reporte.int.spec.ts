import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { eq, sql } from 'drizzle-orm';
import {
  bitacora,
  eventos,
  fichasRetos,
  lotes,
  lugares,
  reportes,
  reportesSellados,
  retos,
  sponsors,
} from '@pasitos/db';
import { startBaseDePrueba, type BaseDePrueba } from '@pasitos/db/pruebas';
import {
  SECCIONES_REPORTE,
  toReportePublico,
  toReporteSponsorPublico,
  type DatosReporte,
  type DatosSponsor,
} from '@pasitos/dominio';
import { toHex } from '@pasitos/firmas';
import { buildDatosReporte, buildDatosSponsor, buildManifiesto } from '@pasitos/libro';
import { StellarNoDisponible } from '@pasitos/stellar';
import { createFuenteArchivos, NOMBRE_EVIDENCIA, verifyReporte } from '@pasitos/verificacion';
import { readFile } from 'node:fs/promises';
import { uuidv7 } from 'uuidv7';
import { createEntorno, createEventoConContrato } from '../pruebas/entorno';
import { createFuenteFalsa } from '../pruebas/fuente-falsa';
import { regenerateReportes } from '../reportes/regenerar-reportes.service';
import { parseEvidencia } from '../evidencia/evidencia';

type Entorno = ReturnType<typeof createEntorno>;

/** T-M415 a T-M417, con PostgreSQL real y Stellar falso. Requiere Docker. */
describe('la ficha de los retos y el reporte sellado', () => {
  let base: BaseDePrueba;
  const archivosDir = join(tmpdir(), `pasitos-ficha-${process.pid}`);

  beforeAll(async () => {
    base = await startBaseDePrueba();
  }, 180_000);

  afterAll(async () => {
    await base?.stop();
    await rm(archivosDir, { recursive: true, force: true });
  }, 60_000);

  const db = () => base.sistema.db;
  const listFichas = (eventoId: string) =>
    db()
      .select()
      .from(fichasRetos)
      .where(eq(fichasRetos.eventoId, eventoId))
      .orderBy(fichasRetos.version);
  const getEnviadas = (entorno: Entorno, operacion: string, contratoId: string) =>
    entorno.stellar.enviadas.filter(
      (l) => l.operacion === operacion && 'contratoId' in l && l.contratoId === contratoId,
    );

  /** Un evento abierto, con `cantidad` sponsors y el primer reto de cada uno de los dos primeros. */
  async function createEvento(entorno: Entorno, cantidad = 2, asistentes = 10) {
    const { eventoId, contratoId } = await createEventoConContrato(
      base,
      entorno.contrato,
      asistentes,
    );
    const organizacionId = (await entorno.repositorio.getEvento(eventoId))?.organizacionId ?? '';
    const marcas = await db()
      .insert(sponsors)
      .values(
        Array.from({ length: cantidad }, (_, i) => ({
          id: uuidv7(),
          organizacionId,
          eventoId,
          nombre: `Marca ${i + 1}`,
          orden: i,
        })),
      )
      .returning();
    const susRetos = await db()
      .select()
      .from(retos)
      .where(eq(retos.eventoId, eventoId))
      .orderBy(retos.numero);
    for (const [i, marca] of marcas.slice(0, 2).entries()) {
      await db()
        .update(retos)
        .set({ sponsorId: marca.id })
        .where(eq(retos.id, susRetos[i]?.id ?? ''));
    }
    return { entorno, eventoId, contratoId, organizacionId, marcas, retos: susRetos };
  }
  type Evento = Awaited<ReturnType<typeof createEvento>>;

  async function close({ entorno, eventoId }: Evento) {
    await db().update(eventos).set({ estado: 'cerrado' }).where(eq(eventos.id, eventoId));
    await entorno.contrato.closeContrato(eventoId);
  }

  /** Como la página: los datos que se muestran, contra Stellar, el manifiesto y los archivos. */
  async function verify(evento: Evento, sponsorId: string | null = null) {
    const { entorno, eventoId, organizacionId } = evento;
    const [fila] = await db().select().from(reportes).where(eq(reportes.eventoId, eventoId));
    const guardado = fila?.datos as DatosReporte;
    const deSponsor = sponsorId
      ? ((await buildDatosSponsor(db(), eventoId, sponsorId, guardado)) as DatosSponsor)
      : null;
    const manifiesto = await buildManifiesto(db(), eventoId, {
      red: 'testnet',
      retos: deSponsor?.porReto ?? guardado.participacion.porReto,
      puntos: deSponsor ? null : guardado.puntos,
      sponsorId,
    });
    if (!manifiesto) throw new Error('Sin manifiesto');
    const filas = await db().select().from(lotes).where(eq(lotes.eventoId, eventoId));
    const carpeta = join(archivosDir, 'publicos', organizacionId, eventoId);
    const resultado = await verifyReporte({
      archivos: createFuenteArchivos(
        (nombre) =>
          readFile(
            nombre === NOMBRE_EVIDENCIA ? join(carpeta, nombre) : join(carpeta, 'lotes', nombre),
            'utf-8',
          ).catch(() => null),
        manifiesto,
      ),
      contrato: createFuenteFalsa(
        entorno.stellar,
        new Map(filas.map((l) => [l.txHash ?? '', l.numero])),
      ),
      datos: deSponsor ? toReporteSponsorPublico(deSponsor) : toReportePublico(guardado),
    });
    const getEstado = (n: number) => resultado.pasos.find((p) => p.numero === n)?.estado;
    return { manifiesto, resultado, ocho: getEstado(8), nueve: getEstado(9) };
  }

  it('al publicar sella la ficha; diez cambios seguidos son una sola transacción', async () => {
    const entorno = createEntorno(base, { archivosDir });
    const evento = await createEvento(entorno);
    const { eventoId, contratoId, organizacionId } = evento;
    expect(getEnviadas(entorno, 'set_ficha', contratoId)).toHaveLength(1);

    // Los dos sponsors que puso `createEvento` son un cambio; y nueve más.
    expect(await entorno.contrato.listFichasPendientes()).toContain(eventoId);
    const lugarId = uuidv7();
    await db()
      .insert(lugares)
      .values({ id: lugarId, organizacionId, eventoId, nombre: 'Sala A', tipo: 'sala' });
    for (let i = 0; i < 9; i++) {
      await db()
        .update(retos)
        .set({ nombre: `Nombre ${i}`, lugarId })
        .where(eq(retos.id, evento.retos[0]?.id ?? ''));
    }
    await entorno.contrato.syncFicha(eventoId);
    await entorno.contrato.syncFicha(eventoId);
    expect(getEnviadas(entorno, 'set_ficha', contratoId)).toHaveLength(2);
    expect(await entorno.contrato.listFichasPendientes()).not.toContain(eventoId);
    const fichas = await listFichas(eventoId);
    expect(fichas.map((f) => f.version)).toEqual([1, 2]);
    const enRed = await entorno.stellar.getFicha(contratoId);
    expect(toHex(enRed?.raiz ?? new Uint8Array())).toBe(fichas[1]?.raiz.toString('hex'));
    expect((fichas[1]?.hojas as object[])[0]).toMatchObject({
      nombre: 'Nombre 8',
      sponsor: 'Marca 1',
      lugar: 'Sala A',
    });

    // Cambiar el nombre del sponsor o del lugar también cuenta.
    await db().update(sponsors).set({ nombre: 'Marca Uno' }).where(eq(sponsors.eventoId, eventoId));
    expect(await entorno.contrato.listFichasPendientes()).toContain(eventoId);
  });

  it('con Stellar caído, el cambio queda en la base y se sella al volver; si se cayó antes de anotarla, la recupera', async () => {
    const entorno = createEntorno(base, { archivosDir });
    const { eventoId, contratoId } = await createEvento(entorno);
    const { prepare } = entorno.stellar;
    entorno.stellar.prepare = async () => {
      throw new StellarNoDisponible('caído');
    };
    await expect(entorno.contrato.syncFicha(eventoId)).rejects.toThrow('caído');
    expect(await entorno.contrato.listFichasPendientes()).toContain(eventoId);
    entorno.stellar.prepare = prepare;

    // Entra en la red y el trabajador muere antes de escribir la fila.
    const { insertFicha } = entorno.repositorio;
    entorno.repositorio.insertFicha = async () => {
      throw new Error('se cayó');
    };
    await expect(entorno.contrato.syncFicha(eventoId)).rejects.toThrow('se cayó');
    entorno.repositorio.insertFicha = insertFicha;
    expect(await listFichas(eventoId)).toHaveLength(1);
    await entorno.contrato.syncFicha(eventoId);
    expect(getEnviadas(entorno, 'set_ficha', contratoId)).toHaveLength(2);
    expect(await listFichas(eventoId)).toMatchObject([
      { version: 1 },
      { version: 2, txHash: null },
    ]);
  });

  it('cierra con los reportes sellados: todo coincide, y cada sponsor recibe solo lo suyo', async () => {
    const entorno = createEntorno(base, { archivosDir });
    const evento = await createEvento(entorno);
    const { eventoId, contratoId, marcas } = evento;
    await close(evento);
    const cierre = await entorno.stellar.getCierre(contratoId);
    const filas = await db()
      .select()
      .from(reportesSellados)
      .where(eq(reportesSellados.eventoId, eventoId));
    expect(filas).toHaveLength(3 + SECCIONES_REPORTE.length);
    for (const f of filas)
      expect(f.raiz.toString('hex')).toBe(toHex(cierre?.reporte ?? new Uint8Array()));
    expect(JSON.stringify(filas)).not.toMatch(/Asistente de prueba|@example\.com/);
    expect(new Set(filas.map((f) => (f.prueba as unknown[]).length))).toEqual(new Set([6]));

    const delEvento = await verify(evento);
    expect(delEvento.resultado.pasos.filter((p) => p.estado === 'no_coincide')).toEqual([]);
    expect([delEvento.ocho, delEvento.nueve]).toEqual(['coincide', 'coincide']);
    const suyo = await verify(evento, marcas[0]?.id ?? '');
    expect([suyo.ocho, suyo.nueve]).toEqual(['coincide', 'coincide']);
    expect(JSON.stringify(suyo.manifiesto)).not.toContain('Marca 2');

    // El que se abre por primera vez tiene los mismos números.
    const [guardado] = await db().select().from(reportes).where(eq(reportes.eventoId, eventoId));
    const nuevo = await buildDatosReporte(db(), eventoId);
    expect({ ...(guardado?.datos as DatosReporte), generadoAt: '' }).toEqual({
      ...nuevo,
      generadoAt: '',
    });
    // La evidencia guarda la ficha y la raíz, por si testnet se reinicia.
    const evidencia = parseEvidencia(
      (await entorno.evidencia.saveEvidencia(eventoId)).ruta &&
        (await readFile(
          join(archivosDir, 'publicos', evento.organizacionId, eventoId, NOMBRE_EVIDENCIA),
          'utf-8',
        )),
    );
    expect(evidencia).toMatchObject({
      versionContrato: 2,
      wasmHash: 'ab'.repeat(32),
      estado: {
        ficha: { version: 2 },
        cierre: { reporte: toHex(cierre?.reporte ?? new Uint8Array()) },
      },
    });
  });

  it('después del cierre, cambiar un reto, su sponsor o un número del reporte se nota', async () => {
    const entorno = createEntorno(base, { archivosDir });
    const evento = await createEvento(entorno);
    const { eventoId, marcas } = evento;
    await close(evento);
    const primero = evento.retos[0]?.id ?? '';
    const marca = marcas[0]?.id ?? '';

    await db().update(retos).set({ nombre: 'Otro nombre' }).where(eq(retos.id, primero));
    expect((await verify(evento, marca)).ocho).toBe('no_coincide');
    await db()
      .update(retos)
      .set({ nombre: evento.retos[0]?.nombre ?? '', sponsorId: marcas[1]?.id ?? '' })
      .where(eq(retos.id, primero));
    expect((await verify(evento, marca)).ocho).toBe('no_coincide');
    await db().update(retos).set({ sponsorId: marca }).where(eq(retos.id, primero));
    expect((await verify(evento, marca)).ocho).toBe('coincide');

    await db()
      .update(reportes)
      .set({ datos: sql`jsonb_set(datos, '{asistencia,invitados}', '999')` })
      .where(eq(reportes.eventoId, eventoId));
    expect((await verify(evento)).nueve).toBe('no_coincide');

    // Lo sellado no se puede tocar ni con la conexión de sistema.
    await expect(
      db()
        .update(reportesSellados)
        .set({ sal: 'x' })
        .where(eq(reportesSellados.eventoId, eventoId)),
    ).rejects.toThrow();
    await expect(
      db().delete(fichasRetos).where(eq(fichasRetos.eventoId, eventoId)),
    ).rejects.toThrow();
  });

  it('un reporte regenerado: si cambió, dice cuándo; si no cambió, es el mismo. Lo sellado no se toca', async () => {
    const entorno = createEntorno(base, { archivosDir });
    const evento = await createEvento(entorno);
    const { eventoId, organizacionId } = evento;
    await close(evento);
    await regenerateReportes(db(), {
      escribir: true,
      forzarEventoId: eventoId,
      ahora: new Date(Date.now() + 86_400_000),
    });
    expect((await verify(evento)).nueve).toBe('coincide');
    // Con la hora del reloj de la prueba, que va adelantado.
    await db()
      .insert(bitacora)
      .values({
        id: uuidv7(),
        organizacionId,
        eventoId,
        actorTipo: 'sistema',
        actorNombre: 'Pasitos (automático)',
        accion: 'reporte.regenerar',
        objetoTipo: 'reporte',
        createdAt: new Date(Date.now() + 86_400_000),
      });
    await db()
      .update(reportes)
      .set({ datos: sql`jsonb_set(datos, '{asistencia,invitados}', '999')` })
      .where(eq(reportes.eventoId, eventoId));
    const { nueve, resultado } = await verify(evento);
    expect(nueve).toBe('corregido');
    expect(resultado.pasos[8]?.detalle).toContain('invitados: 999 (sellado: ');
    expect(
      await db().select().from(reportesSellados).where(eq(reportesSellados.eventoId, eventoId)),
    ).toHaveLength(3 + SECCIONES_REPORTE.length);
  });

  it('si no se puede armar el reporte, no cierra y avisa; el reintento cierra sin repetir filas', async () => {
    const entorno = createEntorno(base, { archivosDir });
    const evento = await createEvento(entorno);
    const { eventoId, contratoId } = evento;
    const { buildReportesSellados } = entorno.repositorio;
    entorno.repositorio.buildReportesSellados = async () => {
      throw new Error('falla');
    };
    await expect(close(evento)).rejects.toThrow('falla');
    expect(entorno.alertas.codigos()).toContain('REPORTE_NO_SELLABLE');
    expect(await entorno.stellar.getEstado(contratoId)).not.toBe('cerrado');
    entorno.repositorio.buildReportesSellados = buildReportesSellados;

    // Se guardan los reportes y la red falla al cerrar: la segunda vez es la misma raíz.
    const { prepare } = entorno.stellar;
    entorno.stellar.prepare = async (llamada) => {
      if (llamada.operacion === 'close') throw new StellarNoDisponible('caído');
      return prepare.call(entorno.stellar, llamada);
    };
    await expect(close(evento)).rejects.toThrow('caído');
    entorno.stellar.prepare = prepare;
    entorno.reloj.adelantar(60_000);
    await close(evento);
    expect(
      await db().select().from(reportesSellados).where(eq(reportesSellados.eventoId, eventoId)),
    ).toHaveLength(3 + SECCIONES_REPORTE.length);
    expect((await verify(evento)).nueve).toBe('coincide');
  });

  it('una comisión alta no frena la ficha del cierre', async () => {
    const entorno = createEntorno(base, {
      archivosDir,
      comisionMaxPreparacionStroops: 10_000_000n,
    });
    const evento = await createEvento(entorno);
    entorno.stellar.comisionEstimada = 20_000_000n;
    await expect(entorno.contrato.syncFicha(evento.eventoId)).rejects.toThrow('supera el tope');
    await entorno.contrato.syncFicha(evento.eventoId, { cierre: true });
    expect(await entorno.repositorio.getUltimaFicha(evento.eventoId)).toBeDefined();
  });

  it('un evento con 50 sponsors cierra en segundos', async () => {
    const entorno = createEntorno(base, { archivosDir });
    const evento = await createEvento(entorno, 50, 40);
    const inicio = performance.now();
    await close(evento);
    expect(performance.now() - inicio).toBeLessThan(30_000);
    expect(
      await db()
        .select()
        .from(reportesSellados)
        .where(eq(reportesSellados.eventoId, evento.eventoId)),
    ).toHaveLength(51 + SECCIONES_REPORTE.length);
    expect((await verify(evento, evento.marcas[49]?.id ?? '')).nueve).toBe('coincide');
  });
});
