import { randomBytes } from 'node:crypto';
import { eq } from 'drizzle-orm';
import {
  alertas,
  archivos,
  asistentes,
  bitacora,
  canjeItems,
  canjes,
  checkIns,
  enviosFoto,
  eventos,
  miembrosEvento,
  movimientos,
  premios,
  retos,
  sponsors,
} from '@pasitos/db';
import { startBaseDePrueba, type BaseDePrueba } from '@pasitos/db/pruebas';
import type { DatosComparativo, DatosOperacion, ResumenSponsorLista } from '@pasitos/dominio';
import { uuidv7 } from 'uuidv7';
import { startApiDePrueba, type ApiDePrueba } from '../../pruebas/api-de-prueba';
import {
  addRol,
  createEventoDePrueba,
  createPersonaConSesion,
  type PersonaDePrueba,
} from '../../pruebas/equipo-de-prueba';

const INICIO = Date.parse('2026-12-01T13:00:00Z');
const MIN = 60_000;
const at = (minutos: number) => new Date(INICIO + minutos * MIN);

describe('Etapa 6: Financiador de sponsor (HU-M115), Operación (HU-M110) y Comparativo (HU-M111)', () => {
  let base: BaseDePrueba;
  let api: ApiDePrueba;
  let dueno: PersonaDePrueba;
  let coorganizador: PersonaDePrueba;
  let financiadorGeneral: PersonaDePrueba;
  let financiadorSponsor: PersonaDePrueba;

  beforeAll(async () => {
    base = await startBaseDePrueba();
    api = await startApiDePrueba(base);
    dueno = await createPersonaConSesion(base, 'Dueña etapa 6');
    coorganizador = await createPersonaConSesion(base, 'Coorganizador etapa 6');
    financiadorGeneral = await createPersonaConSesion(base, 'Financiador general');
    financiadorSponsor = await createPersonaConSesion(base, 'Financiador sponsor');
  }, 180_000);

  afterAll(async () => {
    await api?.close();
    await base?.stop();
  }, 60_000);

  function pedir(
    method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
    url: string,
    quien: PersonaDePrueba,
    body?: object,
  ) {
    return api.app.inject({
      method,
      url: `/api/v1${url}`,
      headers: { cookie: quien.cookie },
      ...(body ? { payload: body } : {}),
    });
  }

  async function seedEventoCerrado(opciones: {
    organizacionId?: string;
    nombre: string;
    inicioOffsetDias?: number;
    sponsorNombre?: string;
    incluirFinanciadorGeneral?: boolean;
  }) {
    const evento = await createEventoDePrueba(base, {
      ...(opciones.organizacionId ? { organizacionId: opciones.organizacionId } : {}),
      estado: 'cerrado',
      nombre: opciones.nombre,
    });
    const baseMs = INICIO + (opciones.inicioOffsetDias ?? 0) * 24 * 60 * MIN;
    await base.sistema.db
      .update(eventos)
      .set({
        inicioAt: new Date(baseMs),
        finAt: new Date(baseMs + 8 * 60 * MIN),
        cerradoAt: new Date(baseMs + 8 * 60 * MIN),
      })
      .where(eq(eventos.id, evento.eventoId));

    if (!opciones.organizacionId) {
      await addRol(base, evento, dueno, 'dueno');
    }
    await addRol(base, evento, coorganizador, 'coorganizador');
    if (opciones.incluirFinanciadorGeneral ?? true) {
      await addRol(base, evento, financiadorGeneral, 'financiador');
    }

    const spA = uuidv7();
    const spB = uuidv7();
    await base.sistema.db.insert(sponsors).values([
      {
        id: spA,
        organizacionId: evento.organizacionId,
        eventoId: evento.eventoId,
        nombre: opciones.sponsorNombre ?? 'Marca Comun',
        orden: 1,
      },
      {
        id: spB,
        organizacionId: evento.organizacionId,
        eventoId: evento.eventoId,
        nombre: 'Marca Dos',
        orden: 2,
      },
    ]);

    const retoAgotado = uuidv7();
    const retoCero = uuidv7();
    await base.sistema.db.insert(retos).values([
      {
        id: retoAgotado,
        organizacionId: evento.organizacionId,
        eventoId: evento.eventoId,
        nombre: 'Reto Limitado',
        tipo: 'qr',
        puntos: 50,
        topeTotal: 2,
        sponsorId: spA,
        estado: 'activo',
      },
      {
        id: retoCero,
        organizacionId: evento.organizacionId,
        eventoId: evento.eventoId,
        nombre: 'Reto Sin Uso',
        tipo: 'qr',
        puntos: 20,
        topeTotal: 10,
        sponsorId: spB,
        estado: 'activo',
      },
    ]);

    const premioA = uuidv7();
    await base.sistema.db.insert(premios).values({
      id: premioA,
      organizacionId: evento.organizacionId,
      eventoId: evento.eventoId,
      nombre: 'Polera Oficial',
      puntos: 50,
      stockTotal: 2,
      stockReservado: 1,
      sponsorId: spA,
      estado: 'activo',
    });

    const a1 = uuidv7();
    const a2 = uuidv7();
    await base.sistema.db.insert(asistentes).values([
      {
        id: a1,
        organizacionId: evento.organizacionId,
        eventoId: evento.eventoId,
        nombre: 'Persona Secreta Uno',
        estado: 'presente',
        origen: 'lista',
      },
      {
        id: a2,
        organizacionId: evento.organizacionId,
        eventoId: evento.eventoId,
        nombre: 'Persona Secreta Dos',
        estado: 'presente',
        origen: 'puerta',
        registradoPor: dueno.usuarioId,
      },
    ]);

    const mCheck1 = uuidv7();
    const mCheck2 = uuidv7();
    const mReto1 = uuidv7();
    const mReto2 = uuidv7();
    const mAjuste = uuidv7();
    const mAnulCheck = uuidv7();
    await base.sistema.db.insert(movimientos).values([
      {
        id: mCheck1,
        organizacionId: evento.organizacionId,
        eventoId: evento.eventoId,
        asistenteId: a1,
        tipo: 'checkin',
        puntos: 10,
        origen: 'equipo',
        createdAt: new Date(baseMs + 10 * MIN),
      },
      {
        id: mCheck2,
        organizacionId: evento.organizacionId,
        eventoId: evento.eventoId,
        asistenteId: a2,
        tipo: 'checkin',
        puntos: 10,
        origen: 'equipo',
        createdAt: new Date(baseMs + 15 * MIN),
      },
      {
        id: mReto1,
        organizacionId: evento.organizacionId,
        eventoId: evento.eventoId,
        asistenteId: a1,
        tipo: 'reto',
        retoId: retoAgotado,
        puntos: 50,
        origen: 'asistente',
        createdAt: new Date(baseMs + 30 * MIN),
      },
      {
        id: mReto2,
        organizacionId: evento.organizacionId,
        eventoId: evento.eventoId,
        asistenteId: a2,
        tipo: 'reto',
        retoId: retoAgotado,
        puntos: 50,
        origen: 'asistente',
        createdAt: new Date(baseMs + 45 * MIN),
      },
      {
        id: mAjuste,
        organizacionId: evento.organizacionId,
        eventoId: evento.eventoId,
        asistenteId: a1,
        tipo: 'ajuste',
        puntos: 15,
        origen: 'equipo',
        autorId: dueno.usuarioId,
        motivo: 'error_sistema',
        createdAt: new Date(baseMs + 50 * MIN),
      },
      {
        id: mAnulCheck,
        organizacionId: evento.organizacionId,
        eventoId: evento.eventoId,
        asistenteId: a2,
        tipo: 'anulacion',
        puntos: -10,
        origen: 'equipo',
        autorId: dueno.usuarioId,
        motivo: 'duplicado',
        anulaMovimientoId: mCheck2,
        createdAt: new Date(baseMs + 55 * MIN),
      },
    ]);

    await base.sistema.db.insert(checkIns).values([
      {
        id: uuidv7(),
        organizacionId: evento.organizacionId,
        eventoId: evento.eventoId,
        asistenteId: a1,
        metodo: 'escaneo_entrada',
        registradorId: dueno.usuarioId,
        movimientoId: mCheck1,
        createdAt: new Date(baseMs + 10 * MIN),
      },
      {
        id: uuidv7(),
        organizacionId: evento.organizacionId,
        eventoId: evento.eventoId,
        asistenteId: a2,
        metodo: 'registro_puerta',
        registradorId: dueno.usuarioId,
        movimientoId: mCheck2,
        anuladoAt: new Date(baseMs + 55 * MIN),
        anuladoPor: dueno.usuarioId,
        motivoAnulacion: 'Se equivocó de persona en la fila',
        movimientoAnulacionId: mAnulCheck,
        createdAt: new Date(baseMs + 15 * MIN),
      },
    ]);

    const canjeOk = uuidv7();
    const canjeAnulado = uuidv7();
    await base.sistema.db.insert(canjes).values([
      {
        id: canjeOk,
        organizacionId: evento.organizacionId,
        eventoId: evento.eventoId,
        asistenteId: a1,
        tokenHash: randomBytes(32),
        comprobante: 'C-1001',
        totalPuntos: 100,
        estado: 'confirmado',
        expiraAt: new Date(baseMs + 120 * MIN),
        confirmadoAt: new Date(baseMs + 60 * MIN),
        registradoPor: dueno.usuarioId,
        createdAt: new Date(baseMs + 58 * MIN),
      },
      {
        id: canjeAnulado,
        organizacionId: evento.organizacionId,
        eventoId: evento.eventoId,
        asistenteId: a2,
        tokenHash: randomBytes(32),
        comprobante: 'C-1002',
        totalPuntos: 50,
        estado: 'anulado',
        expiraAt: new Date(baseMs + 120 * MIN),
        anuladoAt: new Date(baseMs + 70 * MIN),
        anuladoPor: dueno.usuarioId,
        motivoAnulacion: 'Stock defectuoso',
        registradoPor: dueno.usuarioId,
        createdAt: new Date(baseMs + 65 * MIN),
      },
    ]);
    await base.sistema.db.insert(canjeItems).values([
      {
        id: uuidv7(),
        organizacionId: evento.organizacionId,
        canjeId: canjeOk,
        premioId: premioA,
        cantidad: 2,
        puntosUnitarios: 50,
      },
      {
        id: uuidv7(),
        organizacionId: evento.organizacionId,
        canjeId: canjeAnulado,
        premioId: premioA,
        cantidad: 1,
        puntosUnitarios: 50,
      },
    ]);

    const arch1 = uuidv7();
    const arch2 = uuidv7();
    await base.sistema.db.insert(archivos).values([
      {
        id: arch1,
        organizacionId: evento.organizacionId,
        eventoId: evento.eventoId,
        proposito: 'foto_reto',
        nombreOriginal: 'foto-1.jpg',
        estado: 'aprobado',
        mime: 'image/jpeg',
        tamanoBytes: 1024,
        sha256: randomBytes(32).toString('hex'),
        variantes: {},
      },
      {
        id: arch2,
        organizacionId: evento.organizacionId,
        eventoId: evento.eventoId,
        proposito: 'foto_reto',
        nombreOriginal: 'foto-2.jpg',
        estado: 'aprobado',
        mime: 'image/jpeg',
        tamanoBytes: 1024,
        sha256: randomBytes(32).toString('hex'),
        variantes: {},
      },
    ]);
    await base.sistema.db.insert(enviosFoto).values([
      {
        id: uuidv7(),
        organizacionId: evento.organizacionId,
        eventoId: evento.eventoId,
        retoId: retoAgotado,
        asistenteId: a1,
        intento: 1,
        archivoId: arch1,
        origen: 'camara',
        estado: 'aprobada',
        revisadaPor: dueno.usuarioId,
        revisadaAt: new Date(baseMs + 32 * MIN),
        createdAt: new Date(baseMs + 30 * MIN),
      },
      {
        id: uuidv7(),
        organizacionId: evento.organizacionId,
        eventoId: evento.eventoId,
        retoId: retoAgotado,
        asistenteId: a2,
        intento: 1,
        archivoId: arch2,
        origen: 'camara',
        estado: 'rechazada',
        motivoRechazo: 'borrosa',
        revisadaPor: dueno.usuarioId,
        revisadaAt: new Date(baseMs + 34 * MIN),
        createdAt: new Date(baseMs + 30 * MIN),
      },
    ]);

    await base.sistema.db.insert(alertas).values({
      id: uuidv7(),
      organizacionId: evento.organizacionId,
      eventoId: evento.eventoId,
      tipo: 'A1',
      prioridad: 'alta',
      estado: 'resuelta',
      resolucion: 'falso_positivo',
      datos: { secreto: 'NUNCA_DEBE_SALIR' },
    });

    return { evento, spA, spB };
  }

  it('HU-M115: financiador limitado a un sponsor solo ve su sponsor y no borra sponsor en uso', async () => {
    const { evento, spA, spB } = await seedEventoCerrado({ nombre: 'Feria HU-M115' });

    // Asignar financiadorSponsor a spA directamente en miembros_evento.
    await base.sistema.db.insert(miembrosEvento).values({
      id: uuidv7(),
      organizacionId: evento.organizacionId,
      eventoId: evento.eventoId,
      usuarioId: financiadorSponsor.usuarioId,
      emailInvitado: 'fin-sponsor@example.com',
      rol: 'financiador',
      sponsorId: spA,
      estado: 'activo',
      aceptadoAt: at(0),
    });

    // Permitido: evento, sponsors (contenido), lista de reportes sponsor (filtrada a 1), su propio reporte y PDF.
    const evRes = await pedir('GET', `/eventos/${evento.eventoId}`, financiadorSponsor);
    expect(evRes.statusCode).toBe(200);
    expect(evRes.json().miSponsorAlcance).toBe(spA);

    const listaRes = await pedir(
      'GET',
      `/eventos/${evento.eventoId}/reporte/sponsors`,
      financiadorSponsor,
    );
    expect(listaRes.statusCode).toBe(200);
    const lista = listaRes.json() as ResumenSponsorLista[];
    expect(lista).toHaveLength(1);
    expect(lista[0]?.id).toBe(spA);

    const propioRes = await pedir(
      'GET',
      `/eventos/${evento.eventoId}/reporte/sponsors/${spA}`,
      financiadorSponsor,
    );
    expect(propioRes.statusCode).toBe(200);

    const propioPdf = await pedir(
      'GET',
      `/eventos/${evento.eventoId}/reporte/sponsors/${spA}/pdf`,
      financiadorSponsor,
    );
    expect(propioPdf.statusCode).toBe(200);

    // Otro sponsor → 404 NO_ENCONTRADO.
    const otroRes = await pedir(
      'GET',
      `/eventos/${evento.eventoId}/reporte/sponsors/${spB}`,
      financiadorSponsor,
    );
    expect(otroRes.statusCode).toBe(404);
    expect(otroRes.json().code).toBe('NO_ENCONTRADO');

    // Rutas no marcadas → 403 SIN_PERMISO.
    expect(
      (await pedir('GET', `/eventos/${evento.eventoId}/reporte`, financiadorSponsor)).statusCode,
    ).toBe(403);
    expect(
      (
        await pedir(
          'GET',
          `/eventos/${evento.eventoId}/reporte/sponsors/pdf.zip`,
          financiadorSponsor,
        )
      ).statusCode,
    ).toBe(403);
    expect(
      (await pedir('GET', `/eventos/${evento.eventoId}/en-vivo`, financiadorSponsor)).statusCode,
    ).toBe(403);

    // Equipo en evento abierto: invitar, editar, y bloquear borrado de sponsor en uso.
    const abierto = await createEventoDePrueba(base, {
      organizacionId: evento.organizacionId,
      estado: 'borrador',
      nombre: 'Feria Equipo Sponsor',
    });
    const spAbierto = uuidv7();
    await base.sistema.db.insert(sponsors).values({
      id: spAbierto,
      organizacionId: abierto.organizacionId,
      eventoId: abierto.eventoId,
      nombre: 'Marca Exclusiva',
      orden: 1,
    });

    // No permite sponsorId si el rol no es financiador.
    const invMalo = await pedir('POST', `/eventos/${abierto.eventoId}/miembros`, dueno, {
      email: 'reg-malo@example.com',
      rol: 'registrador',
      sponsorId: spAbierto,
    });
    expect(invMalo.statusCode).toBe(400);

    // Invitar financiador con sponsorId.
    const invOk = await pedir('POST', `/eventos/${abierto.eventoId}/miembros`, dueno, {
      email: 'fin-sp@example.com',
      rol: 'financiador',
      sponsorId: spAbierto,
    });
    expect(invOk.statusCode).toBe(201);
    const miembroId = invOk.json().id as string;

    // No se puede borrar el sponsor mientras tenga financiador asignado.
    const borrarBloqueado = await pedir('DELETE', `/sponsors/${spAbierto}`, dueno);
    expect(borrarBloqueado.statusCode).toBe(409);
    expect(borrarBloqueado.json().code).toBe('RECURSO_EN_USO');

    // Al cambiar de rol, se limpia sponsorId y ya se puede borrar el sponsor.
    const cambiarRol = await pedir('PATCH', `/miembros/${miembroId}`, dueno, {
      rol: 'registrador',
    });
    expect(cambiarRol.statusCode).toBe(204);
    const borrarOk = await pedir('DELETE', `/sponsors/${spAbierto}`, dueno);
    expect(borrarOk.statusCode).toBe(204);
  });

  it('HU-M110: reporte de operación (JSON + CSV), privacidad y permisos D/C vs F', async () => {
    const { evento } = await seedEventoCerrado({ nombre: 'Feria Operación' });

    const resD = await pedir('GET', `/eventos/${evento.eventoId}/reporte/operacion`, dueno);
    expect(resD.statusCode).toBe(200);
    const op = resD.json() as DatosOperacion;

    expect(op.puerta.checkInsAnulados).toBe(1);
    expect(op.puerta.motivosAnulacion[0]?.motivo).toBe('Se equivocó de persona en la fila');
    expect(op.ajustes.porCategoria).toContainEqual({
      categoria: 'error_sistema',
      cantidad: 1,
      puntos: 15,
    });
    expect(op.ajustes.anulacionesPorTipo).toContainEqual({ tipo: 'checkin', total: 1 });
    expect(op.retos.agotados).toHaveLength(1);
    expect(op.retos.agotados[0]?.nombre).toBe('Reto Limitado');
    expect(op.retos.sinParticipaciones.map((r) => r.nombre)).toContain('Reto Sin Uso');
    expect(Array.isArray(op.retos.conAnulados)).toBe(true);
    expect(op.premios.inventario[0]).toMatchObject({
      nombre: 'Polera Oficial',
      stockTotal: 2,
      entregado: 2,
      anulado: 1,
      reservado: 1,
    });
    expect(op.premios.inventario[0]?.agotadoAt).not.toBeNull();
    expect(op.premios.canjesAnulados).toBe(1);
    expect(op.fotos.enviadas).toBeGreaterThanOrEqual(2);
    expect(op.fotos.aprobadas).toBe(1);
    expect(op.fotos.rechazadasPorMotivo).toContainEqual({ motivo: 'borrosa', total: 1 });
    expect(op.fotos.tiempoRevisionSeg).toEqual({ mediana: 180, maximo: 240 });
    expect(op.alertas).toContainEqual({
      tipo: 'A1',
      prioridad: 'alta',
      estado: 'resuelta',
      resolucion: 'falso_positivo',
      total: 1,
    });

    // Privacidad: nunca nombres de asistentes ni `alertas.datos`.
    const textoJson = JSON.stringify(op);
    expect(textoJson).not.toContain('Persona Secreta');
    expect(textoJson).not.toContain('NUNCA_DEBE_SALIR');

    // Coorganizador también accede; financiador general recibe 403.
    expect(
      (await pedir('GET', `/eventos/${evento.eventoId}/reporte/operacion`, coorganizador))
        .statusCode,
    ).toBe(200);
    expect(
      (await pedir('GET', `/eventos/${evento.eventoId}/reporte/operacion`, financiadorGeneral))
        .statusCode,
    ).toBe(403);

    // CSV: UTF-8 BOM, sin motivos de texto libre, deja bitácora.
    const csvRes = await pedir('GET', `/eventos/${evento.eventoId}/reporte/operacion/csv`, dueno);
    expect(csvRes.statusCode).toBe(200);
    expect(csvRes.body.startsWith('\uFEFF')).toBe(true);
    expect(csvRes.body).toContain('check_ins_anulados');
    expect(csvRes.body).not.toContain('Se equivocó de persona en la fila');
    expect(csvRes.body).not.toContain('Stock defectuoso');

    const logs = await base.sistema.db
      .select({ accion: bitacora.accion, despues: bitacora.despues })
      .from(bitacora)
      .where(eq(bitacora.eventoId, evento.eventoId));
    expect(logs.some((l) => l.accion === 'reporte.descargar')).toBe(true);

    // Evento abierto → 409 REPORTE_NO_DISPONIBLE.
    const abierto = await createEventoDePrueba(base, {
      organizacionId: evento.organizacionId,
      estado: 'en_curso',
      nombre: 'Feria Abierta',
    });
    const resAbierto = await pedir('GET', `/eventos/${abierto.eventoId}/reporte/operacion`, dueno);
    expect(resAbierto.statusCode).toBe(409);
    expect(resAbierto.json().code).toBe('REPORTE_NO_DISPONIBLE');
  });

  it('HU-M111: comparativo entre eventos cerrados, validaciones y permisos', async () => {
    const { evento: e1 } = await seedEventoCerrado({
      nombre: 'Edición 1',
      inicioOffsetDias: 0,
      sponsorNombre: 'Marca Comun',
      incluirFinanciadorGeneral: true,
    });
    const { evento: e2 } = await seedEventoCerrado({
      organizacionId: e1.organizacionId,
      nombre: 'Edición 2',
      inicioOffsetDias: 30,
      sponsorNombre: 'Marca Comun',
      incluirFinanciadorGeneral: false,
    });

    const ok = await pedir(
      'GET',
      `/reportes/comparar?eventos=${e2.eventoId},${e1.eventoId}`,
      dueno,
    );
    expect(ok.statusCode).toBe(200);
    const comp = ok.json() as DatosComparativo;
    // Ordenados cronológicamente (Edición 1 antes que Edición 2).
    expect(comp.eventos.map((e) => e.nombre)).toEqual(['Edición 1', 'Edición 2']);
    expect(comp.sponsors.map((s) => s.nombre)).toContain('Marca Comun');

    // Validación: 1 evento o repetidos → 400.
    expect(
      (await pedir('GET', `/reportes/comparar?eventos=${e1.eventoId}`, dueno)).statusCode,
    ).toBe(400);
    expect(
      (await pedir('GET', `/reportes/comparar?eventos=${e1.eventoId},${e1.eventoId}`, dueno))
        .statusCode,
    ).toBe(400);

    // Financiador que no tiene acceso al segundo evento → 403 SIN_PERMISO.
    expect(
      (
        await pedir(
          'GET',
          `/reportes/comparar?eventos=${e1.eventoId},${e2.eventoId}`,
          financiadorGeneral,
        )
      ).statusCode,
    ).toBe(403);

    // Evento abierto incluido → 409 REPORTE_NO_DISPONIBLE.
    const abierto = await createEventoDePrueba(base, {
      organizacionId: e1.organizacionId,
      estado: 'en_curso',
      nombre: 'Edición Abierta',
    });
    const resAbierto = await pedir(
      'GET',
      `/reportes/comparar?eventos=${e1.eventoId},${abierto.eventoId}`,
      dueno,
    );
    expect(resAbierto.statusCode).toBe(409);
    expect(resAbierto.json().code).toBe('REPORTE_NO_DISPONIBLE');
  });
});
