import { and, eq } from 'drizzle-orm';
import { bitacora, eventos, outbox } from '@pasitos/db';
import { startBaseDePrueba, type BaseDePrueba } from '@pasitos/db/pruebas';
import { startApiDePrueba, type ApiDePrueba } from '../../pruebas/api-de-prueba';
import {
  addRol,
  createEventoDePrueba,
  createPersonaConSesion,
  type EventoDePrueba,
  type PersonaDePrueba,
} from '../../pruebas/equipo-de-prueba';

/** Información y contenido del evento con PostgreSQL real (HU-206). Requiere Docker. */
describe('Información del evento (HU-206)', () => {
  let base: BaseDePrueba;
  let api: ApiDePrueba;
  let evento: EventoDePrueba;
  let dueno: PersonaDePrueba;
  let financiador: PersonaDePrueba;

  beforeAll(async () => {
    base = await startBaseDePrueba();
    api = await startApiDePrueba(base);
    evento = await createEventoDePrueba(base);
    dueno = await createPersonaConSesion(base, 'Dueña');
    await addRol(base, evento, dueno, 'dueno');
    financiador = await createPersonaConSesion(base, 'Financiador');
    await addRol(base, evento, financiador, 'financiador');
  }, 180_000);

  afterAll(async () => {
    await api?.close();
    await base?.stop();
  });

  function pedir(
    method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE',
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

  it('edita los datos generales; la bitácora guarda solo lo que cambió', async () => {
    const respuesta = await pedir('PATCH', `/eventos/${evento.eventoId}`, dueno, {
      descripcion: 'Un encuentro para la comunidad.',
      nombrePuntos: 'pasos',
      wifi: 'Red: Evento · Clave: hola1234',
      seccionesPublicas: ['descripcion', 'agenda'],
    });
    expect(respuesta.statusCode).toBe(200);
    expect(respuesta.json()).toMatchObject({
      descripcion: 'Un encuentro para la comunidad.',
      nombrePuntos: 'pasos',
      seccionesPublicas: ['descripcion', 'agenda'],
    });
    const [fila] = await base.sistema.db
      .select()
      .from(bitacora)
      .where(and(eq(bitacora.eventoId, evento.eventoId), eq(bitacora.accion, 'evento.update')));
    expect(Object.keys(fila?.despues as object).sort()).toEqual([
      'descripcion',
      'nombrePuntos',
      'seccionesPublicas',
      'wifi',
    ]);
    expect(
      await base.sistema.db.$count(
        outbox,
        and(eq(outbox.eventoId, evento.eventoId), eq(outbox.tipo, 'evento.contenido_actualizado')),
      ),
    ).toBeGreaterThan(0);
  });

  it('el wifi no se puede marcar como público, ni desde el API', async () => {
    const respuesta = await pedir('PATCH', `/eventos/${evento.eventoId}`, dueno, {
      seccionesPublicas: ['descripcion', 'wifi'],
    });
    expect(respuesta.json().code).toBe('VALIDACION');
  });

  it('el slug solo cambia en borrador y privado; publicado, el inicio no va al pasado', async () => {
    expect(
      (await pedir('PATCH', `/eventos/${evento.eventoId}`, dueno, { slug: 'nuevo-enlace' })).json()
        .slug,
    ).toBe('nuevo-enlace');
    await base.sistema.db
      .update(eventos)
      .set({ estado: 'publicado' })
      .where(eq(eventos.id, evento.eventoId));
    const slug = await pedir('PATCH', `/eventos/${evento.eventoId}`, dueno, {
      slug: 'otro-enlace',
    });
    expect(slug.json()).toMatchObject({ code: 'VALIDACION', errors: [{ field: 'slug' }] });
    const pasado = await pedir('PATCH', `/eventos/${evento.eventoId}`, dueno, {
      inicioAt: '2026-11-14T10:00:00Z',
      finAt: '2026-11-14T18:00:00Z',
    });
    expect(pasado.json()).toMatchObject({ code: 'VALIDACION', errors: [{ field: 'inicioAt' }] });
    await base.sistema.db
      .update(eventos)
      .set({ estado: 'borrador' })
      .where(eq(eventos.id, evento.eventoId));
  });

  it('una imagen que no es del evento o del propósito no se acepta', async () => {
    const respuesta = await pedir('PATCH', `/eventos/${evento.eventoId}`, dueno, {
      logoArchivoId: '01900000-0000-7000-8000-000000000001',
    });
    expect(respuesta.json()).toMatchObject({
      code: 'VALIDACION',
      errors: [{ field: 'logoArchivoId' }],
    });
  });

  it('lugares: crear, número del plano único y no se borra si se usa (con quién lo usa)', async () => {
    const sala = await pedir('POST', `/eventos/${evento.eventoId}/lugares`, dueno, {
      tipo: 'sala',
      nombre: 'Auditorio',
      numeroMapa: 3,
    });
    expect(sala.statusCode).toBe(201);
    const repetido = await pedir('POST', `/eventos/${evento.eventoId}/lugares`, dueno, {
      tipo: 'stand',
      nombre: 'Stand B',
      numeroMapa: 3,
    });
    expect(repetido.json()).toMatchObject({
      code: 'VALIDACION',
      errors: [{ field: 'numeroMapa' }],
    });

    await pedir('POST', `/eventos/${evento.eventoId}/actividades`, dueno, {
      titulo: 'Taller en el auditorio',
      inicioAt: '2026-12-01T14:00:00Z',
      finAt: '2026-12-01T15:00:00Z',
      lugarId: sala.json().id,
    });
    const borrar = await pedir('DELETE', `/lugares/${sala.json().id}`, dueno);
    expect(borrar.statusCode).toBe(409);
    expect(borrar.json()).toMatchObject({
      code: 'LUGAR_EN_USO',
      meta: { usadoPor: [{ tipo: 'actividad', nombre: 'Taller en el auditorio' }] },
    });
  });

  it('mapa (HU-414): marcar un lugar en el plano, moverlo y quitarlo; las dos coordenadas o ninguna', async () => {
    const stand = await pedir('POST', `/eventos/${evento.eventoId}/lugares`, dueno, {
      tipo: 'stand',
      nombre: 'Stand del mapa',
    });
    expect(stand.json()).toMatchObject({ mapaX: null, mapaY: null });
    const id = stand.json().id as string;

    const marcado = await pedir('PATCH', `/lugares/${id}`, dueno, { mapaX: 0.25, mapaY: 0.75 });
    expect(marcado.statusCode).toBe(200);
    expect(marcado.json()).toMatchObject({ mapaX: 0.25, mapaY: 0.75 });

    const sinY = await pedir('PATCH', `/lugares/${id}`, dueno, { mapaX: 0.5, mapaY: null });
    expect(sinY.json()).toMatchObject({ code: 'VALIDACION', errors: [{ field: 'mapaX' }] });
    const afuera = await pedir('PATCH', `/lugares/${id}`, dueno, { mapaX: 1.5, mapaY: 0.5 });
    expect(afuera.statusCode).toBe(400);

    // Editar otro campo no borra la marca.
    const editado = await pedir('PATCH', `/lugares/${id}`, dueno, { nombre: 'Stand del mapa 2' });
    expect(editado.json()).toMatchObject({ mapaX: 0.25, mapaY: 0.75 });

    const quitado = await pedir('PATCH', `/lugares/${id}`, dueno, { mapaX: null, mapaY: null });
    expect(quitado.json()).toMatchObject({ mapaX: null, mapaY: null });
    expect(
      (await pedir('PATCH', `/lugares/${id}`, financiador, { mapaX: 0.1, mapaY: 0.1 })).statusCode,
    ).toBe(403);
  });

  it('una actividad fuera de las fechas del evento se rechaza con el campo marcado', async () => {
    const fuera = await pedir('POST', `/eventos/${evento.eventoId}/actividades`, dueno, {
      titulo: 'Fuera de fecha',
      inicioAt: '2027-01-01T10:00:00Z',
      finAt: '2027-01-01T11:00:00Z',
    });
    expect(fuera.json()).toMatchObject({ code: 'VALIDACION', errors: [{ field: 'inicioAt' }] });
  });

  it('la hora de fin de una actividad es opcional; si va, después del inicio', async () => {
    const sinFin = await pedir('POST', `/eventos/${evento.eventoId}/actividades`, dueno, {
      titulo: 'Pausa para el café',
      inicioAt: '2026-12-01T16:00:00Z',
      finAt: null,
      descripcion: 'Café y galletas en el patio.',
    });
    expect(sinFin.statusCode).toBe(201);
    expect(sinFin.json()).toMatchObject({
      finAt: null,
      descripcion: 'Café y galletas en el patio.',
    });

    const conFin = await pedir('PATCH', `/actividades/${sinFin.json().id}`, dueno, {
      finAt: '2026-12-01T16:30:00Z',
    });
    expect(conFin.statusCode).toBe(200);
    const alReves = await pedir('PATCH', `/actividades/${sinFin.json().id}`, dueno, {
      finAt: '2026-12-01T15:00:00Z',
    });
    expect(alReves.json()).toMatchObject({ code: 'VALIDACION', errors: [{ field: 'finAt' }] });
    const quitado = await pedir('PATCH', `/actividades/${sinFin.json().id}`, dueno, {
      finAt: null,
    });
    expect(quitado.json()).toMatchObject({ finAt: null });
  });

  it('sponsors: el enlace solo https; editar deja antes → después', async () => {
    const malo = await pedir('POST', `/eventos/${evento.eventoId}/sponsors`, dueno, {
      nombre: 'Banco',
      enlace: 'http://banco.example.com',
    });
    expect(malo.json()).toMatchObject({ code: 'VALIDACION', errors: [{ field: 'enlace' }] });
    const bien = await pedir('POST', `/eventos/${evento.eventoId}/sponsors`, dueno, {
      nombre: 'Banco',
      enlace: 'https://banco.example.com',
    });
    const editado = await pedir('PATCH', `/sponsors/${bien.json().id}`, dueno, {
      nombre: 'Banco Ejemplo',
    });
    expect(editado.json()).toMatchObject({
      nombre: 'Banco Ejemplo',
      enlace: 'https://banco.example.com',
    });
    const [fila] = await base.sistema.db
      .select()
      .from(bitacora)
      .where(and(eq(bitacora.objetoId, bien.json().id), eq(bitacora.accion, 'sponsor.update')));
    expect(fila).toMatchObject({
      antes: { nombre: 'Banco' },
      despues: { nombre: 'Banco Ejemplo' },
    });
  });

  it('organizaciones: sin decir nada es sponsor; la relación y la etiqueta se validan (HU-M422)', async () => {
    const ruta = `/eventos/${evento.eventoId}/sponsors`;
    const marca = await pedir('POST', ruta, dueno, { nombre: 'Marca de siempre' });
    expect(marca.json()).toMatchObject({ relacion: 'sponsor', etiqueta: null });
    const sede = await pedir('POST', ruta, dueno, {
      nombre: 'Universidad Ejemplo',
      relacion: 'apoyo',
      etiqueta: 'Sede del evento',
    });
    expect(sede.json()).toMatchObject({ relacion: 'apoyo', etiqueta: 'Sede del evento' });
    // Editar otro campo no le cambia la relación.
    const editada = await pedir('PATCH', `/sponsors/${sede.json().id}`, dueno, {
      descripcion: 'Presta el auditorio.',
    });
    expect(editada.json()).toMatchObject({ relacion: 'apoyo', etiqueta: 'Sede del evento' });
    const rara = await pedir('POST', ruta, dueno, { nombre: 'Otra', relacion: 'sede' });
    expect(rara.json()).toMatchObject({ code: 'VALIDACION', errors: [{ field: 'relacion' }] });
    const larga = await pedir('POST', ruta, dueno, { nombre: 'Otra', etiqueta: 'a'.repeat(41) });
    expect(larga.json()).toMatchObject({ code: 'VALIDACION', errors: [{ field: 'etiqueta' }] });
  });

  it('reordenar las preguntas guarda el orden nuevo de todas', async () => {
    const primera = (
      await pedir('POST', `/eventos/${evento.eventoId}/preguntas`, dueno, {
        pregunta: '¿Hay wifi?',
        respuesta: 'Sí.',
      })
    ).json();
    const lista = (await pedir('GET', `/eventos/${evento.eventoId}/preguntas`, dueno)).json().items;
    const ids = lista.map((p: { id: string }) => p.id).reverse();
    const reordenada = await pedir('PUT', `/eventos/${evento.eventoId}/preguntas/orden`, dueno, {
      ids,
    });
    expect(reordenada.json().items.map((p: { id: string }) => p.id)).toEqual(ids);
    expect(reordenada.json().items[0].id).toBe(primera.id);
    const incompleta = await pedir('PUT', `/eventos/${evento.eventoId}/preguntas/orden`, dueno, {
      ids: [ids[0]],
    });
    expect(incompleta.json().code).toBe('VALIDACION');
  });

  it('el financiador lee el contenido y no lo edita; con el evento cerrado, nadie edita', async () => {
    expect(
      (await pedir('GET', `/eventos/${evento.eventoId}/lugares`, financiador)).statusCode,
    ).toBe(200);
    expect(
      (
        await pedir('POST', `/eventos/${evento.eventoId}/lugares`, financiador, {
          tipo: 'sala',
          nombre: 'No',
        })
      ).json().code,
    ).toBe('SIN_PERMISO');
    await base.sistema.db
      .update(eventos)
      .set({ estado: 'cerrado' })
      .where(eq(eventos.id, evento.eventoId));
    expect(
      (
        await pedir('POST', `/eventos/${evento.eventoId}/lugares`, dueno, {
          tipo: 'sala',
          nombre: 'Tarde',
        })
      ).json().code,
    ).toBe('EVENTO_CERRADO');
    await base.sistema.db
      .update(eventos)
      .set({ estado: 'borrador' })
      .where(eq(eventos.id, evento.eventoId));
  });
});
