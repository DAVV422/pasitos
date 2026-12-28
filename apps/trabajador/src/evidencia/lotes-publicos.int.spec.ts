import { readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { and, eq, isNull, sql } from 'drizzle-orm';
import {
  asistentes,
  checkIns,
  eventos,
  lotes,
  movimientos,
  pantallas,
  retos,
  usuarios,
  withOrganizacion,
} from '@pasitos/db';
import { startBaseDePrueba, type BaseDePrueba } from '@pasitos/db/pruebas';
import { movimientoPublicoSchema } from '@pasitos/dominio/esquemas';
import { buildQrReto, encodeUtf8, parseQrReto, sha256, toHex } from '@pasitos/firmas';
import { LibroService } from '@pasitos/libro';
import type { ArchivoLote } from '@pasitos/verificacion';
import { uuidv7 } from 'uuidv7';
import { createEntorno, createEventoConContrato } from '../pruebas/entorno';
import { createFuenteFalsa } from '../pruebas/fuente-falsa';
import { verifyArchivos } from '../verificacion/verificar-archivos';

/** Los lotes públicos (T-M412) y su verificación sin la base (T-M413), con PostgreSQL real. */
describe('publicar los lotes al cerrar', () => {
  let base: BaseDePrueba;
  const autorId = uuidv7();
  const archivosDir = join(tmpdir(), `pasitos-lotes-${process.pid}`);

  beforeAll(async () => {
    base = await startBaseDePrueba();
    await base.sistema.db
      .insert(usuarios)
      .values({ id: autorId, email: 'equipo@example.com', nombre: 'Equipo de prueba' });
  }, 180_000);

  afterAll(async () => {
    await base?.stop();
    await rm(archivosDir, { recursive: true, force: true });
  }, 60_000);

  /** Un evento con `personas` presentes, un QR firmado, una anulada y una conexión, ya cerrado. */
  async function createEventoCerrado(
    personas: number,
    antesDeCerrar?: (eventoId: string, organizacionId: string) => Promise<void>,
  ) {
    const entorno = createEntorno(base, { loteMax: 40, archivosDir });
    const { eventoId } = await createEventoConContrato(base, entorno.contrato, personas);
    const evento = await entorno.repositorio.getEvento(eventoId);
    const organizacionId = evento?.organizacionId ?? '';
    const ids = await base.sistema.db
      .select({ id: asistentes.id })
      .from(asistentes)
      .where(eq(asistentes.eventoId, eventoId))
      .orderBy(asistentes.id);
    await addCheckInsQueFaltan(eventoId, organizacionId, ids);
    const llaves = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, [
      'sign',
      'verify',
    ]);
    const [pantalla] = await base.sistema.db
      .insert(pantallas)
      .values({
        id: uuidv7(),
        organizacionId,
        eventoId,
        nombre: 'Pantalla secreta',
        llavePublica: Buffer.from(await crypto.subtle.exportKey('raw', llaves.publicKey)),
      })
      .returning();
    const nuevo = { organizacionId, eventoId, puntos: 10, topeTotal: 100 };
    const [conQr, conexion] = await base.sistema.db
      .insert(retos)
      .values([
        { ...nuevo, id: uuidv7(), nombre: 'Reto con QR' },
        {
          ...nuevo,
          id: uuidv7(),
          nombre: 'Reto de conectar',
          tipo: 'conexion',
          formaPuntos: 'por_conexion',
          metaConexiones: 1,
          conQuien: 'cualquiera',
        },
      ])
      .returning();
    if (!pantalla || !conQr || !conexion) throw new Error('Faltan datos de la prueba');
    await entorno.contrato.syncRetos(eventoId);

    const libro = new LibroService();
    const claim = async (persona: number, retoId: string, qr?: { f: number }) => {
      const leido =
        qr &&
        parseQrReto(
          await buildQrReto(llaves.privateKey, {
            p: pantalla.numero,
            r: conQr.numero,
            e: 1,
            ...qr,
          }),
        );
      await withOrganizacion(base.sistema.db, organizacionId, (tx) =>
        libro.addMovimiento(tx, {
          eventoId,
          asistenteId: ids[persona]?.id ?? '',
          tipo: 'reto',
          origen: 'asistente',
          retoId,
          ...(leido ? { pantallaId: pantalla.id, qr: { e: 1, ...qr, firma: leido.firma } } : {}),
        }),
      );
    };
    await claim(0, conQr.id, { f: 59_000_000 });
    await claim(1, conQr.id, { f: 59_000_001 });
    await claim(0, conexion.id);
    await claim(1, conexion.id);
    const [anulado] = await base.sistema.db
      .select()
      .from(movimientos)
      .where(and(eq(movimientos.retoId, conQr.id), eq(movimientos.asistenteId, ids[1]?.id ?? '')));
    await base.sistema.db.insert(movimientos).values({
      id: uuidv7(),
      organizacionId,
      eventoId,
      asistenteId: ids[1]?.id ?? '',
      tipo: 'anulacion',
      puntos: -10,
      origen: 'equipo',
      anulaMovimientoId: anulado?.id ?? '',
      motivo: 'Texto escrito a mano',
      autorId,
    });
    await antesDeCerrar?.(eventoId, organizacionId);
    await base.sistema.db
      .update(eventos)
      .set({ estado: 'cerrado' })
      .where(eq(eventos.id, eventoId));
    await entorno.contrato.closeContrato(eventoId);
    const carpeta = join(archivosDir, 'publicos', organizacionId, eventoId, 'lotes');
    return { ...entorno, eventoId, organizacionId, carpeta, ids };
  }

  /** La semilla solo pone movimientos: aquí cada presente tiene además su check-in. */
  async function addCheckInsQueFaltan(
    eventoId: string,
    organizacionId: string,
    ids: readonly { id: string }[],
  ) {
    const con = await base.sistema.db
      .select({ asistenteId: movimientos.asistenteId, id: movimientos.id })
      .from(movimientos)
      .where(and(eq(movimientos.eventoId, eventoId), eq(movimientos.tipo, 'checkin')));
    const ya = await base.sistema.db
      .select({ id: checkIns.asistenteId })
      .from(checkIns)
      .where(eq(checkIns.eventoId, eventoId));
    for (const { id } of ids) {
      if (ya.some((c) => c.id === id)) continue;
      let movimientoId = con.find((c) => c.asistenteId === id)?.id;
      if (!movimientoId) {
        movimientoId = uuidv7();
        await base.sistema.db.insert(movimientos).values({
          id: movimientoId,
          organizacionId,
          eventoId,
          asistenteId: id,
          tipo: 'checkin',
          puntos: 5,
          origen: 'equipo',
        });
      }
      await base.sistema.db.insert(checkIns).values({
        id: uuidv7(),
        organizacionId,
        eventoId,
        asistenteId: id,
        metodo: 'escaneo_entrada',
        movimientoId,
      });
    }
  }

  const readLotes = async (carpeta: string) =>
    Promise.all(
      (await readdir(carpeta))
        .sort()
        .map(async (n) => JSON.parse(await readFile(join(carpeta, n), 'utf-8')) as ArchivoLote),
    );

  async function verify(evento: Awaited<ReturnType<typeof createEventoCerrado>>) {
    const confirmados = await evento.repositorio.listLotesConfirmados(evento.eventoId);
    const loteDeTx = new Map(confirmados.map((l) => [l.txHash ?? '', l.numero]));
    const resultado = await verifyArchivos(
      base.sistema.db,
      { id: evento.eventoId, organizacionId: evento.organizacionId },
      { red: 'local', archivosDir, contrato: createFuenteFalsa(evento.stellar, loteDeTx) },
    );
    return { resultado, malos: resultado?.pasos.filter((p) => p.estado === 'no_coincide') };
  }

  it('con 30 personas o más: los movimientos, sin nada más, y todo coincide sin la base', async () => {
    const evento = await createEventoCerrado(35);
    const publicados = await readLotes(evento.carpeta);
    expect(publicados.length).toBeGreaterThan(1);
    for (const lote of publicados) {
      // Falla si aparece un campo que no está en el formato público.
      for (const m of lote.movimientos ?? []) movimientoPublicoSchema.parse(m);
      expect(lote.movimientos?.length).toBeGreaterThan(0);
      expect(Object.keys(lote).sort()).toEqual(
        ['conteos', 'contrato', 'huella', 'huellaAnterior', 'lote', 'movimientos', 'raiz', 'tx']
          .concat('version', 'versionContenido')
          .sort(),
      );
    }
    const texto = JSON.stringify(publicados);
    expect(texto).not.toMatch(
      /@example\.com|secreta|Reto con QR|Texto escrito|[0-9a-f]{8}-[0-9a-f]{4}-/i,
    );
    const filas = await evento.repositorio.listLotesConfirmados(evento.eventoId);
    const primero = await readFile(join(evento.carpeta, 'lote-001.json'), 'utf-8');
    expect(filas[0]?.archivoSha256).toBe(toHex(await sha256(encodeUtf8(primero))));
    expect(filas.every((l) => l.archivoRuta?.startsWith('publicos/'))).toBe(true);

    const { resultado } = await verify(evento);
    expect(resultado?.pasos.filter((p) => p.estado !== 'coincide')).toEqual([]);
    expect(resultado).toMatchObject({ estado: 'coincide', pequeno: false });
  });

  it('V10: cambiar un punto en un archivo publicado da rojo y dice en cuál', async () => {
    const evento = await createEventoCerrado(35);
    const ruta = join(evento.carpeta, 'lote-002.json');
    const lote = JSON.parse(await readFile(ruta, 'utf-8')) as {
      movimientos: { puntos: number }[];
    };
    if (lote.movimientos[0]) lote.movimientos[0].puntos += 1;
    await writeFile(ruta, JSON.stringify(lote));
    const { resultado, malos } = await verify(evento);
    expect(resultado?.estado).toBe('no_coincide');
    expect(malos?.[0]).toMatchObject({
      numero: 2,
      detalle: 'Los datos del sello 2 fueron modificados',
    });

    // Publicar de nuevo lo repara, con el mismo SHA-256.
    const antes = await evento.repositorio.getLote(evento.eventoId, 2);
    await evento.lotesPublicos.publishLotes(evento.eventoId);
    expect((await evento.repositorio.getLote(evento.eventoId, 2))?.archivoSha256).toBe(
      antes?.archivoSha256,
    );
    expect((await verify(evento)).resultado?.estado).toBe('coincide');
  });

  it('menos de 30: solo hashes, sin horas ni identificadores, y no cambia si después se anula un ingreso', async () => {
    const evento = await createEventoCerrado(12);
    const texto = JSON.stringify(await readLotes(evento.carpeta));
    expect(texto).not.toMatch(/"(movimientos|hora|asistente|puntos)"/);
    const { resultado } = await verify(evento);
    expect(resultado).toMatchObject({ estado: 'coincide', pequeno: true });

    const grande = await createEventoCerrado(30);
    await base.sistema.db
      .update(checkIns)
      .set({ anuladoAt: new Date() })
      .where(and(eq(checkIns.eventoId, grande.eventoId), isNull(checkIns.anuladoAt)));
    expect(await grande.lotesPublicos.publishLotes(grande.eventoId)).toMatchObject({
      detalle: 'completo',
      rechazados: [],
    });
  });

  it('un evento que cerró antes de esto los obtiene al publicarlos; un reintento del cierre, también', async () => {
    const evento = await createEventoCerrado(35);
    const olvidar = async () => {
      await rm(evento.carpeta, { recursive: true });
      await base.sistema.db
        .update(lotes)
        .set({ archivoRuta: null, archivoSha256: null })
        .where(eq(lotes.eventoId, evento.eventoId));
      await base.sistema.db
        .update(eventos)
        .set({ lotesPublicados: null })
        .where(eq(eventos.id, evento.eventoId));
      expect((await verify(evento)).resultado).toBeNull();
    };
    await olvidar();
    expect(await evento.repositorio.listEventosSellados()).toContainEqual(
      expect.objectContaining({ id: evento.eventoId }),
    );
    await evento.lotesPublicos.publishLotes(evento.eventoId);
    expect((await verify(evento)).resultado?.estado).toBe('coincide');
    await olvidar();
    await evento.contrato.closeContrato(evento.eventoId);
    expect((await verify(evento)).resultado?.estado).toBe('coincide');
  });

  it('un motivo con texto libre, o un lote que no da su raíz, no se publica: avisa y el evento cierra', async () => {
    const conTexto = await createEventoCerrado(35, async (eventoId, organizacionId) => {
      const [persona] = await base.sistema.db
        .select({ id: asistentes.id })
        .from(asistentes)
        .where(eq(asistentes.eventoId, eventoId))
        .limit(1);
      await base.sistema.db.insert(movimientos).values({
        id: uuidv7(),
        organizacionId,
        eventoId,
        asistenteId: persona?.id ?? '',
        tipo: 'ajuste',
        puntos: 3,
        origen: 'equipo',
        motivo: 'Porque Ana Secreta lo pidió',
        autorId,
      });
    });
    expect(conTexto.alertas.codigos()).toContain('LOTE_NO_PUBLICABLE');
    expect(JSON.stringify(conTexto.alertas.recibidas)).not.toContain('Ana');
    expect(JSON.stringify(await readLotes(conTexto.carpeta))).not.toContain('Ana');
    const [fila] = await base.sistema.db
      .select({ cierre: eventos.cierreEstado })
      .from(eventos)
      .where(eq(eventos.id, conTexto.eventoId));
    expect(fila?.cierre).toBe('listo');
    // Con uno que falta, no se ofrece el detalle.
    expect((await verify(conTexto)).resultado).toBeNull();

    const alterado = await createEventoCerrado(35);
    await base.sistema.db
      .update(lotes)
      .set({ raiz: sql`sha256('otra')` })
      .where(and(eq(lotes.eventoId, alterado.eventoId), eq(lotes.numero, 1)));
    const { rechazados } = await alterado.lotesPublicos.publishLotes(alterado.eventoId);
    expect(rechazados).toEqual([{ numero: 1, motivo: 'no da la raíz que se selló' }]);
  });
});
