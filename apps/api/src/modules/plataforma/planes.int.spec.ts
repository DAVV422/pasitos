import { and, eq, sql } from 'drizzle-orm';
import {
  bitacora,
  eventoCondiciones,
  eventos,
  organizaciones,
  planes,
  planVersiones,
  retos,
  suscripciones,
  withOrganizacion,
} from '@pasitos/db';
import { startBaseDePrueba, type BaseDePrueba } from '@pasitos/db/pruebas';
import { getDiaBolivia, getUltimoDia } from '@pasitos/dominio';
import { uuidv7 } from 'uuidv7';
import { startApiDePrueba, type ApiDePrueba } from '../../pruebas/api-de-prueba';
import { createPersonaConSesion, type PersonaDePrueba } from '../../pruebas/equipo-de-prueba';
import { CondicionesService } from '../planes/condiciones.service';
import { PilotoService } from './piloto.service';

const DIA = 24 * 60 * 60 * 1000;

/** Planes, suscripciones y el comando de Piloto con PostgreSQL real (M5, etapa 2). Requiere Docker. */
describe('Planes y suscripciones en la consola', () => {
  let base: BaseDePrueba;
  let api: ApiDePrueba;
  let principal: PersonaDePrueba;
  let admin: PersonaDePrueba;
  let soporte: PersonaDePrueba;

  beforeAll(async () => {
    base = await startBaseDePrueba();
    api = await startApiDePrueba(base);
    const ahora = api.reloj.now();
    principal = await createPersonaConSesion(base, 'Persona Principal', ahora, {
      rolPlataforma: 'superadmin',
    });
    admin = await createPersonaConSesion(base, 'Persona Admin', ahora, { rolPlataforma: 'admin' });
    soporte = await createPersonaConSesion(base, 'Persona Soporte', ahora, {
      rolPlataforma: 'soporte',
    });
  }, 180_000);

  afterAll(async () => {
    await api?.close();
    await base?.stop();
  });

  async function pedir(
    method: 'GET' | 'POST' | 'PATCH' | 'PUT',
    url: string,
    quien: PersonaDePrueba,
    body?: object,
  ) {
    const respuesta = await api.app.inject({
      method,
      url: `/api/v1/plataforma${url}`,
      headers: { cookie: quien.cookie },
      ...(body ? { payload: body } : {}),
    });
    return {
      status: respuesta.statusCode,
      cuerpo: respuesta.body ? respuesta.json() : null,
    };
  }

  async function getPlan(codigo: string) {
    const { cuerpo } = await pedir('GET', '/planes', soporte);
    return cuerpo.items.find((p: { codigo: string }) => p.codigo === codigo);
  }

  async function createOrganizacion(nombre: string, esDemo = false): Promise<string> {
    const id = uuidv7();
    await base.sistema.db
      .insert(organizaciones)
      .values({ id, nombre, slug: `org-${id}`, esDemo, createdAt: api.reloj.now() });
    return id;
  }

  async function assign(organizacionId: string, codigo = 'programa', datos: object = {}) {
    const plan = await getPlan(codigo);
    return pedir('POST', `/organizaciones/${organizacionId}/suscripciones`, admin, {
      planVersionId: plan.vigente.id,
      opcion: plan.vigente.opciones[0].codigo,
      ...datos,
    });
  }

  const listDe = async (organizacionId: string) =>
    (await pedir('GET', `/organizaciones/${organizacionId}/suscripciones`, soporte)).cuerpo;

  async function createEvento(
    organizacionId: string,
    datos: Partial<typeof eventos.$inferInsert> = {},
  ): Promise<typeof eventos.$inferSelect> {
    const id = uuidv7();
    const inicioAt = datos.inicioAt ?? new Date(api.reloj.now().getTime() + DIA);
    const [evento] = await base.sistema.db
      .insert(eventos)
      .values({
        id,
        organizacionId,
        slug: `evento-${id}`,
        nombre: 'Evento',
        finAt: new Date(inicioAt.getTime() + 8 * 3_600_000),
        ...datos,
        inicioAt,
      })
      .returning();
    if (!evento) throw new Error('Sin evento');
    return evento;
  }

  describe('planes (HU-M504)', () => {
    const condiciones = {
      eventos: { cantidad: 2, ventana: 'vigencia' },
      borradores: 0,
      duracionMaximaHoras: 48,
      asistentesPorEvento: null,
      colaboradoresPorEvento: 4,
      pantallasPorEvento: 4,
      mesasPorEvento: 0,
      retosPorEvento: null,
      correosPorEvento: null,
      modulos: ['reportes_sponsor'],
      cortesias: 0,
    };
    const semestral = {
      codigo: 'semestral',
      nombre: 'Semestral',
      unidad: 'meses',
      cantidad: 6,
      prueba: false,
      precioBob: '1,5',
      precioUsd: null,
    };

    it('se crea en borrador, se publica y recién ahí se ofrece; cambiarlo crea otra versión', async () => {
      const { status, cuerpo } = await pedir('POST', '/planes', principal, {
        nombre: 'Feria de verano',
        condiciones,
        opciones: [
          semestral,
          { ...semestral, codigo: 'diez-dias', nombre: 'Diez días', unidad: 'dias', cantidad: 10 },
        ],
      });
      expect(status).toBe(201);
      const antes = (await pedir('GET', `/planes/${cuerpo.id}`, soporte)).cuerpo;
      expect(antes.codigo).toBe('feria-de-verano');
      expect(antes.versiones).toMatchObject([
        // 0 y sin límite se guardan distinto.
        {
          numero: 1,
          estado: 'borrador',
          condiciones: { borradores: 0, asistentesPorEvento: null },
        },
      ]);
      expect(antes.versiones[0].opciones[0].precioBob).toBe('1.50');
      const organizacionId = await createOrganizacion('Compra antes de tiempo');
      const pronto = await pedir('POST', `/organizaciones/${organizacionId}/suscripciones`, admin, {
        planVersionId: antes.versiones[0].id,
        opcion: 'semestral',
      });
      expect(pronto.cuerpo.code).toBe('PLAN_NO_DISPONIBLE');

      await pedir('POST', `/planes/${cuerpo.id}/publicar`, principal);
      const v1 = antes.versiones[0].id;
      const asignada = await pedir(
        'POST',
        `/organizaciones/${organizacionId}/suscripciones`,
        admin,
        { planVersionId: v1, opcion: 'semestral' },
      );
      expect(asignada.status).toBe(201);
      const suya = (await listDe(organizacionId)).items[0];
      expect(getUltimoDia(new Date(suya.finAt))).toBe('2027-05-14');

      await pedir('PUT', `/planes/${cuerpo.id}/borrador`, principal, {
        condiciones: { ...condiciones, colaboradoresPorEvento: 9 },
        opciones: [semestral],
      });
      // Dos publicaciones a la vez: una publica y la otra no encuentra cambios.
      const dos = await Promise.all([
        pedir('POST', `/planes/${cuerpo.id}/publicar`, principal),
        pedir('POST', `/planes/${cuerpo.id}/publicar`, principal),
      ]);
      expect(dos.map((d) => d.status).sort()).toEqual([200, 409]);
      const despues = (await pedir('GET', `/planes/${cuerpo.id}`, soporte)).cuerpo;
      expect(
        despues.versiones.map((v: { numero: number; estado: string; organizaciones: number }) => [
          v.numero,
          v.estado,
          v.organizaciones,
        ]),
      ).toEqual([
        [2, 'vigente', 0],
        [1, 'retirada', 1],
      ]);
      // Publicar no cambió la suscripción.
      expect((await listDe(organizacionId)).items[0]).toMatchObject({
        version: { numero: 1 },
        condiciones: { colaboradoresPorEvento: 4 },
      });
    });

    it('publicar sin cambios se rechaza, y más de 168 horas también', async () => {
      const plan = await getPlan('comunidad');
      const { condiciones: actuales, opciones } = plan.vigente;
      await pedir('PUT', `/planes/${plan.id}/borrador`, principal, {
        condiciones: actuales,
        opciones,
      });
      const igual = await pedir('POST', `/planes/${plan.id}/publicar`, principal);
      expect(igual.cuerpo.code).toBe('PLAN_SIN_CAMBIOS');
      const larga = await pedir('PUT', `/planes/${plan.id}/borrador`, principal, {
        condiciones: { ...actuales, duracionMaximaHoras: 169 },
        opciones,
      });
      expect(larga.cuerpo.code).toBe('VALIDACION');
    });

    it('archivado no se asigna más, y quien lo tiene lo conserva', async () => {
      const plan = await getPlan('prueba');
      const organizacionId = await createOrganizacion('Con prueba');
      expect((await assign(organizacionId, 'prueba')).status).toBe(201);
      await pedir('PATCH', `/planes/${plan.id}`, principal, { estado: 'archivado' });
      const otra = await createOrganizacion('Llega tarde');
      expect((await assign(otra, 'prueba')).cuerpo.code).toBe('PLAN_NO_DISPONIBLE');
      const lista = await listDe(organizacionId);
      expect(lista).toMatchObject({
        tuvoPrueba: true,
        items: [{ estado: 'activa', esPrueba: true }],
      });
      await pedir('PATCH', `/planes/${plan.id}`, principal, { estado: 'activo' });
      const acciones = await base.sistema.db
        .select({ accion: bitacora.accion })
        .from(bitacora)
        .where(eq(bitacora.objetoId, plan.id))
        .orderBy(bitacora.id);
      expect(acciones.map((a) => a.accion)).toEqual(['plan.archive', 'plan.unarchive']);
    });

    it('un administrador ve los planes y no los edita', async () => {
      const plan = await getPlan('comunidad');
      expect((await pedir('GET', `/planes/${plan.id}`, admin)).status).toBe(200);
      for (const [metodo, url] of [
        ['POST', '/planes'],
        ['PATCH', `/planes/${plan.id}`],
        ['PUT', `/planes/${plan.id}/borrador`],
        ['POST', `/planes/${plan.id}/publicar`],
      ] as const) {
        expect((await pedir(metodo, url, admin, {})).cuerpo.code).toBe('SIN_PERMISO');
      }
    });
  });

  describe('suscripciones (HU-M505)', () => {
    it('una organización nueva nace con su suscripción, o no nace', async () => {
      const datos = {
        nombre: 'Organización nueva',
        duenoEmail: 'nueva@example.com',
        duenoNombre: 'Dueña Nueva',
      };
      const sin = await pedir('POST', '/organizaciones', admin, datos);
      expect(sin.cuerpo.code).toBe('VALIDACION');
      const mala = await pedir('POST', '/organizaciones', admin, {
        ...datos,
        suscripcion: { planVersionId: uuidv7(), opcion: 'mensual' },
      });
      expect(mala.cuerpo.code).toBe('PLAN_NO_DISPONIBLE');
      const cuantas = () =>
        base.sistema.db.$count(organizaciones, eq(organizaciones.nombre, datos.nombre));
      expect(await cuantas()).toBe(0);
      const plan = await getPlan('programa');
      const creada = await pedir('POST', '/organizaciones', admin, {
        ...datos,
        suscripcion: { planVersionId: plan.vigente.id, opcion: 'mensual' },
      });
      expect(creada.status).toBe(201);
      expect((await listDe(creada.cuerpo.id)).items).toMatchObject([
        { estado: 'activa', plan: { nombre: 'Programa' }, opcion: { codigo: 'mensual' } },
      ]);
    });

    it('guarda solo lo que difiere del plan, pide el motivo y no cambia a los demás', async () => {
      const a = await createOrganizacion('Con ajustes');
      const b = await createOrganizacion('Sin ajustes');
      const ajustes = { asistentesPorEvento: 800, mesasPorEvento: 5 };
      const sinMotivo = await assign(a, 'programa', { ajustes });
      expect(sinMotivo.cuerpo).toMatchObject({ code: 'VALIDACION', errors: [{ field: 'motivo' }] });
      await assign(a, 'programa', { ajustes, motivo: 'Congreso más grande' });
      await assign(b);
      expect((await listDe(a)).items[0]).toMatchObject({
        ajustes: { asistentesPorEvento: 800 },
        condiciones: { asistentesPorEvento: 800 },
      });
      expect((await listDe(a)).items[0].ajustes).not.toHaveProperty('mesasPorEvento');
      expect((await listDe(b)).items[0]).toMatchObject({
        ajustes: {},
        condiciones: { asistentesPorEvento: 500 },
      });
    });

    it('hasta una fecha exacta, incluida; la demo y las fechas pasadas se rechazan', async () => {
      const id = await createOrganizacion('Fecha exacta');
      await assign(id, 'programa', { opcion: null, hasta: '2027-03-20' });
      const [suya] = (await listDe(id)).items;
      expect(suya).toMatchObject({ finAt: '2027-03-21T04:00:00.000Z', opcion: null });
      const demo = await createOrganizacion('Demo de prueba', true);
      expect((await assign(demo)).cuerpo.code).toBe('VALIDACION');
      const otra = await createOrganizacion('En el pasado');
      for (const datos of [{ inicio: '2026-11-14' }, { opcion: null, hasta: '2026-11-14' }]) {
        expect((await assign(otra, 'programa', datos)).cuerpo.code).toBe('VALIDACION');
      }
    });

    it('renovar antes de vencer sigue sin huecos; vencida, empieza ahora', async () => {
      const id = await createOrganizacion('Renueva');
      const plan = await getPlan('programa');
      const mensual = { planVersionId: plan.vigente.id, opcion: 'mensual' };
      const primera = (await assign(id)).cuerpo.id;
      // Dos administradores a la vez: solo una renovación.
      const dos = await Promise.all([
        pedir('POST', `/suscripciones/${primera}/renovar`, admin, mensual),
        pedir('POST', `/suscripciones/${primera}/renovar`, principal, mensual),
      ]);
      expect(dos.map((d) => d.status).sort()).toEqual([201, 409]);
      expect(dos.find((d) => d.status === 409)?.cuerpo.code).toBe('SUSCRIPCION_SUPERPUESTA');
      const [renovada, actual] = (await listDe(id)).items;
      expect(renovada).toMatchObject({
        estado: 'programada',
        inicioAt: actual.finAt,
        renuevaA: actual.id,
      });
      // Pasar a anual es un cambio: pide el motivo.
      const anual = await pedir('POST', `/suscripciones/${renovada.id}/renovar`, admin, {
        ...mensual,
        opcion: 'anual',
      });
      expect(anual.cuerpo.errors[0].field).toBe('motivo');

      const vencida = await createOrganizacion('Vencida');
      const vieja = uuidv7();
      const ahora = api.reloj.now();
      await base.sistema.db.insert(suscripciones).values({
        id: vieja,
        organizacionId: vencida,
        planVersionId: plan.vigente.id,
        opcion: 'mensual',
        inicioAt: new Date(ahora.getTime() - 60 * DIA),
        finAt: new Date(ahora.getTime() - 30 * DIA),
      });
      expect((await pedir('POST', `/suscripciones/${vieja}/renovar`, admin, mensual)).status).toBe(
        201,
      );
      expect((await listDe(vencida)).items[0].inicioAt).toBe(ahora.toISOString());
    });

    it('al renovar vale la versión que ya tenía, aunque esté retirada; al asignar, no', async () => {
      const plan = await getPlan('programa');
      const id = await createOrganizacion('Versión vieja');
      const otra = await createOrganizacion('Versión nueva');
      const suscripcionId = (await assign(id)).cuerpo.id;
      await pedir('PUT', `/planes/${plan.id}/borrador`, principal, {
        condiciones: { ...plan.vigente.condiciones, mesasPorEvento: 6 },
        opciones: plan.vigente.opciones,
      });
      await pedir('POST', `/planes/${plan.id}/publicar`, principal);
      const vieja = { planVersionId: plan.vigente.id, opcion: 'mensual' };
      expect((await assign(otra, 'programa', vieja)).cuerpo.code).toBe('PLAN_NO_DISPONIBLE');
      const renovada = await pedir('POST', `/suscripciones/${suscripcionId}/renovar`, admin, vieja);
      expect(renovada.status).toBe(201);
      expect((await listDe(id)).items[0].version.numero).toBe(1);
    });

    it('cambiar de plan termina la actual, cancela la renovación y empieza otra', async () => {
      const id = await createOrganizacion('Cambia de plan');
      const programa = await getPlan('programa');
      const comunidad = await getPlan('comunidad');
      const primera = (await assign(id)).cuerpo.id;
      await pedir('POST', `/suscripciones/${primera}/renovar`, admin, {
        planVersionId: programa.vigente.id,
        opcion: 'mensual',
      });
      api.reloj.advance(60_000);
      const nueva = await pedir('POST', `/suscripciones/${primera}/cambiar-plan`, admin, {
        planVersionId: comunidad.vigente.id,
        opcion: 'mensual',
        motivo: 'Bajó de tamaño',
      });
      expect(nueva.status).toBe(201);
      const { items } = await listDe(id);
      expect(
        items
          .map((s: { plan: { nombre: string }; estado: string }) => `${s.plan.nombre} ${s.estado}`)
          .sort(),
      ).toEqual(['Comunidad activa', 'Programa cancelada', 'Programa vencida']);
    });

    it('suspender y reactivar conserva el fin; suspendida no se renueva', async () => {
      const id = await createOrganizacion('Suspendida');
      const suya = (await assign(id)).cuerpo.id;
      const antes = (await listDe(id)).items[0].finAt;
      const motivo = 'Falta el pago';
      await pedir('POST', `/suscripciones/${suya}/suspender`, admin, { motivo });
      expect((await listDe(id)).items[0].estado).toBe('suspendida');
      const plan = await getPlan('programa');
      const renovar = await pedir('POST', `/suscripciones/${suya}/renovar`, admin, {
        planVersionId: plan.vigente.id,
        opcion: 'mensual',
      });
      expect(renovar.cuerpo.code).toBe('SUSCRIPCION_ESTADO_NO_PERMITIDO');
      await pedir('POST', `/suscripciones/${suya}/reactivar`, admin, { motivo });
      expect((await listDe(id)).items[0]).toMatchObject({ estado: 'activa', finAt: antes });
    });

    it('cancelar pide el nombre y deja decidir sobre la renovación', async () => {
      const plan = await getPlan('programa');
      for (const cancelarRenovacion of [false, true]) {
        const nombre = `Cancela ${String(cancelarRenovacion)}`;
        const id = await createOrganizacion(nombre);
        const suya = (await assign(id)).cuerpo.id;
        await pedir('POST', `/suscripciones/${suya}/renovar`, admin, {
          planVersionId: plan.vigente.id,
          opcion: 'mensual',
        });
        const datos = { motivo: 'Ya no sigue', cancelarRenovacion };
        const url = `/suscripciones/${suya}/cancelar`;
        const mal = await pedir('POST', url, admin, { ...datos, confirmacion: 'otra' });
        expect(mal.cuerpo.errors[0].field).toBe('confirmacion');
        expect((await pedir('POST', url, admin, { ...datos, confirmacion: nombre })).status).toBe(
          204,
        );
        expect((await listDe(id)).items.map((s: { estado: string }) => s.estado)).toEqual([
          cancelarRenovacion ? 'cancelada' : 'programada',
          'cancelada',
        ]);
      }
    });

    it('las fechas: acortar al pasado vence ahora, y alargar no pisa la renovación', async () => {
      const id = await createOrganizacion('Cambia fechas');
      const plan = await getPlan('programa');
      const suya = (await assign(id)).cuerpo.id;
      await pedir('POST', `/suscripciones/${suya}/renovar`, admin, {
        planVersionId: plan.vigente.id,
        opcion: 'mensual',
      });
      const motivo = 'Lo acordamos';
      const larga = await pedir('PATCH', `/suscripciones/${suya}`, admin, {
        hasta: '2026-12-31',
        motivo,
      });
      expect(larga.cuerpo.code).toBe('SUSCRIPCION_SUPERPUESTA');
      const inicio = await pedir('PATCH', `/suscripciones/${suya}`, admin, {
        inicio: '2026-12-01',
        motivo,
      });
      expect(inicio.cuerpo.errors[0].field).toBe('inicio');
      api.reloj.advance(60_000);
      const corta = await pedir('PATCH', `/suscripciones/${suya}`, admin, {
        hasta: '2026-11-01',
        motivo,
      });
      expect(corta.status).toBe(204);
      const vencida = (await listDe(id)).items[1];
      expect(vencida).toMatchObject({
        estado: 'vencida',
        finAt: api.reloj.now().toISOString(),
        opcion: null,
      });
      const [fila] = await base.sistema.db
        .select()
        .from(bitacora)
        .where(and(eq(bitacora.objetoId, suya), eq(bitacora.accion, 'suscripcion.update')));
      expect(fila).toMatchObject({
        organizacionId: null,
        objetoNombre: 'Cambia fechas',
        despues: { hasta: getDiaBolivia(api.reloj.now()), motivo },
      });
    });

    it('bajar por debajo de lo usado se permite y se avisa', async () => {
      const id = await createOrganizacion('Se pasa');
      const suya = (await assign(id)).cuerpo.id;
      const evento = await createEvento(id, { nombre: 'Borrador grande' });
      await base.sistema.db.insert(retos).values(
        [1, 2].map((n) => ({
          id: uuidv7(),
          organizacionId: id,
          eventoId: evento.id,
          nombre: `Reto ${String(n)}`,
          puntos: 5,
          topeTotal: 10,
        })),
      );
      expect((await listDe(id)).excesos).toEqual([]);
      const datos = { ajustes: { retosPorEvento: 1, borradores: 0 }, motivo: 'Pidió menos' };
      expect((await pedir('PATCH', `/suscripciones/${suya}`, admin, datos)).status).toBe(204);
      expect((await listDe(id)).excesos).toEqual([
        { condicion: 'borradores', evento: null, actual: 1, maximo: 0 },
        {
          condicion: 'retosPorEvento',
          evento: { id: evento.id, nombre: 'Borrador grande' },
          actual: 2,
          maximo: 1,
        },
      ]);
    });

    it('la lista muestra primero las que no tienen, con el mismo estado que la ficha', async () => {
      const sin = await createOrganizacion('AAA sin suscripción');
      const { cuerpo } = await pedir('GET', '/suscripciones?limit=100', soporte);
      expect(cuerpo.items[0].suscripcion).toBeNull();
      const nombres = cuerpo.items.map((i: { organizacion: { nombre: string } }) => {
        return i.organizacion.nombre;
      });
      expect(nombres).not.toContain('Demo de prueba');
      for (const { organizacion, suscripcion } of cuerpo.items) {
        if (!suscripcion) continue;
        const ficha = (await listDe(organizacion.id)).items.find(
          (s: { id: string }) => s.id === suscripcion.id,
        );
        expect([organizacion.nombre, suscripcion.estado]).toEqual([
          organizacion.nombre,
          ficha.estado,
        ]);
      }
      const filtradas = await pedir('GET', '/suscripciones?estado=sin_suscripcion', soporte);
      expect(
        filtradas.cuerpo.items.some((i: { organizacion: { id: string } }) => {
          return i.organizacion.id === sin;
        }),
      ).toBe(true);
      const primera = await pedir('GET', '/suscripciones?limit=1', soporte);
      expect(primera.cuerpo.pagination.nextCursor).toBe('1');
    });

    it('soporte ve todo y no cambia nada', async () => {
      const id = uuidv7();
      for (const [metodo, url] of [
        ['POST', `/organizaciones/${id}/suscripciones`],
        ['PATCH', `/suscripciones/${id}`],
        ...['renovar', 'cambiar-plan', 'suspender', 'reactivar', 'cancelar'].map(
          (accion) => ['POST', `/suscripciones/${id}/${accion}`] as const,
        ),
      ] as const) {
        expect((await pedir(metodo, url, soporte, {})).cuerpo.code).toBe('SIN_PERMISO');
      }
    });
  });

  describe('condiciones del evento al publicar (T-M501 §6)', () => {
    const servicio = new CondicionesService();
    const publicar = (evento: typeof eventos.$inferSelect) =>
      withOrganizacion(base.app.db, evento.organizacionId, (tx) =>
        servicio.consumeEvento(tx, evento, api.reloj.now()),
      );
    const getFila = async (eventoId: string) => {
      const [fila] = await base.sistema.db
        .select()
        .from(eventoCondiciones)
        .where(eq(eventoCondiciones.eventoId, eventoId));
      return fila;
    };

    it('copia las condiciones, cuenta en su mes, no rechaza el exceso y se mueve con el inicio', async () => {
      const id = await createOrganizacion('Publica');
      await assign(id, 'programa', { opcion: 'anual' });
      const a = await createEvento(id);
      const b = await createEvento(id);
      await publicar(a);
      await publicar(b);
      const [suya] = (await listDe(id)).items;
      expect(suya.uso).toMatchObject([{ usados: 2, maximo: 1 }]);
      expect((await getFila(a.id))?.condiciones).toMatchObject({ asistentesPorEvento: 500 });

      const enEnero = new Date('2027-01-20T14:00:00Z');
      await withOrganizacion(base.app.db, id, (tx) =>
        servicio.moveConsumo(tx, { ...b, estado: 'publicado' }, enEnero),
      );
      const { uso } = (await listDe(id)).items[0];
      expect(uso.map((u: { desde: string; usados: number }) => [u.desde, u.usados])).toEqual([
        [suya.inicioAt, 1],
        ['2027-01-15T04:00:00.000Z', 1],
      ]);
      // Cambiar el plan después no cambia lo publicado.
      await pedir('PATCH', `/suscripciones/${suya.id}`, admin, {
        ajustes: { asistentesPorEvento: 50 },
        motivo: 'Pidió menos',
      });
      expect((await getFila(a.id))?.condiciones).toMatchObject({ asistentesPorEvento: 500 });
    });

    it('sin suscripción que lo cubra, o si no es real, publica sin guardar nada', async () => {
      const id = await createOrganizacion('Sin cubrir');
      const evento = await createEvento(id);
      await publicar(evento);
      expect(await getFila(evento.id)).toBeUndefined();
      await assign(id);
      const prueba = await createEvento(id, { tipo: 'prueba' });
      await publicar(prueba);
      expect(await getFila(prueba.id)).toBeUndefined();
      // El inicio ya pasó, pero se publica hoy, con la suscripción activa.
      const empezado = await createEvento(id, {
        inicioAt: new Date(api.reloj.now().getTime() - 3_600_000),
      });
      await publicar(empezado);
      expect(await getFila(empezado.id)).toBeDefined();
    });
  });
});

describe('El comando asignar-piloto (T-M502)', () => {
  let base: BaseDePrueba;
  const alta = new Date('2026-11-10T12:00:00Z');

  beforeAll(async () => {
    base = await startBaseDePrueba();
  }, 180_000);

  afterAll(async () => {
    await base?.stop();
  });

  async function createOrganizacion(nombre: string, esDemo = false) {
    const id = uuidv7();
    await base.sistema.db
      .insert(organizaciones)
      .values({ id, nombre, slug: `org-${id}`, esDemo, createdAt: alta });
    return id;
  }
  async function createEvento(
    organizacionId: string,
    estado: string,
    finAt: string,
    tipo = 'real',
  ) {
    const id = uuidv7();
    await base.sistema.db.insert(eventos).values({
      id,
      organizacionId,
      slug: `evento-${id}`,
      nombre: `Evento ${estado}`,
      estado,
      tipo,
      inicioAt: new Date('2026-11-20T12:00:00Z'),
      finAt: new Date(finAt),
    });
    return id;
  }

  it('simula, frena lo que quedaría sin cubrir, aplica una vez y se puede repetir', async () => {
    const { db } = base.sistema;
    const piloto = new PilotoService(db);
    const id = await createOrganizacion('Del piloto');
    const demo = await createOrganizacion('Demo', true);
    await createEvento(demo, 'en_curso', '2027-11-20T12:00:00Z', 'demo');
    const cerrado = await createEvento(id, 'cerrado', '2026-11-20T20:00:00Z');
    const enCurso = await createEvento(id, 'en_curso', '2027-03-05T20:00:00Z');
    await createEvento(id, 'borrador', '2027-06-01T20:00:00Z');
    await createEvento(id, 'cerrado', '2026-11-20T20:00:00Z', 'prueba');

    const frenado = await piloto.assign('2027-02-28', false);
    expect(frenado.problemas).toHaveLength(1);
    expect(frenado).toMatchObject({ sinSuscripcion: 1, eventosConCondiciones: 2 });
    const simulado = await piloto.assign('2027-03-31', true);
    expect(simulado).toMatchObject({
      organizaciones: ['Del piloto'],
      problemas: [],
      abiertos: [{ nombre: 'Evento en_curso' }],
      borradores: [{ nombre: 'Evento borrador' }],
    });
    expect(await db.$count(suscripciones)).toBe(0);

    const [antes] = await db.select().from(eventos).where(eq(eventos.id, enCurso));
    expect(await piloto.assign('2027-03-31', false)).toMatchObject({ sinSuscripcion: 0 });
    expect(await piloto.assign('2027-03-31', false)).toMatchObject({
      organizaciones: [],
      eventosConCondiciones: 0,
      problemas: [],
      sinSuscripcion: 0,
    });
    expect(await db.select().from(suscripciones)).toMatchObject([
      { organizacionId: id, inicioAt: alta, finAt: new Date('2027-04-01T04:00:00Z') },
    ]);
    const filas = await db.select().from(eventoCondiciones);
    expect(filas.map((f) => f.eventoId).sort()).toEqual([cerrado, enCurso].sort());
    expect(filas[0]?.condiciones).toMatchObject({
      asistentesPorEvento: null,
      modulos: ['estadisticas_avanzadas', 'reportes_sponsor', 'comparar_eventos'],
    });
    // El evento en curso no cambia.
    const [despues] = await db.select().from(eventos).where(eq(eventos.id, enCurso));
    expect(despues).toEqual(antes);
  });

  it('una fecha ya pasada deja la suscripción vencida, sin fallar ni cerrar nada', async () => {
    const id = await createOrganizacion('Tarde');
    const cerrado = await createEvento(id, 'cerrado', '2026-11-20T20:00:00Z');
    const resultado = await new PilotoService(base.sistema.db).assign('2026-12-01', false);
    expect(resultado).toMatchObject({ problemas: [], sinSuscripcion: 0 });
    const [evento] = await base.sistema.db.select().from(eventos).where(eq(eventos.id, cerrado));
    expect(evento?.estado).toBe('cerrado');
  });

  it('si ya tiene otro plan y eventos sin condiciones, no aplica nada', async () => {
    const { db } = base.sistema;
    const id = await createOrganizacion('Fuera de orden');
    await createEvento(id, 'cerrado', '2026-11-20T20:00:00Z');
    const [version] = await db
      .select({ id: planVersiones.id })
      .from(planVersiones)
      .innerJoin(planes, eq(planes.id, planVersiones.planId))
      .where(eq(planes.codigo, 'programa'));
    await db.insert(suscripciones).values({
      id: uuidv7(),
      organizacionId: id,
      planVersionId: version?.id ?? '',
      inicioAt: alta,
      finAt: sql`now() + interval '1 year'`,
    });
    const pendiente = await createOrganizacion('Espera');
    const resultado = await new PilotoService(db).assign('2027-02-28', false);
    expect(resultado.problemas[0]).toContain('Fuera de orden');
    expect(await db.$count(suscripciones, eq(suscripciones.organizacionId, pendiente))).toBe(0);
  });
});
