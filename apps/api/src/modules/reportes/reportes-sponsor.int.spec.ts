import { and, eq } from 'drizzle-orm';
import {
  archivos,
  asistentes,
  bitacora,
  canjeItems,
  canjes,
  checkIns,
  enviosFoto,
  eventos,
  lugares,
  movimientos,
  premios,
  retos,
  sponsors,
  transaccionesStellar,
} from '@pasitos/db';
import { startBaseDePrueba, type BaseDePrueba } from '@pasitos/db/pruebas';
import type {
  ReportePanel,
  ReporteSponsor,
  ReporteSponsorPanel,
  ResumenSponsorLista,
} from '@pasitos/dominio';
import { uuidv7 } from 'uuidv7';
import { startApiDePrueba, type ApiDePrueba } from '../../pruebas/api-de-prueba';
import {
  addRol,
  createEventoDePrueba,
  createPersonaConSesion,
  type PersonaDePrueba,
} from '../../pruebas/equipo-de-prueba';
import { readPdf } from './leer-pdf';
import { readZip } from '../../common/archivos/zip';

const INICIO = Date.parse('2026-12-01T13:00:00Z');
const MIN = 60_000;
const at = (minutos: number) => new Date(INICIO + minutos * MIN);

describe('Reporte por sponsor y enlace público (HU-M113, HU-M114)', () => {
  let base: BaseDePrueba;
  let api: ApiDePrueba;
  let dueno: PersonaDePrueba;
  let coorganizador: PersonaDePrueba;
  let financiador: PersonaDePrueba;

  beforeAll(async () => {
    base = await startBaseDePrueba();
    api = await startApiDePrueba(base);
    dueno = await createPersonaConSesion(base, 'Dueña sponsors');
    coorganizador = await createPersonaConSesion(base, 'Coorganizador sponsors');
    financiador = await createPersonaConSesion(base, 'Financiador sponsors');
  }, 180_000);

  afterAll(async () => {
    await api?.close();
    await base?.stop();
  }, 60_000);

  function pedir(
    method: 'GET' | 'POST' | 'PATCH',
    url: string,
    quien: PersonaDePrueba | null,
    body?: object,
  ) {
    return api.app.inject({
      method,
      url: `/api/v1${url}`,
      headers: quien ? { cookie: quien.cookie } : {},
      ...(body ? { payload: body } : {}),
    });
  }

  async function seedEventoConSponsors(tipo = 'real') {
    const evento = await createEventoDePrueba(base, {
      estado: 'cerrado',
      nombre: 'Feria Sponsors',
    });
    await base.sistema.db
      .update(eventos)
      .set({ tipo, cerradoAt: at(8 * 60) })
      .where(eq(eventos.id, evento.eventoId));
    await addRol(base, evento, dueno, 'dueno');
    await addRol(base, evento, coorganizador, 'coorganizador');
    await addRol(base, evento, financiador, 'financiador');

    const standId = uuidv7();
    await base.sistema.db.insert(lugares).values({
      id: standId,
      organizacionId: evento.organizacionId,
      eventoId: evento.eventoId,
      tipo: 'stand',
      nombre: 'Stand Central',
      numeroMapa: 7,
    });

    const sp1 = uuidv7();
    const sp2 = uuidv7();
    const sp3 = uuidv7();
    await base.sistema.db.insert(sponsors).values([
      {
        id: sp1,
        organizacionId: evento.organizacionId,
        eventoId: evento.eventoId,
        nombre: 'Marca Alfa',
        lugarId: standId,
        orden: 1,
      },
      {
        id: sp2,
        organizacionId: evento.organizacionId,
        eventoId: evento.eventoId,
        nombre: 'Marca Beta',
        orden: 2,
      },
      {
        id: sp3,
        organizacionId: evento.organizacionId,
        eventoId: evento.eventoId,
        nombre: 'Marca Gamma',
        orden: 3,
      },
    ]);

    const r1 = uuidv7();
    const r2 = uuidv7();
    const r3 = uuidv7();
    const r4 = uuidv7();
    await base.sistema.db.insert(retos).values([
      {
        id: r1,
        organizacionId: evento.organizacionId,
        eventoId: evento.eventoId,
        numero: 2,
        nombre: 'Selfie Alfa',
        tipo: 'foto',
        puntos: 10,
        topeTotal: 100,
        sponsorId: sp1,
      },
      {
        id: r2,
        organizacionId: evento.organizacionId,
        eventoId: evento.eventoId,
        numero: 3,
        nombre: 'Escaneo Alfa',
        tipo: 'qr',
        puntos: 10,
        topeTotal: 100,
        sponsorId: sp1,
      },
      {
        id: r3,
        organizacionId: evento.organizacionId,
        eventoId: evento.eventoId,
        numero: 4,
        nombre: 'Reto Beta',
        tipo: 'qr',
        puntos: 10,
        topeTotal: 100,
        sponsorId: sp2,
      },
      {
        id: r4,
        organizacionId: evento.organizacionId,
        eventoId: evento.eventoId,
        numero: 5,
        nombre: 'Reto Gamma',
        tipo: 'qr',
        puntos: 10,
        topeTotal: 100,
        sponsorId: sp3,
      },
    ]);

    const premioSp1 = uuidv7();
    await base.sistema.db.insert(premios).values({
      id: premioSp1,
      organizacionId: evento.organizacionId,
      eventoId: evento.eventoId,
      nombre: 'Termo Alfa',
      puntos: 10,
      stockTotal: 10,
      stockEntregado: 2,
      sponsorId: sp1,
    });

    // 32 presentes (no pequeño).
    const personas: string[] = [];
    for (let i = 0; i < 32; i++) {
      const aId = uuidv7();
      personas.push(aId);
      await base.sistema.db.insert(asistentes).values({
        id: aId,
        organizacionId: evento.organizacionId,
        eventoId: evento.eventoId,
        nombre: `Asistente Privado ${i}`,
        estado: 'presente',
        origen: 'lista',
      });
      const movId = uuidv7();
      await base.sistema.db.insert(movimientos).values({
        id: movId,
        organizacionId: evento.organizacionId,
        eventoId: evento.eventoId,
        asistenteId: aId,
        tipo: 'checkin',
        puntos: 5,
        origen: 'equipo',
        createdAt: at(5 + i),
      });
      await base.sistema.db.insert(checkIns).values({
        id: uuidv7(),
        organizacionId: evento.organizacionId,
        eventoId: evento.eventoId,
        asistenteId: aId,
        metodo: 'escaneo_entrada',
        movimientoId: movId,
        createdAt: at(5 + i),
      });
    }

    // 6 personas hacen r1 en hora 14:00 (min 70); personas[0] también hace r2 en hora 15:00 (min 130)
    // -> Marca Alfa tiene 7 participaciones, 6 personas (sin doble conteo), 1 hora con 6 y 1 hora con 1 (<5).
    for (let i = 0; i < 6; i++) {
      await base.sistema.db.insert(movimientos).values({
        id: uuidv7(),
        organizacionId: evento.organizacionId,
        eventoId: evento.eventoId,
        asistenteId: personas[i] ?? '',
        tipo: 'reto',
        retoId: r1,
        puntos: 10,
        origen: 'equipo',
        createdAt: at(70 + i),
      });
    }
    await base.sistema.db.insert(movimientos).values({
      id: uuidv7(),
      organizacionId: evento.organizacionId,
      eventoId: evento.eventoId,
      asistenteId: personas[0] ?? '',
      tipo: 'reto',
      retoId: r2,
      puntos: 10,
      origen: 'equipo',
      createdAt: at(130),
    });

    // Envío de foto aprobado con autorización en r1.
    const archivoFotoId = uuidv7();
    await base.sistema.db.insert(archivos).values({
      id: archivoFotoId,
      organizacionId: evento.organizacionId,
      eventoId: evento.eventoId,
      proposito: 'foto_reto',
      nombreOriginal: 'foto.jpg',
      mime: 'image/webp',
      tamanoBytes: 1024,
      sha256: 'a'.repeat(64),
      estado: 'aprobado',
      variantes: { '800': 'eventos/foto.webp' },
    });
    await base.sistema.db.insert(enviosFoto).values({
      id: uuidv7(),
      organizacionId: evento.organizacionId,
      eventoId: evento.eventoId,
      retoId: r1,
      asistenteId: personas[0] ?? '',
      intento: 1,
      archivoId: archivoFotoId,
      origen: 'camara',
      estado: 'aprobada',
      autorizaUso: true,
      createdAt: at(75),
    });

    // Canje del premio de Marca Alfa.
    const canjeId = uuidv7();
    await base.sistema.db.insert(canjes).values({
      id: canjeId,
      organizacionId: evento.organizacionId,
      eventoId: evento.eventoId,
      asistenteId: personas[0] ?? '',
      tokenHash: Buffer.from(canjeId),
      comprobante: 'C-8801',
      totalPuntos: 20,
      estado: 'confirmado',
      registradoPor: dueno.usuarioId,
      expiraAt: at(92),
      confirmadoAt: at(90),
      createdAt: at(90),
    });
    await base.sistema.db.insert(canjeItems).values({
      id: uuidv7(),
      organizacionId: evento.organizacionId,
      canjeId,
      premioId: premioSp1,
      cantidad: 2,
      puntosUnitarios: 10,
    });

    // Beta (4 personas) y Gamma (2 personas) para probar comparación sin nombrarlos.
    for (let i = 0; i < 4; i++) {
      await base.sistema.db.insert(movimientos).values({
        id: uuidv7(),
        organizacionId: evento.organizacionId,
        eventoId: evento.eventoId,
        asistenteId: personas[10 + i] ?? '',
        tipo: 'reto',
        retoId: r3,
        puntos: 10,
        origen: 'equipo',
        createdAt: at(80),
      });
    }
    for (let i = 0; i < 2; i++) {
      await base.sistema.db.insert(movimientos).values({
        id: uuidv7(),
        organizacionId: evento.organizacionId,
        eventoId: evento.eventoId,
        asistenteId: personas[20 + i] ?? '',
        tipo: 'reto',
        retoId: r4,
        puntos: 10,
        origen: 'equipo',
        createdAt: at(80),
      });
    }

    return { evento, sp1, sp2, sp3 };
  }

  it('HU-M113: lista, detalle sin datos de otros sponsors, PDF de 1 página y ZIP con todos', async () => {
    const { evento, sp1 } = await seedEventoConSponsors();
    const general = (
      await pedir('GET', `/eventos/${evento.eventoId}/reporte`, dueno)
    ).json<ReportePanel>().datos;
    const filaAlfaGeneral = general.participacion.porSponsor.find((s) => s.id === sp1);

    const lista = await pedir('GET', `/eventos/${evento.eventoId}/reporte/sponsors`, financiador);
    expect(lista.statusCode).toBe(200);
    // Los 3 creados + el sponsor del fixture de `createEventoDePrueba`.
    expect(lista.json<ResumenSponsorLista[]>()).toHaveLength(4);

    const detalleRes = await pedir(
      'GET',
      `/eventos/${evento.eventoId}/reporte/sponsors/${sp1}`,
      dueno,
    );
    expect(detalleRes.statusCode).toBe(200);
    const detalle = detalleRes.json<ReporteSponsorPanel>();
    expect(detalle.datos.resumen.participaciones).toBe(filaAlfaGeneral?.participaciones);
    expect(detalle.datos.resumen.personas).toBe(filaAlfaGeneral?.personas);
    expect(detalle.datos.resumen.personas).toBe(6);
    expect(detalle.datos.resumen.participaciones).toBe(7);
    expect(detalle.datos.sponsor.stand).toEqual({ nombre: 'Stand Central', numeroMapa: 7 });
    expect(detalle.datos).not.toHaveProperty('comparacion');
    expect(detalle.datos.sponsor).toMatchObject({ relacion: 'sponsor', etiqueta: null });
    expect(detalle.datos.fotos).toEqual({ enviadas: 1, aprobadas: 1, conAutorizacion: 1 });
    expect(detalle.datos.premios).toEqual([
      { nombre: 'Termo Alfa', entregados: 2, stockTotal: 10 },
    ]);
    // Privacidad: ni otros sponsors ni asistentes ni URLs de fotos.
    expect(detalleRes.body).not.toContain('Marca Beta');
    expect(detalleRes.body).not.toContain('Marca Gamma');
    expect(detalleRes.body).not.toContain('Asistente Privado');
    expect(detalleRes.body).not.toContain('/archivos/');

    // Sponsor de otro evento -> 404.
    expect(
      (await pedir('GET', `/eventos/${evento.eventoId}/reporte/sponsors/${uuidv7()}`, dueno))
        .statusCode,
    ).toBe(404);

    // PDF del sponsor: 1 página, <5 en la hora de 1 persona, sin otros sponsors.
    const pdfRes = await pedir(
      'GET',
      `/eventos/${evento.eventoId}/reporte/sponsors/${sp1}/pdf`,
      dueno,
    );
    expect(pdfRes.statusCode).toBe(200);
    const pdf = readPdf(pdfRes.rawPayload);
    expect(pdf.paginas).toBe(1);
    const lineas = pdf.textos.map((t) => t.texto);
    expect(lineas).toContain('Marca Alfa en Feria Sponsors');
    expect(lineas).toContain('<5');
    expect(lineas.join(' ')).not.toContain('Marca Beta');
    expect(lineas.join(' ')).not.toContain('Marca Gamma');

    // ZIP con los 3 PDFs.
    const zipRes = await pedir(
      'GET',
      `/eventos/${evento.eventoId}/reporte/sponsors/pdf.zip`,
      dueno,
    );
    expect(zipRes.statusCode).toBe(200);
    expect(zipRes.headers['content-type']).toBe('application/zip');
    const entradas = readZip(zipRes.rawPayload);
    expect(entradas).toHaveLength(4);
    expect(entradas.map((e) => e.nombre)).toEqual(
      expect.arrayContaining([
        expect.stringContaining('-marca-alfa.pdf'),
        expect.stringContaining('-marca-beta.pdf'),
        expect.stringContaining('-marca-gamma.pdf'),
      ]),
    );
  });

  it('T-M411: las anuladas son solo de sus retos, y el PDF lleva a su propio reporte', async () => {
    const { evento, sp1 } = await seedEventoConSponsors();
    // Una anulada en un reto de Alfa y otra en uno de Beta. El número lo pone la base.
    const numeros: number[] = [];
    for (const nombre of ['Selfie Alfa', 'Reto Beta']) {
      const [original] = await base.sistema.db
        .select({
          id: movimientos.id,
          asistenteId: movimientos.asistenteId,
          numero: retos.numero,
        })
        .from(movimientos)
        .innerJoin(retos, eq(retos.id, movimientos.retoId))
        .where(and(eq(movimientos.eventoId, evento.eventoId), eq(retos.nombre, nombre)))
        .limit(1);
      if (!original) throw new Error(`Falta el movimiento de ${nombre}`);
      numeros.push(original.numero);
      await base.sistema.db.insert(movimientos).values({
        id: uuidv7(),
        organizacionId: evento.organizacionId,
        eventoId: evento.eventoId,
        asistenteId: original.asistenteId,
        tipo: 'anulacion',
        puntos: -10,
        origen: 'equipo',
        anulaMovimientoId: original.id,
        motivo: 'Error',
        autorId: dueno.usuarioId,
        createdAt: at(140),
      });
    }
    const tx = (operacion: string, letra: string, resultado = 'incluida') => ({
      id: uuidv7(),
      eventoId: evento.eventoId,
      operacion,
      txHash: letra.repeat(64),
      red: 'local',
      resultado,
      comisionEstimadaStroops: 1n,
      recursos: {},
      resueltaAt: at(200),
    });
    await base.sistema.db
      .insert(transaccionesStellar)
      .values([
        tx('deploy', 'a'),
        tx('anchor', 'b'),
        tx('close', 'c', 'fallida'),
        tx('close', 'd'),
      ]);

    const general = await pedir('GET', `/eventos/${evento.eventoId}/reporte`, dueno);
    const stellarGeneral = general.json<ReportePanel>().stellar;
    const [deAlfa, deBeta] = numeros.map((numero) => ({ numero, total: 1 }));
    expect(stellarGeneral.anuladas).toEqual([deAlfa, deBeta]);
    expect(stellarGeneral.creacion).toEqual({
      txHash: 'a'.repeat(64),
      enlace: null,
      fecha: at(200).toISOString(),
    });
    expect(stellarGeneral.cierre?.txHash).toBe('d'.repeat(64));

    const urlSponsor = `/eventos/${evento.eventoId}/reporte/sponsors/${sp1}`;
    const delPanel = (await pedir('GET', urlSponsor, dueno)).json<ReporteSponsorPanel>();
    expect(delPanel.stellar.anuladas).toEqual([deAlfa]);

    // Sin compartir, el PDF no lleva a ningún reporte; compartido, lleva al suyo.
    const readTextoPdf = async () =>
      readPdf((await pedir('GET', `${urlSponsor}/pdf`, dueno)).rawPayload)
        .textos.map((t) => t.texto)
        .join(' ');
    expect(await readTextoPdf()).not.toContain('Este reporte en línea');
    const { enlacePublico } = (await pedir('PATCH', urlSponsor, dueno, { publico: true })).json<{
      enlacePublico: string;
    }>();
    expect(await readTextoPdf()).toContain('Este reporte en línea: ');

    const token = enlacePublico.split('/').at(-1) ?? '';
    const publico = await pedir('GET', `/publico/reportes-sponsor/${token}`, null);
    expect(publico.json<ReporteSponsor>().stellar).toMatchObject({
      anuladas: [deAlfa],
      cierre: { txHash: 'd'.repeat(64) },
    });
  });

  it('HU-M114: compartir con cada sponsor, enlace público aislado, token cruzado 404 y bitácora', async () => {
    const { evento, sp1 } = await seedEventoConSponsors();
    const urlSponsor = `/eventos/${evento.eventoId}/reporte/sponsors/${sp1}`;

    // Solo el dueño puede compartir.
    expect((await pedir('PATCH', urlSponsor, coorganizador, { publico: true })).statusCode).toBe(
      403,
    );
    expect((await pedir('PATCH', urlSponsor, financiador, { publico: true })).statusCode).toBe(403);

    // Dueño crea el enlace del sponsor.
    const compartido = await pedir('PATCH', urlSponsor, dueno, { publico: true });
    expect(compartido.statusCode).toBe(200);
    const { enlacePublico } = compartido.json<{ publico: boolean; enlacePublico: string }>();
    expect(enlacePublico).toMatch(/\/reporte\/sponsor\/[A-Za-z0-9_-]{43}$/);
    const tokenSponsor = enlacePublico.split('/').at(-1) ?? '';

    // Se abre sin sesión, con noindex, sin IDs internos, sin otros sponsors y sin horas <5.
    const pub = await pedir('GET', `/publico/reportes-sponsor/${tokenSponsor}`, null);
    expect(pub.statusCode).toBe(200);
    expect(pub.headers['x-robots-tag']).toBe('noindex');
    expect(pub.headers['cache-control']).toContain('max-age=300');
    expect(pub.body).not.toContain('Marca Beta');
    expect(pub.body).not.toContain('Asistente Privado');
    expect(pub.body).not.toContain(sp1);
    const datosPub = pub.json<ReporteSponsor>().datos;
    expect(datosPub.franjas?.some((f) => f.activos > 0 && f.activos < 5)).toBe(false);

    // Token cruzado: el del sponsor no abre el del evento, ni al revés.
    expect((await pedir('GET', `/publico/reportes/${tokenSponsor}`, null)).statusCode).toBe(404);
    const evComp = await pedir('PATCH', `/eventos/${evento.eventoId}/reporte`, dueno, {
      publico: true,
    });
    const tokenEvento = evComp.json<ReportePanel>().enlacePublico?.split('/').at(-1) ?? '';
    expect((await pedir('GET', `/publico/reportes-sponsor/${tokenEvento}`, null)).statusCode).toBe(
      404,
    );

    // Cambiar el enlace invalida el anterior.
    const cambiado = await pedir('PATCH', urlSponsor, dueno, {
      publico: true,
      cambiarEnlace: true,
    });
    const tokenNuevo = cambiado.json<{ enlacePublico: string }>().enlacePublico.split('/').at(-1);
    expect(tokenNuevo).not.toBe(tokenSponsor);
    expect((await pedir('GET', `/publico/reportes-sponsor/${tokenSponsor}`, null)).statusCode).toBe(
      404,
    );
    expect((await pedir('GET', `/publico/reportes-sponsor/${tokenNuevo}`, null)).statusCode).toBe(
      200,
    );

    // Dejar de compartir -> 404.
    await pedir('PATCH', urlSponsor, dueno, { publico: false });
    expect((await pedir('GET', `/publico/reportes-sponsor/${tokenNuevo}`, null)).statusCode).toBe(
      404,
    );

    // Bitácora.
    const acciones = await base.sistema.db
      .select({ accion: bitacora.accion })
      .from(bitacora)
      .where(eq(bitacora.eventoId, evento.eventoId));
    expect(acciones.map((a) => a.accion)).toEqual(
      expect.arrayContaining([
        'reporte_sponsor.publicar',
        'reporte_sponsor.cambiar_enlace',
        'reporte_sponsor.despublicar',
      ]),
    );

    // Evento demo -> 409 REPORTE_NO_COMPARTIBLE.
    const demo = await seedEventoConSponsors('demo');
    const demoRes = await pedir(
      'PATCH',
      `/eventos/${demo.evento.eventoId}/reporte/sponsors/${demo.sp1}`,
      dueno,
      { publico: true },
    );
    expect(demoRes.statusCode).toBe(409);
    expect(demoRes.json().code).toBe('REPORTE_NO_COMPARTIBLE');
  });
});
