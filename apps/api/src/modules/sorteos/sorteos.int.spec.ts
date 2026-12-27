import { and, eq } from 'drizzle-orm';
import { JSDOM } from 'jsdom';
import {
  asistentes,
  bitacora,
  canjeItems,
  canjes,
  eventos,
  movimientos,
  premioRetos,
  premios,
  retos,
  sponsors,
  type Cifrador,
} from '@pasitos/db';
import { startBaseDePrueba, type BaseDePrueba } from '@pasitos/db/pruebas';
import { uuidv7 } from 'uuidv7';
import { readZip } from '../../common/archivos/zip';
import { startApiDePrueba, type ApiDePrueba } from '../../pruebas/api-de-prueba';
import {
  addRol,
  createEventoDePrueba,
  createPersonaConSesion,
  type EventoDePrueba,
  type PersonaDePrueba,
} from '../../pruebas/equipo-de-prueba';
import { CIFRADOR } from '../auth/auth.module';

const INICIO = Date.parse('2026-12-01T13:00:00Z');
const at = (minutos: number) => new Date(INICIO + minutos * 60_000);

/** Las hojas del libro: nombre y filas (con `''` en las celdas vacías), encabezado incluido. */
function readLibro(libro: Buffer): { nombre: string; filas: string[][] }[] {
  const archivos = new Map(readZip(libro).map((e) => [e.nombre, e.datos.toString('utf8')]));
  const xml = (nombre: string) =>
    new JSDOM(archivos.get(nombre) ?? '', { contentType: 'application/xml' }).window.document;
  const nombres = [...xml('xl/workbook.xml').querySelectorAll('sheet')].map(
    (s) => s.getAttribute('name') ?? '',
  );
  return nombres.map((nombre, i) => {
    const hoja = xml(`xl/worksheets/sheet${String(i + 1)}.xml`);
    const filas = [...hoja.querySelectorAll('row')].map((row) => {
      const celdas: string[] = [];
      for (const c of row.querySelectorAll('c')) {
        const letra = (c.getAttribute('r') ?? 'A').replace(/\d+$/, '');
        const indice = [...letra].reduce((n, l) => n * 26 + l.charCodeAt(0) - 64, 0) - 1;
        while (celdas.length < indice) celdas.push('');
        celdas[indice] = c.textContent;
      }
      return celdas;
    });
    return { nombre, filas };
  });
}

/** Las filas de datos como objetos por encabezado. */
function toObjetos(hoja: { filas: string[][] }): Record<string, string>[] {
  const [encabezado = [], ...datos] = hoja.filas;
  return datos.map((fila) => Object.fromEntries(encabezado.map((t, i) => [t, fila[i] ?? ''])));
}

describe('Listas para sorteos (HU-M210)', () => {
  let base: BaseDePrueba;
  let api: ApiDePrueba;
  let cifrador: Cifrador;
  let dueno: PersonaDePrueba;
  let coorganizador: PersonaDePrueba;
  let registrador: PersonaDePrueba;
  let financiador: PersonaDePrueba;
  let evento: EventoDePrueba;
  const ids = {
    trivia: uuidv7(),
    selfie: uuidv7(),
    boleto: uuidv7(),
    termo: uuidv7(),
    gorra: uuidv7(),
    ana: uuidv7(),
    bruno: uuidv7(),
    carla: uuidv7(),
    diego: uuidv7(),
    elena: uuidv7(),
  };
  let numeroTrivia = 0;

  beforeAll(async () => {
    base = await startBaseDePrueba();
    api = await startApiDePrueba(base);
    cifrador = api.app.get(CIFRADOR);
    dueno = await createPersonaConSesion(base, 'Dueña Sorteos');
    coorganizador = await createPersonaConSesion(base, 'Coorganizador Sorteos');
    registrador = await createPersonaConSesion(base, 'Registrador Sorteos');
    financiador = await createPersonaConSesion(base, 'Financiador Sorteos');
    evento = await createEventoDePrueba(base, { estado: 'en_curso', nombre: 'Feria de Sorteos' });
    await addRol(base, evento, dueno, 'dueno');
    await addRol(base, evento, coorganizador, 'coorganizador');
    await addRol(base, evento, registrador, 'registrador');
    await addRol(base, evento, financiador, 'financiador');
    await seed();
  }, 180_000);

  afterAll(async () => {
    await api?.close();
    await base?.stop();
  }, 60_000);

  async function seed(): Promise<void> {
    const { organizacionId, eventoId } = evento;
    const db = base.sistema.db;
    const sponsorId = uuidv7();
    await db
      .insert(sponsors)
      .values({ id: sponsorId, organizacionId, eventoId, nombre: 'Marca Uno' });
    const reto = { organizacionId, eventoId, tipo: 'qr', puntos: 10, topeTotal: 100 };
    await db.insert(retos).values([
      { ...reto, id: ids.trivia, nombre: 'Trivia Marca Uno', vecesPorPersona: 2, sponsorId },
      { ...reto, id: ids.selfie, nombre: 'Selfie en el stand' },
    ]);
    const [trivia] = await db.select().from(retos).where(eq(retos.id, ids.trivia));
    numeroTrivia = trivia?.numero ?? 0;

    const persona = { organizacionId, eventoId, estado: 'presente', origen: 'lista' };
    await db.insert(asistentes).values([
      {
        ...persona,
        id: ids.ana,
        nombre: 'Ana Prueba',
        email: 'ana@example.com',
        celular: '+59171234567',
        ciCifrado: cifrador.encrypt('0123456 LP'),
        ciVerificadoAt: at(1),
      },
      { ...persona, id: ids.bruno, nombre: 'Bruno Prueba' },
      { ...persona, id: ids.carla, nombre: 'Carla Anulada', email: 'carla@example.com' },
      {
        ...persona,
        id: ids.diego,
        nombre: 'Diego Sacado',
        email: 'diego@example.com',
        estado: 'cancelado',
        sacadoAt: at(100),
        sacadoPor: dueno.usuarioId,
        sacadoMotivo: 'Trampa confirmada',
      },
      // Carnet verificado y ya borrado (HU-409).
      { ...persona, id: ids.elena, nombre: 'Elena Verificada', ciVerificadoAt: at(2) },
    ]);

    const mov = (asistenteId: string, retoId: string, minuto: number) => ({
      id: uuidv7(),
      organizacionId,
      eventoId,
      asistenteId,
      tipo: 'reto',
      retoId,
      puntos: 10,
      origen: 'asistente',
      createdAt: at(minuto),
    });
    const anulado = mov(ids.carla, ids.trivia, 12);
    await db
      .insert(movimientos)
      .values([
        mov(ids.ana, ids.trivia, 10),
        mov(ids.ana, ids.trivia, 40),
        mov(ids.ana, ids.selfie, 20),
        mov(ids.bruno, ids.trivia, 15),
        anulado,
        mov(ids.diego, ids.trivia, 18),
        mov(ids.elena, ids.selfie, 25),
      ]);
    await db.insert(movimientos).values({
      id: uuidv7(),
      organizacionId,
      eventoId,
      asistenteId: ids.carla,
      tipo: 'anulacion',
      puntos: -10,
      anulaMovimientoId: anulado.id,
      autorId: dueno.usuarioId,
      motivo: 'Era trampa',
      origen: 'equipo',
      createdAt: at(50),
    });

    const premio = { organizacionId, eventoId, puntos: 10, stockTotal: 50 };
    await db.insert(premios).values([
      { ...premio, id: ids.boleto, nombre: 'Boleto al sorteo', requisito: 'retos' },
      { ...premio, id: ids.termo, nombre: 'Termo', requisito: 'reto_del_sponsor', sponsorId },
      { ...premio, id: ids.gorra, nombre: 'Gorra' },
    ]);
    await db
      .insert(premioRetos)
      .values({ organizacionId, premioId: ids.boleto, retoId: ids.trivia });

    const canje = async (
      asistenteId: string,
      premioId: string,
      comprobante: string,
      estado: string,
      cantidad: number,
      minuto: number,
    ) => {
      const id = uuidv7();
      await db.insert(canjes).values({
        id,
        organizacionId,
        eventoId,
        asistenteId,
        tokenHash: Buffer.from(id),
        comprobante,
        totalPuntos: 10 * cantidad,
        estado,
        registradoPor: dueno.usuarioId,
        expiraAt: at(minuto + 2),
        confirmadoAt: estado === 'confirmado' ? at(minuto) : null,
        createdAt: at(minuto),
      });
      await db.insert(canjeItems).values({
        id: uuidv7(),
        organizacionId,
        canjeId: id,
        premioId,
        cantidad,
        puntosUnitarios: 10,
      });
    };
    await canje(ids.ana, ids.boleto, 'C-1001', 'confirmado', 2, 60);
    await canje(ids.bruno, ids.boleto, 'C-1002', 'pendiente', 1, 61);
    await canje(ids.bruno, ids.gorra, 'C-1004', 'anulado', 1, 62);
    await canje(ids.diego, ids.boleto, 'C-1003', 'confirmado', 1, 63);
    await canje(ids.ana, ids.gorra, 'C-1005', 'confirmado', 1, 64);
  }

  function pedir(url: string, quien: PersonaDePrueba) {
    return api.app.inject({
      method: 'GET',
      url: `/api/v1${url}`,
      headers: { cookie: quien.cookie },
    });
  }

  it('reto, una fila por persona: sin anulados ni sacados, con el carnet completo', async () => {
    const res = await pedir(`/retos/${ids.trivia}/personas/xlsx`, dueno);
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toBe(
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.headers['content-disposition']).toMatch(
      new RegExp(
        `^attachment; filename="sorteo-evento-[a-z0-9-]+-reto-${String(numeroTrivia)}\\.xlsx"$`,
      ),
    );

    const hojas = readLibro(res.rawPayload);
    expect(hojas.map((h) => h.nombre)).toEqual(['Cumplieron', 'Acerca de']);
    const filas = toObjetos(hojas[0] ?? { filas: [] });
    expect(filas.map((f) => f['Nombre'])).toEqual(['Ana Prueba', 'Bruno Prueba']);
    expect(filas[0]).toMatchObject({
      Correo: 'ana@example.com',
      Carnet: '0123456 LP',
      'Estado del carnet': 'Verificado',
      Celular: '+59171234567',
      Veces: '2',
    });
    expect(filas[1]).toMatchObject({
      Correo: '',
      Carnet: '',
      'Estado del carnet': 'No lo registró',
      Celular: '',
      Veces: '1',
    });
    const acerca = Object.fromEntries(
      (hojas[1]?.filas ?? []).slice(1).map(([k = '', v = '']) => [k, v]),
    );
    expect(acerca).toMatchObject({
      Evento: 'Feria de Sorteos',
      'Lista de': `Reto ${String(numeroTrivia)} · Trivia Marca Uno`,
      Filas: 'Una por persona',
      'Descargada por': 'Dueña Sorteos',
      'Filas en «Cumplieron»': '2',
    });
  });

  it('reto, una fila por cada vez: numeradas por fecha', async () => {
    const res = await pedir(`/retos/${ids.trivia}/personas/xlsx?filas=vez`, coorganizador);
    expect(res.statusCode).toBe(200);
    const filas = toObjetos(readLibro(res.rawPayload)[0] ?? { filas: [] });
    expect(filas.map((f) => [f['N.º'], f['Nombre']])).toEqual([
      ['1', 'Ana Prueba'],
      ['2', 'Bruno Prueba'],
      ['3', 'Ana Prueba'],
    ]);
  });

  it('carnet verificado y ya borrado: la celda vacía y el motivo aparte', async () => {
    const res = await pedir(`/retos/${ids.selfie}/personas/xlsx`, dueno);
    const filas = toObjetos(readLibro(res.rawPayload)[0] ?? { filas: [] });
    expect(filas.find((f) => f['Nombre'] === 'Elena Verificada')).toMatchObject({
      Carnet: '',
      'Estado del carnet': 'Verificado, número borrado',
    });
  });

  it('premio con requisito: canjearon (solo confirmados) y cumplen el requisito, aunque no canjearan', async () => {
    const res = await pedir(`/premios/${ids.boleto}/personas/xlsx`, dueno);
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-disposition']).toMatch(/-premio-boleto-al-sorteo\.xlsx"$/);
    const hojas = readLibro(res.rawPayload);
    expect(hojas.map((h) => h.nombre)).toEqual(['Canjearon', 'Cumplen el requisito', 'Acerca de']);

    const canjearon = toObjetos(hojas[0] ?? { filas: [] });
    expect(canjearon).toHaveLength(1);
    expect(canjearon[0]).toMatchObject({
      Nombre: 'Ana Prueba',
      Cantidad: '2',
      Comprobantes: 'C-1001',
    });

    const cumplen = toObjetos(hojas[1] ?? { filas: [] });
    expect(cumplen.map((f) => [f['Nombre'], f['Canjeó el premio']])).toEqual([
      ['Ana Prueba', 'Sí'],
      ['Bruno Prueba', 'No'],
    ]);
    const acerca = Object.fromEntries(
      (hojas[2]?.filas ?? []).slice(1).map(([k = '', v = '']) => [k, v]),
    );
    expect(acerca['Requisito del premio']).toBe('Pide: Trivia Marca Uno');
  });

  it('premio, una fila por cada unidad: un canje de 2 son 2 boletos', async () => {
    const res = await pedir(`/premios/${ids.boleto}/personas/xlsx?filas=vez`, dueno);
    const canjearon = toObjetos(readLibro(res.rawPayload)[0] ?? { filas: [] });
    expect(canjearon.map((f) => [f['N.º'], f['Nombre'], f['Comprobante']])).toEqual([
      ['1', 'Ana Prueba', 'C-1001'],
      ['2', 'Ana Prueba', 'C-1001'],
    ]);
  });

  it('premio que pide un reto del sponsor: cumple quien hizo cualquiera de sus retos', async () => {
    const res = await pedir(`/premios/${ids.termo}/personas/xlsx`, dueno);
    const hojas = readLibro(res.rawPayload);
    expect(toObjetos(hojas[0] ?? { filas: [] })).toEqual([]);
    expect(
      toObjetos(hojas[1] ?? { filas: [] }).map((f) => [f['Nombre'], f['Canjeó el premio']]),
    ).toEqual([
      ['Ana Prueba', 'No'],
      ['Bruno Prueba', 'No'],
    ]);
  });

  it('premio sin requisito: sin la hoja del requisito; los canjes anulados no cuentan', async () => {
    const res = await pedir(`/premios/${ids.gorra}/personas/xlsx`, dueno);
    const hojas = readLibro(res.rawPayload);
    expect(hojas.map((h) => h.nombre)).toEqual(['Canjearon', 'Acerca de']);
    expect(toObjetos(hojas[0] ?? { filas: [] }).map((f) => f['Nombre'])).toEqual(['Ana Prueba']);
  });

  it('la bitácora registra cada descarga, sin datos de asistentes', async () => {
    await pedir(`/retos/${ids.trivia}/personas/xlsx?filas=vez`, dueno);
    const filas = await base.sistema.db
      .select()
      .from(bitacora)
      .where(and(eq(bitacora.eventoId, evento.eventoId), eq(bitacora.accion, 'sorteo.export')));
    const ultima = filas.find(
      (f) =>
        f.objetoId === ids.trivia &&
        (f.despues as { filas?: string } | null)?.filas === 'vez' &&
        f.actorId === dueno.usuarioId,
    );
    expect(ultima).toMatchObject({
      objetoTipo: 'reto',
      objetoNombre: 'Trivia Marca Uno',
      despues: { filas: 'vez', hojas: { Cumplieron: 3 } },
    });
    const todo = JSON.stringify(filas);
    for (const dato of ['Ana Prueba', 'ana@example.com', '0123456', '+59171234567']) {
      expect(todo).not.toContain(dato);
    }
  });

  it('solo D y C: el registrador y el financiador reciben 403', async () => {
    for (const quien of [registrador, financiador]) {
      const reto = await pedir(`/retos/${ids.trivia}/personas/xlsx`, quien);
      expect(reto.statusCode).toBe(403);
      const premio = await pedir(`/premios/${ids.boleto}/personas/xlsx`, quien);
      expect(premio.statusCode).toBe(403);
    }
  });

  it('un reto o premio de otra organización: 404; un valor de filas inválido: 400', async () => {
    const otro = await createEventoDePrueba(base, { estado: 'en_curso' });
    const retoAjeno = uuidv7();
    await base.sistema.db.insert(retos).values({
      id: retoAjeno,
      organizacionId: otro.organizacionId,
      eventoId: otro.eventoId,
      nombre: 'Reto ajeno',
      tipo: 'qr',
      puntos: 5,
      topeTotal: 10,
    });
    expect((await pedir(`/retos/${retoAjeno}/personas/xlsx`, dueno)).statusCode).toBe(404);
    expect((await pedir(`/premios/${uuidv7()}/personas/xlsx`, dueno)).statusCode).toBe(404);
    expect((await pedir(`/retos/${ids.trivia}/personas/xlsx?filas=todas`, dueno)).statusCode).toBe(
      400,
    );
  });

  it('con el evento cerrado también se descarga', async () => {
    await base.sistema.db
      .update(eventos)
      .set({ estado: 'cerrado', cerradoAt: at(480) })
      .where(eq(eventos.id, evento.eventoId));
    const res = await pedir(`/retos/${ids.trivia}/personas/xlsx`, coorganizador);
    expect(res.statusCode).toBe(200);
    expect(toObjetos(readLibro(res.rawPayload)[0] ?? { filas: [] })).toHaveLength(2);
  });
});
