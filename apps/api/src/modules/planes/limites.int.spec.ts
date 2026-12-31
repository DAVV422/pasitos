import { and, eq, sql } from 'drizzle-orm';
import {
  asistentes,
  bitacora,
  enviosCorreo,
  eventoCondiciones,
  eventos,
  mensajesContacto,
  organizaciones,
  outbox,
  pantallas,
  planes,
  planVersiones,
  retos,
  suscripciones,
  usuarios,
  withOrganizacion,
} from '@pasitos/db';
import { startBaseDePrueba, type BaseDePrueba } from '@pasitos/db/pruebas';
import type { AjustesCondiciones } from '@pasitos/dominio';
import { uuidv7 } from 'uuidv7';
import { startApiDePrueba, type ApiDePrueba } from '../../pruebas/api-de-prueba';
import {
  addRol,
  createEventoDePrueba,
  createPersonaConSesion,
  type EventoDePrueba,
  type PersonaDePrueba,
} from '../../pruebas/equipo-de-prueba';
import { SuscripcionesService } from '../plataforma/suscripciones.service';

const HORA = 3_600_000;
/** Las 00:00 de Bolivia. */
const dia = (texto: string) => new Date(`${texto}T04:00:00Z`);

/** Los límites de la suscripción con PostgreSQL real (M5, etapa 3). Requiere Docker. */
describe('Límites según la suscripción', () => {
  let base: BaseDePrueba;
  let api: ApiDePrueba;
  let dueno: PersonaDePrueba;
  let coorganizador: PersonaDePrueba;

  beforeAll(async () => {
    base = await startBaseDePrueba();
    api = await startApiDePrueba(base); // Hoy es 15/11/2026, 11:00 de Bolivia.
    dueno = await createPersonaConSesion(base, 'Dueña');
    coorganizador = await createPersonaConSesion(base, 'Coorganizador');
  }, 180_000);

  afterAll(async () => {
    await api?.close();
    await base?.stop();
  });

  async function pedir(
    method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
    url: string,
    body?: object,
    quien = dueno,
  ) {
    const respuesta = await api.app.inject({
      method,
      url: `/api/v1${url}`,
      headers: { cookie: quien.cookie },
      ...(body ? { payload: body } : {}),
    });
    return {
      status: respuesta.statusCode,
      cuerpo: respuesta.body ? respuesta.json() : null,
      texto: respuesta.body,
    };
  }

  async function createOrganizacion(nombre = 'Comunidad'): Promise<string> {
    const id = uuidv7();
    await base.sistema.db.insert(organizaciones).values({ id, nombre, slug: `org-${id}` });
    await base.sistema.db.execute(sql`
      insert into miembros_organizacion (id, organizacion_id, usuario_id, rol)
      values (${uuidv7()}, ${id}, ${dueno.usuarioId}, 'dueno')`);
    return id;
  }

  async function addPlan(
    organizacionId: string,
    codigo: string,
    desde: string,
    hasta: string,
    datos: { ajustes?: AjustesCondiciones; estado?: string } = {},
  ): Promise<string> {
    const [version] = await base.sistema.db
      .select({ id: planVersiones.id })
      .from(planVersiones)
      .innerJoin(planes, eq(planes.id, planVersiones.planId))
      .where(and(eq(planes.codigo, codigo), eq(planVersiones.estado, 'vigente')));
    const id = uuidv7();
    await base.sistema.db.insert(suscripciones).values({
      id,
      organizacionId,
      planVersionId: version?.id ?? '',
      inicioAt: dia(desde),
      finAt: dia(hasta),
      ajustes: datos.ajustes ?? {},
      estado: datos.estado ?? 'vigente',
    });
    return id;
  }

  /** Un borrador listo para publicar: con un reto que no pide pantalla. */
  async function createBorrador(
    organizacionId: string,
    inicioAt: Date,
    datos: Partial<typeof eventos.$inferInsert> = {},
  ): Promise<string> {
    const id = uuidv7();
    await base.sistema.db.insert(eventos).values({
      id,
      organizacionId,
      slug: `evento-${id}`,
      nombre: 'Encuentro',
      inicioAt,
      finAt: new Date(inicioAt.getTime() + 8 * HORA),
      ...datos,
    });
    await base.sistema.db.insert(retos).values({
      id: uuidv7(),
      organizacionId,
      eventoId: id,
      nombre: 'Participar',
      tipo: 'otorgado',
      puntos: 10,
      topeTotal: 100,
    });
    return id;
  }

  const publicar = (id: string, quien = dueno) =>
    pedir('POST', `/eventos/${id}/publicar`, undefined, quien);
  const mover = (id: string, inicio: Date, horas = 8) =>
    pedir('PATCH', `/eventos/${id}`, {
      inicioAt: inicio.toISOString(),
      finAt: new Date(inicio.getTime() + horas * HORA).toISOString(),
    });
  const getConsumo = async (eventoId: string) =>
    (
      await base.sistema.db
        .select()
        .from(eventoCondiciones)
        .where(eq(eventoCondiciones.eventoId, eventoId))
    )[0];

  describe('crear borradores', () => {
    it('sin plan no se crean, y con Comunidad, uno a la vez y de hasta 24 horas', async () => {
      const org = await createOrganizacion();
      const crear = (horas = 8) =>
        pedir('POST', `/organizaciones/${org}/eventos`, {
          nombre: 'Encuentro nuevo',
          inicioAt: '2026-12-05T14:00:00Z',
          finAt: new Date(Date.parse('2026-12-05T14:00:00Z') + horas * HORA).toISOString(),
        });
      expect((await crear()).cuerpo.code).toBe('SUSCRIPCION_REQUERIDA');
      await addPlan(org, 'comunidad', '2026-11-15', '2027-11-15');
      expect((await crear(30)).cuerpo).toMatchObject({
        code: 'LIMITE_DEL_PLAN',
        detail: 'Tu plan permite eventos de hasta 24 horas.',
      });
      const dos = await Promise.all([crear(), crear()]);
      expect(dos.map((d) => d.status).sort()).toEqual([201, 409]);
      expect(dos.find((d) => d.status === 409)?.cuerpo).toMatchObject({
        code: 'LIMITE_DEL_PLAN',
        meta: { limite: 'borradores', maximo: 1, actual: 1 },
      });
    });

    it('el dueño borra un borrador con todo lo que tiene, y puede crear otro', async () => {
      const completo = await createEventoDePrueba(base, { nombre: 'Borrador con todo' });
      await addRol(base, completo, dueno, 'dueno');
      await addRol(base, completo, coorganizador, 'coorganizador');
      const ruta = `/eventos/${completo.eventoId}`;
      const nombre = { confirmacion: 'Borrador con todo' };
      expect((await pedir('DELETE', ruta, nombre, coorganizador)).status).toBe(403);
      expect((await pedir('DELETE', ruta, { confirmacion: 'otro' })).cuerpo.code).toBe(
        'VALIDACION',
      );
      const borrado = await pedir('DELETE', ruta, nombre);
      expect(borrado.status, borrado.texto).toBe(204);
      expect((await pedir('GET', ruta)).status).toBe(404);
      // Nada con ese evento, en ninguna tabla, salvo la bitácora.
      const { rows } = await base.owner.db.execute<{ tabla: string }>(sql`
        select c.relname as tabla from information_schema.columns col
          join pg_class c on c.relname = col.table_name and c.relkind = 'r'
         where col.table_schema = 'public' and col.column_name = 'evento_id'`);
      expect(rows.length).toBeGreaterThan(40);
      for (const { tabla } of rows) {
        const quedan = await base.sistema.db.execute<{ total: number }>(
          sql`select count(*)::int as total from ${sql.identifier(tabla)} where evento_id = ${completo.eventoId}`,
        );
        expect([tabla, quedan.rows[0]?.total]).toEqual([tabla, tabla === 'bitacora' ? 1 : 0]);
      }
    });

    it('uno publicado no se borra, ni con SQL; ni el de otra organización', async () => {
      const publicado = await createEventoDePrueba(base, { estado: 'publicado' });
      await addRol(base, publicado, dueno, 'dueno');
      const respuesta = await pedir('DELETE', `/eventos/${publicado.eventoId}`, {
        confirmacion: 'Evento de prueba',
      });
      expect(respuesta.cuerpo.code).toBe('TRANSICION_NO_PERMITIDA');
      const borrar = (organizacionId: string, eventoId: string) =>
        withOrganizacion(base.app.db, organizacionId, (tx) =>
          tx.execute(sql`select borrar_borrador(${eventoId})`),
        );
      await expect(borrar(publicado.organizacionId, publicado.eventoId)).rejects.toThrow();
      const ajeno = await createEventoDePrueba(base);
      await expect(borrar(publicado.organizacionId, ajeno.eventoId)).rejects.toThrow();
    });
  });

  describe('publicar', () => {
    it('10 a la vez con un cupo: uno publicado, y los demás no gastan nada', async () => {
      const org = await createOrganizacion();
      await addPlan(org, 'comunidad', '2026-11-15', '2027-11-15');
      const ids = await Promise.all(
        Array.from({ length: 10 }, () => createBorrador(org, new Date('2026-12-05T14:00:00Z'))),
      );
      const resultados = await Promise.all(ids.map((id) => publicar(id)));
      expect(resultados.filter((r) => r.status === 200)).toHaveLength(1);
      const rechazado = resultados.find((r) => r.status !== 200)?.cuerpo;
      expect(rechazado).toMatchObject({
        code: 'CUPO_EVENTOS_AGOTADO',
        detail: expect.stringContaining('del 15/11/2026 al 14/12/2026'),
        meta: { desde: '2026-11-15T04:00:00.000Z' },
      });
      expect(
        await base.sistema.db.$count(eventoCondiciones, eq(eventoCondiciones.organizacionId, org)),
      ).toBe(1);
      const contratos = await base.sistema.db
        .select({ id: outbox.eventoId })
        .from(outbox)
        .where(eq(outbox.tipo, 'evento.publicado'));
      expect(contratos.filter((c) => c.id && ids.includes(c.id))).toHaveLength(1);
      // El del mes que viene sí, y la bitácora de la consola no se traba con publicar.
      const otro = await createBorrador(org, new Date('2027-01-05T14:00:00Z'));
      expect((await publicar(otro)).status).toBe(200);
    });

    it('lo que falta sale en la lista de chequeo, y a un coorganizador sin fechas', async () => {
      const org = await createOrganizacion();
      await addPlan(org, 'comunidad', '2026-11-15', '2026-12-15');
      const tarde = await createBorrador(org, new Date('2027-01-10T14:00:00Z'));
      await addRol(
        base,
        { organizacionId: org, eventoId: tarde } as EventoDePrueba,
        coorganizador,
        'coorganizador',
      );
      const mio = await publicar(tarde);
      expect(mio.cuerpo).toMatchObject({
        code: 'SUSCRIPCION_NO_ACTIVA',
        detail:
          'Tu suscripción termina el 14/12/2026 y este evento empieza el 10/01/2027. Renuévala para publicarlo.',
      });
      const suyo = await publicar(tarde, coorganizador);
      expect(suyo.cuerpo.detail).toBe(
        'El plan de la organización no cubre esta fecha. Habla con el dueño de la organización.',
      );
      expect(suyo.texto).not.toMatch(/2026|14\/12/);
      const lista = await pedir(
        'GET',
        `/eventos/${tarde}/lista-de-chequeo`,
        undefined,
        coorganizador,
      );
      expect(lista.cuerpo).toMatchObject({
        completa: false,
        items: expect.arrayContaining([expect.objectContaining({ clave: 'plan', ok: false })]),
        cupo: null,
      });
      expect(lista.texto).not.toContain('14/12');
      // Empieza dentro y termina después: se puede, con aviso y la fecha solo para el dueño.
      const justo = await createBorrador(org, new Date('2026-12-14T23:00:00Z'));
      await addRol(
        base,
        { organizacionId: org, eventoId: justo } as EventoDePrueba,
        coorganizador,
        'coorganizador',
      );
      const cupo = async (quien: PersonaDePrueba) =>
        (await pedir('GET', `/eventos/${justo}/lista-de-chequeo`, undefined, quien)).cuerpo.cupo;
      expect(await cupo(dueno)).toEqual({
        disponibles: expect.any(Number),
        suscripcionTerminaAt: '2026-12-15T04:00:00.000Z',
      });
      expect(await cupo(coorganizador)).toMatchObject({ suscripcionTerminaAt: null });
      // Alcanza con la renovación cargada, aunque no haya empezado.
      await addPlan(org, 'comunidad', '2026-12-15', '2027-12-15');
      expect((await publicar(tarde, coorganizador)).status).toBe(200);
    });

    it('con la actual suspendida o vencida no se publica, aunque haya una renovación', async () => {
      for (const [desde, hasta, estado] of [
        ['2026-11-01', '2026-12-15', 'suspendida'],
        ['2026-10-01', '2026-11-10', 'vigente'],
      ] as const) {
        const org = await createOrganizacion();
        await addPlan(org, 'programa', desde, hasta, { estado });
        await addPlan(org, 'programa', '2026-12-15', '2027-12-15');
        const id = await createBorrador(org, new Date('2027-01-10T14:00:00Z'));
        expect((await publicar(id)).cuerpo.code).toBe('SUSCRIPCION_NO_ACTIVA');
        // Editarlo sí se puede.
        expect((await mover(id, new Date('2027-01-11T14:00:00Z'))).status).toBe(200);
      }
    });

    it('un borrador armado con otro plan dice qué le sobra; uno de prueba no gasta ni se limita', async () => {
      const org = await createOrganizacion();
      await addPlan(org, 'comunidad', '2026-11-15', '2027-11-15', {
        ajustes: { retosPorEvento: 0, eventos: { cantidad: 0, ventana: 'vigencia' } },
      });
      const id = await createBorrador(org, new Date('2026-12-05T14:00:00Z'), {
        finAt: new Date('2026-12-06T20:00:00Z'),
      });
      const { cuerpo } = await pedir('GET', `/eventos/${id}/lista-de-chequeo`);
      expect(cuerpo.items.filter((i: { ok: boolean }) => !i.ok)).toEqual([
        expect.objectContaining({ enlace: 'plan' }),
        expect.objectContaining({ enlace: 'configuracion' }),
        expect.objectContaining({ enlace: 'retos' }),
      ]);
      const prueba = await createBorrador(org, new Date('2026-12-05T14:00:00Z'), {
        tipo: 'prueba',
        finAt: new Date('2026-12-09T20:00:00Z'),
      });
      expect((await publicar(prueba)).status).toBe(200);
      expect(await getConsumo(prueba)).toBeUndefined();
    });

    it('publicar y cambiar la suscripción a la vez no se traban', async () => {
      const org = await createOrganizacion();
      const suscripcion = await addPlan(org, 'programa', '2026-11-15', '2027-11-15');
      const consola = api.app.get(SuscripcionesService, { strict: false });
      const ids = await Promise.all(
        ['2026-12-05', '2027-01-05', '2027-02-05', '2027-03-05'].map((d) =>
          createBorrador(org, new Date(`${d}T14:00:00Z`)),
        ),
      );
      const actor = { tipo: 'usuario', id: dueno.usuarioId, nombre: 'Admin', rol: null } as never;
      const todo = await Promise.all([
        ...ids.map(async (id) => (await publicar(id)).status),
        ...[501, 502, 503].map((asistentesPorEvento) =>
          consola
            .update(actor, suscripcion, { ajustes: { asistentesPorEvento }, motivo: 'Prueba' })
            .then(() => 200),
        ),
      ]);
      expect(todo).toEqual(Array(7).fill(200));
    });
  });

  describe('cambiar las fechas y abrir', () => {
    it('el cupo se mueve con el inicio, y a un mes lleno no', async () => {
      const org = await createOrganizacion();
      await addPlan(org, 'comunidad', '2026-11-15', '2027-11-15');
      const a = await createBorrador(org, new Date('2026-12-05T14:00:00Z'));
      const b = await createBorrador(org, new Date('2027-01-05T14:00:00Z'));
      await publicar(a);
      await publicar(b);
      expect((await mover(a, new Date('2027-01-08T14:00:00Z'))).cuerpo.code).toBe(
        'CUPO_EVENTOS_AGOTADO',
      );
      expect((await mover(a, new Date('2027-02-08T14:00:00Z'))).status).toBe(200);
      expect((await getConsumo(a))?.periodoInicio).toEqual(dia('2027-01-15'));
      // Diciembre quedó libre.
      expect((await mover(b, new Date('2026-12-08T14:00:00Z'))).status).toBe(200);
      expect((await mover(b, new Date('2026-12-08T14:00:00Z'), 30)).cuerpo.code).toBe(
        'LIMITE_DEL_PLAN',
      );
    });

    it('publicado con el plan anterior: en el mismo mes se mueve gratis; a otro, si hay lugar', async () => {
      const org = await createOrganizacion();
      const programa = await addPlan(org, 'programa', '2026-10-15', '2027-10-15');
      const feria = await createBorrador(org, new Date('2026-12-10T14:00:00Z'));
      expect((await publicar(feria)).status).toBe(200);
      // Hoy pasa a Comunidad y publica otro evento del mismo mes.
      await base.sistema.db
        .update(suscripciones)
        .set({ finAt: dia('2026-11-15') })
        .where(eq(suscripciones.id, programa));
      await addPlan(org, 'comunidad', '2026-11-15', '2027-11-15');
      const charla = await createBorrador(org, new Date('2026-12-05T14:00:00Z'));
      expect((await publicar(charla)).status).toBe(200);

      expect((await mover(feria, new Date('2026-12-12T14:00:00Z'))).status).toBe(200);
      expect((await getConsumo(feria))?.suscripcionId).toBe(programa);
      expect((await mover(feria, new Date('2026-12-20T14:00:00Z'))).status).toBe(200);
      expect(await getConsumo(feria)).toMatchObject({
        periodoInicio: dia('2026-12-15'),
        // Conserva lo que tenía al publicarse.
        condiciones: { asistentesPorEvento: 500 },
      });
      // Ya ocupa ese mes: otro no entra, y ella no vuelve al mes de la charla.
      const otro = await createBorrador(org, new Date('2026-12-28T14:00:00Z'));
      expect((await publicar(otro)).cuerpo.code).toBe('CUPO_EVENTOS_AGOTADO');
      expect((await mover(feria, new Date('2026-12-12T14:00:00Z'))).cuerpo.code).toBe(
        'CUPO_EVENTOS_AGOTADO',
      );
    });

    it('sin suscripción activa no se mueve ni se alarga; acortar se puede siempre', async () => {
      const org = await createOrganizacion();
      const id = await addPlan(org, 'programa', '2026-10-15', '2027-10-15');
      const evento = await createBorrador(org, new Date('2026-12-10T14:00:00Z'), {
        finAt: new Date('2026-12-13T14:00:00Z'),
      });
      await publicar(evento);
      await base.sistema.db
        .update(suscripciones)
        .set({ finAt: dia('2026-11-14') })
        .where(eq(suscripciones.id, id));
      const inicio = new Date('2026-12-10T14:00:00Z');
      expect((await mover(evento, inicio, 80)).cuerpo.code).toBe('SUSCRIPCION_NO_ACTIVA');
      expect((await mover(evento, new Date('2026-12-11T14:00:00Z'))).cuerpo.code).toBe(
        'SUSCRIPCION_NO_ACTIVA',
      );
      expect((await mover(evento, inicio, 48)).status).toBe(200);
      // Un borrador largo se acorta aunque siga pasado; más largo, no.
      const chica = await createOrganizacion();
      await addPlan(chica, 'comunidad', '2026-11-15', '2027-11-15');
      const largo = await createBorrador(chica, inicio, {
        finAt: new Date('2026-12-15T14:00:00Z'),
      });
      expect((await mover(largo, inicio, 72)).status).toBe(200);
      expect((await mover(largo, inicio, 90)).cuerpo.code).toBe('LIMITE_DEL_PLAN');
    });

    it('se abre desde 2 horas antes, y abierto no se estira moviendo las dos fechas', async () => {
      const org = await createOrganizacion();
      await addPlan(org, 'comunidad', '2026-11-15', '2027-11-15');
      const ahora = api.reloj.now().getTime();
      const temprano = await createBorrador(org, new Date(ahora + 3 * HORA), {
        finAt: new Date(ahora + 27 * HORA),
      });
      await publicar(temprano);
      await base.sistema.db
        .update(eventos)
        .set({ contratoId: 'C-DE-PRUEBA' })
        .where(eq(eventos.id, temprano));
      const abrir = () => pedir('POST', `/eventos/${temprano}/abrir`);
      expect((await abrir()).cuerpo).toMatchObject({
        code: 'EVENTO_ANTES_DE_HORA',
        detail: 'Podrás abrirlo el 15/11/2026 desde las 12:00.',
      });
      expect((await mover(temprano, new Date(ahora + HORA), 24)).status).toBe(200);
      expect((await abrir()).status).toBe(200);
      expect((await mover(temprano, new Date(ahora + 24 * HORA), 24)).cuerpo).toMatchObject({
        code: 'VALIDACION',
        errors: [{ field: 'inicioAt' }],
      });
      // Las 2 horas de preparación no cuentan: sigue teniendo sus 24 horas.
      expect((await mover(temprano, new Date(ahora + 2 * HORA), 24)).status).toBe(200);
      expect((await mover(temprano, new Date(ahora + 2 * HORA), 25)).cuerpo.code).toBe(
        'LIMITE_DEL_PLAN',
      );
    });
  });

  describe('dentro del evento (HU-M507)', () => {
    let org: string;
    let evento: EventoDePrueba;

    beforeAll(async () => {
      evento = await createEventoDePrueba(base);
      org = evento.organizacionId;
      await base.sistema.db
        .update(suscripciones)
        .set({ estado: 'cancelada' })
        .where(eq(suscripciones.organizacionId, org));
      await addPlan(org, 'comunidad', '2026-11-15', '2027-11-15', {
        ajustes: {
          pantallasPorEvento: 2,
          mesasPorEvento: 1,
          colaboradoresPorEvento: 1,
          retosPorEvento: 1,
          correosPorEvento: 2,
        },
      });
      await addRol(base, evento, dueno, 'dueno');
    });

    const ruta = (final: string) => `/eventos/${evento.eventoId}${final}`;

    it('con 1 de 2 pantallas, dos a la vez dejan 2; la reemplazada y las pestañas no cuentan', async () => {
      const crear = () =>
        pedir('POST', ruta('/pantallas'), {
          nombre: 'Tablet',
          lugarId: evento.recursos.lugares,
          pin: '1234',
        });
      const dos = await Promise.all([crear(), crear()]);
      expect(dos.map((d) => d.status).sort()).toEqual([201, 409]);
      expect(dos.find((d) => d.status === 409)?.cuerpo.detail).toBe(
        'Tu plan permite hasta 2 pantallas por evento. Reutiliza una que no uses o pide ampliar tu plan.',
      );
      const creada = dos.find((d) => d.status === 201)?.cuerpo.id as string;
      await base.sistema.db
        .update(pantallas)
        .set({ pantallaMadreId: evento.pantallaId })
        .where(eq(pantallas.id, creada));
      expect((await crear()).status).toBe(201);
      expect((await crear()).status).toBe(409);
    });

    it('mesas y retos, en su límite', async () => {
      const mesa = await pedir('POST', ruta('/mesas'), { nombre: 'Mesa 2', lugarId: null });
      expect(mesa.cuerpo).toMatchObject({ code: 'LIMITE_DEL_PLAN', meta: { maximo: 1 } });
      const reto = await pedir('POST', ruta('/retos'), {
        nombre: 'Otro reto',
        tipo: 'otorgado',
        puntos: 10,
        topeTotal: 10,
      });
      expect(reto.cuerpo, reto.texto).toMatchObject({
        code: 'LIMITE_DEL_PLAN',
        meta: { limite: 'retosPorEvento', maximo: 1 },
      });
    });

    it('revocar libera el lugar; una invitación vencida no lo ocupa, y reenviarla lo comprueba', async () => {
      const invitar = (email: string) =>
        pedir('POST', ruta('/miembros'), { email, rol: 'registrador' });
      const primera = await invitar('uno@example.com');
      expect(primera.status, primera.texto).toBe(201);
      expect((await invitar('dos@example.com')).cuerpo.code).toBe('LIMITE_DEL_PLAN');
      expect((await pedir('POST', `/miembros/${primera.cuerpo.id}/reenviar`)).status).toBeLessThan(
        300,
      );
      // Vence a los 7 días; otra persona ocupa el lugar.
      await base.sistema.db.execute(sql`
        update tokens set expira_at = ${api.reloj.now()} where ref_id = ${primera.cuerpo.id}`);
      const segunda = await invitar('dos@example.com');
      expect(segunda.status).toBe(201);
      expect((await pedir('POST', `/miembros/${primera.cuerpo.id}/reenviar`)).cuerpo.code).toBe(
        'LIMITE_DEL_PLAN',
      );
      await pedir('DELETE', `/miembros/${segunda.cuerpo.id}`);
      expect((await invitar('tres@example.com')).status).toBe(201);
    });

    it('los correos: una tanda que no entra no sale, los reenvíos cuentan y los enlaces no', async () => {
      const ids: string[] = [];
      for (const n of [1, 2, 3]) {
        const id = uuidv7();
        ids.push(id);
        await base.sistema.db.insert(asistentes).values({
          id,
          organizacionId: org,
          eventoId: evento.eventoId,
          nombre: `Invitado ${String(n)}`,
          email: `invitado${String(n)}@example.com`,
          emailEstado: 'pendiente',
        });
      }
      const sendCola = () =>
        base.sistema.db
          .update(enviosCorreo)
          .set({ estado: 'enviado' })
          .where(eq(enviosCorreo.estado, 'en_cola'));
      const enviar = (asistenteIds?: string[]) =>
        pedir('POST', ruta('/invitaciones/envios'), asistenteIds ? { asistenteIds } : {});
      expect((await enviar()).cuerpo).toMatchObject({
        code: 'LIMITE_DEL_PLAN',
        meta: { maximo: 2, caben: 2 },
      });
      expect(
        await base.sistema.db.$count(enviosCorreo, eq(enviosCorreo.tipo, 'invitacion_evento')),
      ).toBe(0);
      expect((await enviar([ids[0] ?? ''])).cuerpo).toMatchObject({ encoladas: 1 });
      // Todavía en cola: reenviar la cancela, así que sigue siendo uno.
      await pedir('POST', `/asistentes/${ids[0] ?? ''}/invitacion/reenviar`);
      const { cuerpo } = await pedir('GET', ruta(''));
      expect(cuerpo).toMatchObject({
        limites: { correosPorEvento: 2, asistentesPorEvento: 300 },
        uso: { correosPorEvento: 1, asistentesPorEvento: 0, pantallasPorEvento: 2 },
      });
      expect(cuerpo.personasConInvitacion).toBe(0);
      await sendCola();
      // Si se borra el borrador, una persona pierde su enlace.
      expect((await pedir('GET', ruta(''))).cuerpo.personasConInvitacion).toBe(1);
      const reenviar = () => pedir('POST', `/asistentes/${ids[0] ?? ''}/invitacion/reenviar`);
      expect((await reenviar()).status).toBeLessThan(300);
      await sendCola();
      expect((await reenviar()).cuerpo.code).toBe('LIMITE_DEL_PLAN');
    });

    it('pasarse de asistentes no frena a nadie: la consola muestra el excedente', async () => {
      const soporte = await createPersonaConSesion(base, 'Soporte', api.reloj.now(), {
        rolPlataforma: 'soporte',
      });
      const id = await createBorrador(org, new Date('2026-11-20T14:00:00Z'));
      expect((await publicar(id)).status).toBe(200);
      await base.sistema.db
        .update(eventoCondiciones)
        .set({ condiciones: { asistentesPorEvento: 1 } })
        .where(eq(eventoCondiciones.eventoId, id));
      const addPresente = () =>
        base.sistema.db.insert(asistentes).values({
          id: uuidv7(),
          organizacionId: org,
          eventoId: id,
          nombre: 'Presente',
          estado: 'presente',
        });
      const listar = async () =>
        (
          await pedir('GET', `/plataforma/eventos?organizacionId=${org}`, undefined, soporte)
        ).cuerpo.items.find((e: { id: string }) => e.id === id).excedente;
      await addPresente();
      expect(await listar()).toBeNull();
      await addPresente();
      expect(await listar()).toEqual({ presentes: 2, maximo: 1 });
      const ficha = await pedir('GET', `/plataforma/eventos/${id}`, undefined, soporte);
      expect(ficha.cuerpo.excedente).toEqual({ presentes: 2, maximo: 1 });
    });
  });

  describe('Mi plan (HU-M508)', () => {
    it('muestra los meses, los eventos y las condiciones que valen, sin lo interno', async () => {
      const org = await createOrganizacion('Con plan');
      const id = await addPlan(org, 'comunidad', '2026-11-15', '2027-02-15', {
        ajustes: { mesasPorEvento: 7 },
      });
      await base.sistema.db
        .update(suscripciones)
        .set({ motivo: 'Descuento interno', precioAcordado: '10.00', moneda: 'BOB' })
        .where(eq(suscripciones.id, id));
      const evento = await createBorrador(org, new Date('2026-12-20T14:00:00Z'));
      await publicar(evento);
      const { cuerpo, texto } = await pedir('GET', `/organizaciones/${org}/plan`);
      expect(cuerpo.actual).toMatchObject({
        plan: 'Comunidad',
        estado: 'activa',
        condiciones: { mesasPorEvento: 7 },
        periodos: [
          { usados: 0, disponibles: 1 },
          { usados: 1, disponibles: 0 },
          { usados: 0, disponibles: 1 },
        ],
      });
      expect(cuerpo.eventos).toMatchObject([
        { id: evento, periodo: { desde: '2026-12-15T04:00:00.000Z' } },
      ]);
      // HU-M509: el dueño ve lo que se acordó y lo que falta; el motivo es de Pasitos.
      expect(cuerpo.cuenta).toMatchObject({
        cargos: [{ precioAcordado: '10.00', moneda: 'BOB', saldo: { pendiente: '10.00' } }],
        pagos: [],
      });
      expect(texto).not.toMatch(/Descuento interno|ajustes|motivo|nota/);
      expect(
        (await pedir('GET', `/organizaciones/${org}/plan`, undefined, coorganizador)).status,
      ).toBe(404);
      const vacia = await createOrganizacion('Sin plan');
      expect((await pedir('GET', `/organizaciones/${vacia}/plan`)).cuerpo).toMatchObject({
        actual: null,
        sinLimites: false,
      });
    });

    it('un pedido llega a Contactos con su organización, y son 3 por día', async () => {
      const org = await createOrganizacion('Pide algo');
      const admin = await createPersonaConSesion(base, 'Persona Admin', api.reloj.now(), {
        rolPlataforma: 'admin',
      });
      const enviar = (quien = dueno) =>
        pedir(
          'POST',
          `/organizaciones/${org}/plan/solicitudes`,
          { pedido: 'ampliar', mensaje: 'Necesito más pantallas para marzo.' },
          quien,
        );
      expect((await enviar(coorganizador)).status).toBe(404);
      const resultados = await Promise.all([enviar(), enviar(), enviar(), enviar()]);
      expect(resultados.map((r) => r.status).sort()).toEqual([204, 204, 204, 429]);
      expect(resultados.find((r) => r.status === 429)?.cuerpo.detail).toContain(
        'el 16/11/2026 desde las 11:00',
      );
      const bandeja = await pedir('GET', '/plataforma/contactos', undefined, admin);
      expect(bandeja.cuerpo.items).toHaveLength(3);
      expect(bandeja.cuerpo.items[0]).toMatchObject({
        pedido: 'ampliar',
        organizacion: 'Pide algo',
      });
      const detalle = await pedir(
        'GET',
        `/plataforma/contactos/${bandeja.cuerpo.items[0].id}`,
        undefined,
        admin,
      );
      expect(detalle.cuerpo.pedidoPlan).toEqual({
        pedido: 'ampliar',
        organizacion: { id: org, nombre: 'Pide algo' },
        evento: null,
      });
      const correos = await base.sistema.db
        .select({ datos: enviosCorreo.datos })
        .from(enviosCorreo)
        .innerJoin(usuarios, eq(usuarios.email, enviosCorreo.destinatario))
        .where(eq(enviosCorreo.tipo, 'pedido_plan'));
      // Al equipo de Pasitos: la administradora y la persona de soporte de la prueba anterior.
      expect(correos).toHaveLength(6);
      expect(JSON.stringify(correos)).not.toContain('pantallas para marzo');
      expect(await base.sistema.db.$count(mensajesContacto)).toBe(3);
      expect(await base.sistema.db.$count(bitacora, eq(bitacora.accion, 'plan.solicitud'))).toBe(3);
    });
  });
});
