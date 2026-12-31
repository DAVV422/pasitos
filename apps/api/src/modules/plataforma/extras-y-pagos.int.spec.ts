import { and, eq, sql } from 'drizzle-orm';
import {
  bitacora,
  enviosCorreo,
  eventoCondiciones,
  eventos,
  organizaciones,
  pagosSuscripcion,
  planes,
  planVersiones,
  retos,
  sessions,
  suscripcionExtras,
  suscripciones,
  withOrganizacion,
} from '@pasitos/db';
import { startBaseDePrueba, type BaseDePrueba } from '@pasitos/db/pruebas';
import type { AjustesCondiciones } from '@pasitos/dominio';
import { uuidv7 } from 'uuidv7';
import { startApiDePrueba, type ApiDePrueba } from '../../pruebas/api-de-prueba';
import {
  addRol,
  createPersonaConSesion,
  type EventoDePrueba,
  type PersonaDePrueba,
} from '../../pruebas/equipo-de-prueba';

const HORA = 3_600_000;
const DIA = 24 * HORA;
const dia = (texto: string) => new Date(`${texto}T04:00:00Z`);
const motivo = 'Lo pidió el cliente';

/** Extras, avisos y pagos con PostgreSQL real (M5, etapa 4). Requiere Docker. */
describe('Extras, vencimientos y pagos', () => {
  let base: BaseDePrueba;
  let api: ApiDePrueba;
  let principal: PersonaDePrueba;
  let admin: PersonaDePrueba;
  let soporte: PersonaDePrueba;
  let dueno: PersonaDePrueba;
  let coorganizador: PersonaDePrueba;

  beforeAll(async () => {
    base = await startBaseDePrueba();
    api = await startApiDePrueba(base); // Hoy es 15/11/2026, 11:00 de Bolivia.
    const ahora = api.reloj.now();
    const persona = (nombre: string, rolPlataforma?: string) =>
      createPersonaConSesion(
        base,
        nombre,
        ahora,
        (rolPlataforma ? { rolPlataforma } : {}) as never,
      );
    principal = await persona('Persona Principal', 'superadmin');
    admin = await persona('Persona Admin', 'admin');
    soporte = await persona('Persona Soporte', 'soporte');
    dueno = await persona('Dueña');
    coorganizador = await persona('Coorganizador');
  }, 180_000);

  afterAll(async () => {
    await api?.close();
    await base?.stop();
  });

  /** Al adelantar el reloj, las sesiones vencen por inactividad. */
  async function renovarSesiones(): Promise<void> {
    const ahora = api.reloj.now();
    await base.sistema.db.update(sessions).set({
      ultimoUsoAt: ahora,
      segundoFactorAt: ahora,
      expiraAt: new Date(ahora.getTime() + 7 * DIA),
    });
  }

  async function pedir(
    method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE',
    url: string,
    quien: PersonaDePrueba,
    body?: object,
    clave: string = uuidv7(),
  ) {
    const respuesta = await api.app.inject({
      method,
      url: `/api/v1${url}`,
      headers: { cookie: quien.cookie, 'idempotency-key': clave },
      ...(body ? { payload: body } : {}),
    });
    const esJson = String(respuesta.headers['content-type'] ?? '').includes('json');
    return {
      status: respuesta.statusCode,
      cuerpo: respuesta.body && esJson ? respuesta.json() : null,
      texto: respuesta.body,
    };
  }
  const consola = (
    method: 'GET' | 'POST' | 'PUT',
    url: string,
    body?: object,
    quien = admin,
    clave?: string,
  ) => pedir(method, `/plataforma${url}`, quien, body, clave);

  async function createOrganizacion(nombre = 'Comunidad'): Promise<string> {
    const id = uuidv7();
    await base.sistema.db.insert(organizaciones).values({ id, nombre, slug: `org-${id}` });
    await base.sistema.db.execute(sql`
      insert into miembros_organizacion (id, organizacion_id, usuario_id, rol)
      values (${uuidv7()}, ${id}, ${dueno.usuarioId}, 'dueno')`);
    return id;
  }
  async function getVersion(codigo: string): Promise<string> {
    const [version] = await base.sistema.db
      .select({ id: planVersiones.id })
      .from(planVersiones)
      .innerJoin(planes, eq(planes.id, planVersiones.planId))
      .where(and(eq(planes.codigo, codigo), eq(planVersiones.estado, 'vigente')));
    return version?.id ?? '';
  }
  async function addPlan(
    organizacionId: string,
    datos: {
      codigo?: string;
      desde?: string;
      hasta?: string;
      ajustes?: AjustesCondiciones;
      precioAcordado?: string;
      opcion?: string;
    } = {},
  ): Promise<string> {
    const id = uuidv7();
    await base.sistema.db.insert(suscripciones).values({
      id,
      organizacionId,
      planVersionId: await getVersion(datos.codigo ?? 'comunidad'),
      inicioAt: dia(datos.desde ?? '2026-11-15'),
      finAt: dia(datos.hasta ?? '2027-11-15'),
      ajustes: datos.ajustes ?? {},
      opcion: datos.opcion ?? null,
      ...(datos.precioAcordado ? { precioAcordado: datos.precioAcordado, moneda: 'BOB' } : {}),
    });
    return id;
  }
  async function createBorrador(
    organizacionId: string,
    inicioAt = new Date('2026-12-05T14:00:00Z'),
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
  const publicar = (id: string) => pedir('POST', `/eventos/${id}/publicar`, dueno);
  const alargar = (id: string, inicio: Date, horas: number) =>
    pedir('PATCH', `/eventos/${id}`, dueno, {
      inicioAt: inicio.toISOString(),
      finAt: new Date(inicio.getTime() + horas * HORA).toISOString(),
    });
  const dar = (org: string, datos: object, quien = admin, clave?: string) =>
    consola('POST', `/organizaciones/${org}/extras`, { motivo, ...datos }, quien, clave);
  const listExtras = async (org: string) =>
    (await consola('GET', `/organizaciones/${org}/extras`)).cuerpo;
  const listSuscripciones = async (org: string) =>
    (await consola('GET', `/organizaciones/${org}/suscripciones`)).cuerpo.items;
  const countCorreos = (tipo: string, refId: string) =>
    base.sistema.db.$count(
      enviosCorreo,
      and(eq(enviosCorreo.tipo, tipo as never), eq(enviosCorreo.refId, refId)),
    );

  describe('extras (HU-M510)', () => {
    it('un evento más: primero se gasta lo del plan, después el extra más viejo', async () => {
      const org = await createOrganizacion();
      const suscripcionId = await addPlan(org);
      const ids = await Promise.all([1, 2, 3].map(() => createBorrador(org)));
      expect((await publicar(ids[0] ?? '')).status).toBe(200);
      expect((await publicar(ids[1] ?? '')).cuerpo.code).toBe('CUPO_EVENTOS_AGOTADO');

      const clave = uuidv7();
      const datos = { tipo: 'eventos', cantidad: 1, suscripcionId };
      const viejo = await dar(org, datos, admin, clave);
      expect(viejo.status, viejo.texto).toBe(201);
      // El mismo pedido repetido no suma otro.
      expect((await dar(org, datos, admin, clave)).cuerpo.id).toBe(viejo.cuerpo.id);
      const nuevo = await dar(org, datos);
      expect(await countCorreos('extra_sumado', viejo.cuerpo.id)).toBe(1);

      expect((await publicar(ids[1] ?? '')).status).toBe(200);
      const { items } = await listExtras(org);
      expect(items.map((e: { id: string; sinGastar: number }) => [e.id, e.sinGastar])).toEqual([
        [nuevo.cuerpo.id, 1],
        [viejo.cuerpo.id, 0],
      ]);
      // Uno se está usando: solo se anula el que sobra.
      expect((await consola('POST', `/extras/${nuevo.cuerpo.id}/anular`, { motivo })).status).toBe(
        204,
      );
      expect(
        (await consola('POST', `/extras/${viejo.cuerpo.id}/anular`, { motivo })).cuerpo.code,
      ).toBe('EXTRA_EN_USO');
      expect((await publicar(ids[2] ?? '')).cuerpo.code).toBe('CUPO_EVENTOS_AGOTADO');
    });

    it('a un evento le suma a él y a nadie más, y usado no se anula', async () => {
      const org = await createOrganizacion();
      const suscripcionId = await addPlan(org, { ajustes: { borradores: 3 } });
      const inicio = new Date('2026-12-05T14:00:00Z');
      const evento = await createBorrador(org, inicio);
      const otro = await createBorrador(org, inicio);
      const horas = { tipo: 'limite', condicion: 'duracionMaximaHoras', eventoId: evento };
      const mucho = await dar(org, { ...horas, cantidad: 145 });
      expect(mucho.cuerpo.errors[0]).toMatchObject({
        field: 'cantidad',
        message: expect.stringContaining('hasta 144 horas'),
      });
      const extra = await dar(org, { ...horas, cantidad: 12 });
      expect(extra.status, extra.texto).toBe(201);
      expect((await listExtras(org)).items[0]).toMatchObject({
        suscripcionId,
        evento: { id: evento, nombre: 'Encuentro' },
      });
      expect((await alargar(otro, inicio, 36)).cuerpo.code).toBe('LIMITE_DEL_PLAN');
      expect((await alargar(evento, inicio, 36)).status).toBe(200);
      expect((await alargar(evento, inicio, 37)).cuerpo.code).toBe('LIMITE_DEL_PLAN');
      const anular = () => consola('POST', `/extras/${extra.cuerpo.id}/anular`, { motivo });
      expect((await anular()).cuerpo.code).toBe('EXTRA_EN_USO');
      expect((await alargar(evento, inicio, 20)).status).toBe(200);
      expect((await anular()).status).toBe(204);
      // Anulado queda en la lista, y repetirlo no hace nada.
      expect((await anular()).status).toBe(204);
      expect((await listExtras(org)).items[0].anuladoAt).not.toBeNull();
      expect((await alargar(evento, inicio, 25)).cuerpo.code).toBe('LIMITE_DEL_PLAN');
    });

    it('publicado conserva su copia y suma lo suyo: retos en un evento en curso', async () => {
      const org = await createOrganizacion();
      await addPlan(org, { ajustes: { retosPorEvento: 1 } });
      const evento = await createBorrador(org);
      expect((await publicar(evento)).status).toBe(200);
      const crear = () =>
        pedir('POST', `/eventos/${evento}/retos`, dueno, {
          nombre: 'Otro reto',
          tipo: 'otorgado',
          puntos: 5,
          topeTotal: 10,
        });
      expect((await crear()).cuerpo.code).toBe('LIMITE_DEL_PLAN');
      await dar(org, {
        tipo: 'limite',
        condicion: 'retosPorEvento',
        cantidad: 1,
        eventoId: evento,
      });
      const creado = await crear();
      expect(creado.status, creado.texto).toBe(201);
      expect((await crear()).cuerpo.code).toBe('LIMITE_DEL_PLAN');
      const [copia] = await base.sistema.db
        .select()
        .from(eventoCondiciones)
        .where(eq(eventoCondiciones.eventoId, evento));
      expect(copia?.condiciones).toMatchObject({ retosPorEvento: 1 });

      // Ampliar los asistentes vuelve a contar el aviso del 100 %.
      const suya = eq(eventoCondiciones.eventoId, evento);
      await base.sistema.db
        .update(eventoCondiciones)
        .set({ avisoAsistentesAt: api.reloj.now() })
        .where(suya);
      const mas = { tipo: 'limite', condicion: 'asistentesPorEvento', cantidad: 200 };
      expect((await dar(org, { ...mas, eventoId: evento })).status).toBe(201);
      const [ampliada] = await base.sistema.db.select().from(eventoCondiciones).where(suya);
      expect(ampliada?.avisoAsistentesAt).toBeNull();
    });

    it('cerrado solo recibe módulos, y lo que ya no tiene límite no se suma', async () => {
      const org = await createOrganizacion();
      const suscripcionId = await addPlan(org, {
        ajustes: { mesasPorEvento: null, eventos: { cantidad: null, ventana: 'vigencia' } },
      });
      const evento = await createBorrador(org);
      await publicar(evento);
      await base.sistema.db
        .update(eventos)
        .set({ estado: 'cerrado', cerradoAt: api.reloj.now() })
        .where(eq(eventos.id, evento));
      const modulo = { tipo: 'modulo', condicion: 'reportes_sponsor', eventoId: evento };
      const limite = { tipo: 'limite', condicion: 'retosPorEvento', cantidad: 1, eventoId: evento };
      expect((await dar(org, limite)).cuerpo.errors[0].field).toBe('eventoId');
      expect((await dar(org, { ...modulo, accesoDias: 30 })).status).toBe(201);
      // Con un plazo se puede dar más; después de uno sin límite, ya no.
      expect((await dar(org, modulo)).status).toBe(201);
      expect((await dar(org, modulo)).cuerpo.errors[0].field).toBe('condicion');
      const mesas = { tipo: 'limite', condicion: 'mesasPorEvento', cantidad: 1, suscripcionId };
      expect((await dar(org, mesas)).cuerpo.errors[0].message).toBe('Ya no tiene límite.');
      expect(
        (await dar(org, { tipo: 'eventos', cantidad: 1, suscripcionId })).cuerpo.errors[0].field,
      ).toBe('tipo');
      const ajeno = await createOrganizacion('Ajena');
      expect((await dar(ajeno, modulo)).cuerpo.code).toBe('NO_ENCONTRADO');
    });

    it('al renovar, los eventos se pasan y lo demás se copia sin precio; lo no elegido queda', async () => {
      const org = await createOrganizacion();
      const vieja = await addPlan(org, { opcion: 'mensual', hasta: '2026-12-15' });
      const eventosExtra = (
        await dar(org, {
          tipo: 'eventos',
          cantidad: 3,
          suscripcionId: vieja,
          precioAcordado: '30.00',
          moneda: 'BOB',
        })
      ).cuerpo.id;
      const mesas = { tipo: 'limite', condicion: 'mesasPorEvento', suscripcionId: vieja };
      const elegido = (
        await dar(org, { ...mesas, cantidad: 2, precioAcordado: '20.00', moneda: 'BOB' })
      ).cuerpo.id;
      await dar(org, { ...mesas, cantidad: 5 });
      // Con el evento del plan y uno de los tres extras gastados, quedan 2.
      for (let i = 0; i < 2; i++) {
        expect((await publicar(await createBorrador(org))).status).toBe(200);
      }
      const renovada = await consola('POST', `/suscripciones/${vieja}/renovar`, {
        planVersionId: await getVersion('comunidad'),
        opcion: 'mensual',
        extras: [eventosExtra, elegido],
      });
      expect(renovada.status, renovada.texto).toBe(201);
      const nueva = renovada.cuerpo.id;
      const { items } = await listExtras(org);
      const de = (id: string) =>
        items
          .filter((e: { suscripcionId: string }) => e.suscripcionId === id)
          .map((e: { tipo: string; cantidad: number; precioAcordado: string | null }) => [
            e.tipo,
            e.cantidad,
            e.precioAcordado,
          ])
          .sort();
      expect(de(nueva)).toEqual([
        ['eventos', 2, null],
        ['limite', 2, null],
      ]);
      expect(de(vieja)).toEqual([
        ['eventos', 1, '30.00'],
        ['limite', 2, '20.00'],
        ['limite', 5, null],
      ]);
      expect(await countCorreos('suscripcion_renovada', nueva)).toBe(1);
      // Y de vuelta, a mano: entero, sin duplicarse.
      const pasado = items.find(
        (e: { suscripcionId: string; tipo: string }) =>
          e.suscripcionId === nueva && e.tipo === 'eventos',
      ).id;
      const dos = await Promise.all(
        [1, 2].map(() => consola('POST', `/extras/${pasado}/pasar`, { suscripcionId: vieja })),
      );
      expect(dos.map((d) => d.status).sort()).toEqual([200, 400].sort());
      const total = (await listExtras(org)).items
        .filter((e: { tipo: string }) => e.tipo === 'eventos')
        .reduce((suma: number, e: { cantidad: number }) => suma + e.cantidad, 0);
      expect(total).toBe(3);
    });

    it('al borrar el borrador, sus extras se anulan, y si se cobraron avisa a Pasitos', async () => {
      const org = await createOrganizacion();
      await addPlan(org);
      const evento = await createBorrador(org);
      const extra = { tipo: 'limite', condicion: 'mesasPorEvento', cantidad: 1, eventoId: evento };
      const { id } = (await dar(org, { ...extra, precioAcordado: '15.00', moneda: 'BOB' })).cuerpo;
      const borrado = await pedir('DELETE', `/eventos/${evento}`, dueno, {
        confirmacion: 'Encuentro',
      });
      expect(borrado.status, borrado.texto).toBe(204);
      const [fila] = await base.sistema.db
        .select()
        .from(suscripcionExtras)
        .where(eq(suscripcionExtras.id, id));
      expect(fila).toMatchObject({ eventoId: evento, precioAcordado: '15.00' });
      expect(fila?.anuladoAt).not.toBeNull();
      const correos = await base.sistema.db
        .select({ destinatario: enviosCorreo.destinatario })
        .from(enviosCorreo)
        .where(eq(enviosCorreo.tipo, 'extra_de_borrador_borrado'));
      // Al principal y al administrador; soporte, no.
      expect(correos).toHaveLength(2);
    });

    it('solo lo da quien administra Pasitos', async () => {
      const org = await createOrganizacion();
      const suscripcionId = await addPlan(org);
      const datos = { tipo: 'eventos', cantidad: 1, suscripcionId };
      expect((await dar(org, datos, soporte)).cuerpo.code).toBe('SIN_PERMISO');
      expect((await dar(org, datos, dueno)).status).toBeGreaterThanOrEqual(403);
      expect(
        (await consola('GET', `/organizaciones/${org}/extras`, undefined, soporte)).status,
      ).toBe(200);
    });
  });

  describe('pagos (HU-M509)', () => {
    const pago = {
      tipo: 'pago',
      monto: '60',
      moneda: 'BOB',
      metodo: 'transferencia',
      pagadoEl: '2026-11-14',
    };
    const pagar = (id: string, datos: object = {}, quien = admin, clave?: string) =>
      consola('POST', `/suscripciones/${id}/pagos`, { ...pago, ...datos }, quien, clave);

    it('suma, devuelve hasta lo pagado, cierra y anula una sola vez, sin tocar la suscripción', async () => {
      const org = await createOrganizacion('Paga por partes');
      const id = await addPlan(org, { precioAcordado: '100.00' });
      const saldo = async () => (await listSuscripciones(org))[0].saldo;
      const clave = uuidv7();
      const uno = await pagar(id, {}, admin, clave);
      expect(uno.status, uno.texto).toBe(201);
      expect((await pagar(id, {}, admin, clave)).cuerpo.id).toBe(uno.cuerpo.id);
      expect(await saldo()).toMatchObject({
        pagado: [{ moneda: 'BOB', monto: '60.00' }],
        pendiente: '40.00',
      });
      expect((await pagar(id, { pagadoEl: '2026-11-16' })).cuerpo.errors[0].field).toBe('pagadoEl');
      const devolver = (monto: string, moneda = 'BOB') =>
        pagar(id, { tipo: 'devolucion', monto, moneda, motivo });
      expect((await devolver('60.01')).cuerpo.code).toBe('DEVOLUCION_MAYOR_AL_PAGO');
      expect((await devolver('1', 'USD')).cuerpo.code).toBe('DEVOLUCION_MAYOR_AL_PAGO');
      // Dos devoluciones a la vez no devuelven más de lo pagado.
      const dos = await Promise.all([devolver('40'), devolver('40')]);
      expect(dos.map((d) => d.status).sort()).toEqual([201, 409]);
      expect((await saldo()).pendiente).toBe('80.00');
      // Con una devolución hecha, el pago no se anula.
      const anular = (pagoId: string) => consola('POST', `/pagos/${pagoId}/anular`, { motivo });
      expect((await anular(uno.cuerpo.id)).cuerpo.code).toBe('DEVOLUCION_MAYOR_AL_PAGO');
      const devolucion = dos.find((d) => d.status === 201)?.cuerpo.id as string;
      const anuladas = await Promise.all([anular(devolucion), anular(devolucion)]);
      expect(anuladas.map((a) => a.status).sort()).toEqual([204, 409]);
      expect((await saldo()).pendiente).toBe('40.00');

      const cerrar = () =>
        consola('POST', `/suscripciones/${id}/pagos`, { tipo: 'saldado', motivo });
      const cerrado = await cerrar();
      expect(cerrado.status, cerrado.texto).toBe(201);
      expect(await saldo()).toMatchObject({ pendiente: '0.00', saldado: true });
      expect((await cerrar()).cuerpo.code).toBe('VALIDACION');
      expect((await listSuscripciones(org))[0]).toMatchObject({
        estado: 'activa',
        finAt: '2027-11-15T04:00:00.000Z',
      });
      const acciones = await base.sistema.db
        .select({ accion: bitacora.accion })
        .from(bitacora)
        .where(eq(bitacora.objetoNombre, 'Paga por partes'));
      expect(acciones.map((a) => a.accion).sort()).toEqual([
        'pago.annul',
        'pago.create',
        'pago.refund',
        'pago.settle',
      ]);
    });

    it('un extra tiene su propio saldo, y con pagos no se anula', async () => {
      const org = await createOrganizacion('Extra cobrado');
      const id = await addPlan(org, { precioAcordado: '100.00' });
      const extraId = (
        await dar(org, {
          tipo: 'eventos',
          cantidad: 1,
          suscripcionId: id,
          precioAcordado: '30.00',
          moneda: 'BOB',
        })
      ).cuerpo.id;
      const { id: pagoId } = (await pagar(id, { extraId, monto: '30' })).cuerpo;
      expect((await listExtras(org)).items[0].saldo.pendiente).toBe('0.00');
      expect((await listSuscripciones(org))[0].saldo.pendiente).toBe('100.00');
      const anular = () => consola('POST', `/extras/${extraId}/anular`, { motivo });
      expect((await anular()).cuerpo.code).toBe('EXTRA_CON_PAGOS');
      await consola('POST', `/pagos/${pagoId}/anular`, { motivo });
      expect((await anular()).status).toBe(204);
    });

    it('avisa si la referencia se repite, y se puede confirmar', async () => {
      const id = await addPlan(await createOrganizacion('Primera'), { precioAcordado: '100.00' });
      const otra = await addPlan(await createOrganizacion('Segunda'), { precioAcordado: '100.00' });
      const referencia = 'QR-0001';
      const primero = await pagar(id, { referencia });
      const repetido = await pagar(otra, { referencia: 'qr-0001' });
      expect(repetido.cuerpo).toMatchObject({
        code: 'REFERENCIA_REPETIDA',
        detail: 'Ya hay un pago con esa referencia: Primera, el 14/11/2026.',
      });
      expect((await pagar(otra, { referencia, metodo: 'efectivo' })).status).toBe(201);
      expect((await pagar(otra, { referencia, aceptaRepetida: true })).status).toBe(201);
      await consola('POST', `/pagos/${primero.cuerpo.id}/anular`, { motivo });
    });

    it('la página filtra, totaliza por moneda sin lo anulado y pagina; el CSV no lleva notas', async () => {
      const org = await createOrganizacion('Para la lista');
      const id = await addPlan(org, { precioAcordado: '100.00' });
      await pagar(id, { monto: '10.10', nota: 'Nota interna' });
      await pagar(id, { monto: '20.20', referencia: '=1+1' });
      await pagar(id, { monto: '5', moneda: 'USD', metodo: 'usdc', pagadoEl: '2026-11-01' });
      await pagar(id, { tipo: 'devolucion', monto: '0.30', motivo: 'Motivo interno' });
      const { id: mal } = (await pagar(id, { monto: '999' })).cuerpo;
      await consola('POST', `/pagos/${mal}/anular`, { motivo });
      const url = `/pagos?organizacionId=${org}`;
      const { cuerpo } = await consola('GET', url, undefined, soporte);
      expect(cuerpo.totales).toEqual([
        { moneda: 'BOB', pagado: '30.30', devuelto: '0.30', neto: '30.00' },
        { moneda: 'USD', pagado: '5.00', devuelto: '0.00', neto: '5.00' },
      ]);
      expect(cuerpo.items).toHaveLength(5);
      const [reciente] = (await consola('GET', `${url}&limit=1`)).cuerpo.items;
      expect(reciente).toMatchObject({ id: mal, anulado: { motivo } });
      const filtrado = await consola('GET', `${url}&metodo=usdc&hasta=2026-11-10`);
      expect(filtrado.cuerpo.items).toHaveLength(1);

      const csv = `/pagos/csv?organizacionId=${org}`;
      expect((await consola('GET', csv, undefined, soporte)).cuerpo.code).toBe('SIN_PERMISO');
      const { status, texto } = await consola('GET', csv);
      expect(status).toBe(200);
      expect(texto).toContain('20.20');
      expect(texto).toContain('Anulado');
      expect(texto).not.toMatch(/interna|interno/);
      // Una fórmula en la referencia no se ejecuta al abrirlo.
      expect(texto).not.toMatch(/(^|[,;"])=1\+1/m);
      expect(await base.sistema.db.$count(bitacora, eq(bitacora.accion, 'pago.export'))).toBe(1);
    });

    it('«Con saldo pendiente» cuenta la suscripción y los extras, sin lo saldado ni lo anulado', async () => {
      const crear = async (nombre: string, precioAcordado?: string) => {
        const org = await createOrganizacion(nombre);
        const suscripcionId = await addPlan(org, precioAcordado ? { precioAcordado } : {});
        return { org, suscripcionId };
      };
      const debe = await crear('Debe', '50.00');
      const pagada = await crear('Pagada', '60.00');
      await pagar(pagada.suscripcionId);
      const saldada = await crear('Saldada', '50.00');
      await consola('POST', `/suscripciones/${saldada.suscripcionId}/pagos`, {
        tipo: 'saldado',
        motivo,
      });
      const sinPrecio = await crear('Sin precio');
      const porExtra = await crear('Debe un extra');
      const extra = { tipo: 'eventos', cantidad: 1, precioAcordado: '5.00', moneda: 'BOB' };
      await dar(porExtra.org, { ...extra, suscripcionId: porExtra.suscripcionId });
      const anulado = await crear('Extra anulado');
      const { id } = (await dar(anulado.org, { ...extra, suscripcionId: anulado.suscripcionId }))
        .cuerpo;
      await consola('POST', `/extras/${id}/anular`, { motivo });
      const { cuerpo } = await consola('GET', '/suscripciones?conSaldo=true&limit=100');
      const ids = cuerpo.items.map((i: { organizacion: { id: string } }) => i.organizacion.id);
      expect(ids).toEqual(expect.arrayContaining([debe.org, porExtra.org]));
      for (const sin of [pagada, saldada, sinPrecio, anulado]) expect(ids).not.toContain(sin.org);
    });

    it('la base no deja cambiar ni borrar, y el dueño no ve lo ajeno ni lo interno', async () => {
      const org = await createOrganizacion('Con cuenta');
      const id = await addPlan(org, { precioAcordado: '100.00' });
      const { id: pagoId } = (await pagar(id, { nota: 'Nota interna' })).cuerpo;
      const { db } = base.sistema;
      await expect(
        db.update(pagosSuscripcion).set({ monto: '1' }).where(eq(pagosSuscripcion.id, pagoId)),
      ).rejects.toThrow();
      await expect(
        db.delete(pagosSuscripcion).where(eq(pagosSuscripcion.id, pagoId)),
      ).rejects.toThrow();
      const otra = await createOrganizacion('Otra');
      const verDesde = (organizacionId: string) =>
        withOrganizacion(base.app.db, organizacionId, (tx) =>
          tx.$count(pagosSuscripcion, eq(pagosSuscripcion.id, pagoId)),
        );
      expect([await verDesde(org), await verDesde(otra)]).toEqual([1, 0]);

      const plan = await pedir('GET', `/organizaciones/${org}/plan`, dueno);
      expect(plan.cuerpo.cuenta).toMatchObject({
        cargos: [{ concepto: 'Plan Comunidad', saldo: { pendiente: '40.00' } }],
        pagos: [{ id: pagoId, monto: '60.00', anulado: false }],
      });
      expect(plan.texto).not.toMatch(/interna|motivo|"nota"|registradoPor/);
      expect((await pedir('GET', `/organizaciones/${org}/plan`, coorganizador)).status).toBe(404);
      expect((await pagar(id, {}, soporte)).cuerpo.code).toBe('SIN_PERMISO');
    });
  });

  // Al final: mueven el reloj.
  describe('avisos y vencimientos (HU-M511 y HU-M512)', () => {
    it('los días los cambia el principal; el estado y la franja los siguen', async () => {
      const org = await createOrganizacion('Por vencer');
      const id = await addPlan(org, { desde: '2026-11-01', hasta: '2026-11-26' });
      const cambiar = (dias: number[], quien = principal) =>
        consola(
          'PUT',
          '/avisos-vencimiento',
          { dias, diasModulos: 7, maximoAprobacionesMes: null },
          quien,
        );
      const estado = async () => (await listSuscripciones(org))[0].estado;
      expect((await consola('GET', '/avisos-vencimiento')).cuerpo).toEqual({
        dias: [7, 3, 1],
        diasModulos: 7,
        maximoAprobacionesMes: null,
      });
      // Faltan 10 días para el 25/11, el último incluido.
      expect(await estado()).toBe('activa');
      expect((await cambiar([10, 2], admin)).cuerpo.code).toBe('SIN_PERMISO');
      expect((await cambiar([2, 10])).status).toBe(204);
      expect(await estado()).toBe('por_vencer');
      const lista = await consola('GET', '/suscripciones?estado=por_vencer&limit=100');
      expect(
        lista.cuerpo.items.map((i: { organizacion: { id: string } }) => i.organizacion.id),
      ).toContain(org);
      const franja = async () =>
        (await pedir('GET', `/organizaciones/${org}/plan`, dueno)).cuerpo.franja;
      expect(await franja()).toEqual({
        tipo: 'por_vencer',
        dias: 10,
        piloto: false,
        frenado: false,
        clave: `${id}:2026-11-25:10`,
      });
      // Con la renovación cargada no hay nada que avisar.
      await addPlan(org, { desde: '2026-11-26', hasta: '2027-11-26' });
      expect(await franja()).toBeNull();
      expect((await cambiar([7, 3, 1])).status).toBe(204);
    });

    it('vencida: lo publicado no abre, y al renovar sí; lo abierto sigue, y avisa a cada quien', async () => {
      const org = await createOrganizacion('Vencida');
      const ahora = api.reloj.now().getTime();
      const vieja = await addPlan(org, {
        codigo: 'programa',
        opcion: 'mensual',
        desde: '2026-10-16',
        hasta: '2026-11-16',
      });
      const inicio = new Date(ahora + 14 * HORA);
      const [enCurso, espera] = [
        await createBorrador(org, new Date(ahora + HORA), { finAt: new Date(ahora + 40 * HORA) }),
        await createBorrador(org, inicio),
      ];
      const publicados = [await publicar(enCurso), await publicar(espera)];
      // El segundo empieza después del fin: hasta renovar no se publica.
      expect(publicados.map((p) => p.status)).toEqual([200, 409]);
      await base.sistema.db
        .update(eventos)
        .set({ estado: 'publicado' })
        .where(eq(eventos.id, espera));
      await base.sistema.db
        .update(eventos)
        .set({ contratoId: 'C-DE-PRUEBA' })
        .where(eq(eventos.organizacionId, org));
      expect((await pedir('POST', `/eventos/${enCurso}/abrir`, dueno)).status).toBe(200);
      for (const eventoId of [enCurso, espera]) {
        await addRol(
          base,
          { organizacionId: org, eventoId } as EventoDePrueba,
          coorganizador,
          'coorganizador',
        );
      }

      api.reloj.advance(13 * HORA + 60_000); // 16/11, 00:01.
      await renovarSesiones();
      const franja = async (id: string, quien = dueno) =>
        (await pedir('GET', `/eventos/${id}`, quien)).cuerpo.suscripcion;
      const abrir = (quien = dueno) => pedir('POST', `/eventos/${espera}/abrir`, quien);
      const suyo = await abrir();
      expect(suyo.cuerpo.code).toBe('SUSCRIPCION_NO_ACTIVA');
      expect((await abrir(coorganizador)).cuerpo.detail).toContain('dueño');
      expect(await franja(espera)).toMatchObject({ tipo: 'vencida', frenado: true, clave: null });
      expect(await franja(espera, coorganizador)).toMatchObject({ tipo: 'vencida', piloto: false });
      // Uno en curso no se afecta: se le dice solo al dueño.
      expect(await franja(enCurso)).toMatchObject({ tipo: 'vencida', frenado: false });
      expect(await franja(enCurso, coorganizador)).toBeNull();
      const [abierto] = await base.sistema.db.select().from(eventos).where(eq(eventos.id, enCurso));
      expect(abierto?.estado).toBe('en_curso');

      const renovada = await consola('POST', `/suscripciones/${vieja}/renovar`, {
        planVersionId: await getVersion('programa'),
        opcion: 'mensual',
      });
      expect(renovada.status, renovada.texto).toBe(201);
      const listo = await abrir();
      expect(listo.status, listo.texto).toBe(200);
      expect(await franja(espera)).toBeNull();
    });

    it('la lista de eventos de la consola marca lo que no pudo iniciar', async () => {
      const org = await createOrganizacion('Sin iniciar');
      await addPlan(org, { desde: '2026-10-01', hasta: '2026-11-10' });
      const ahora = api.reloj.now().getTime();
      const frenado = await createBorrador(org, new Date(ahora - HORA), { estado: 'publicado' });
      const futuro = await createBorrador(org, new Date(ahora + DIA), { estado: 'publicado' });
      const { cuerpo } = await consola('GET', `/eventos?organizacionId=${org}`);
      const marca = (id: string) =>
        cuerpo.items.find((e: { id: string }) => e.id === id)?.sinIniciar;
      expect([marca(frenado), marca(futuro)]).toEqual([true, false]);
    });

    it('Piloto no se renueva: se cambia a otro plan', async () => {
      const org = await createOrganizacion('Con piloto');
      const piloto = await addPlan(org, { codigo: 'piloto', desde: '2026-11-01' });
      const datos = { planVersionId: await getVersion('comunidad'), opcion: 'mensual' };
      expect((await consola('POST', `/suscripciones/${piloto}/renovar`, datos)).cuerpo.code).toBe(
        'PLAN_NO_DISPONIBLE',
      );
      const nueva = await consola('POST', `/suscripciones/${piloto}/cambiar-plan`, {
        ...datos,
        motivo,
      });
      expect(nueva.status, nueva.texto).toBe(201);
    });

    it('a quien terminó su piloto no le habla de renovar', async () => {
      const org = await createOrganizacion('Piloto terminado');
      await addPlan(org, { codigo: 'piloto', desde: '2026-10-01', hasta: '2026-11-10' });
      const evento = await createBorrador(org, new Date(api.reloj.now().getTime() + HORA), {
        estado: 'publicado',
        contratoId: 'C-DE-PRUEBA',
      });
      const { cuerpo } = await pedir('POST', `/eventos/${evento}/abrir`, dueno);
      expect(cuerpo).toMatchObject({
        code: 'SUSCRIPCION_NO_ACTIVA',
        detail: 'Tu acceso piloto terminó. Elige un plan para continuar.',
      });
    });

    it('suspender y cancelar avisan al dueño; Pasitos no manda dos avisos por lo mismo', async () => {
      const org = await createOrganizacion('Se suspende');
      const id = await addPlan(org);
      await consola('POST', `/suscripciones/${id}/suspender`, { motivo });
      expect(await countCorreos('suscripcion_suspendida', id)).toBe(1);
      await consola('POST', `/suscripciones/${id}/reactivar`, { motivo });
      await consola('POST', `/suscripciones/${id}/cancelar`, {
        motivo,
        confirmacion: 'Se suspende',
        cancelarRenovacion: false,
      });
      expect(await countCorreos('suscripcion_cancelada', id)).toBe(1);
      const correos = await base.sistema.db
        .select({ datos: enviosCorreo.datos })
        .from(enviosCorreo)
        .where(eq(enviosCorreo.refId, id));
      expect(JSON.stringify(correos)).not.toContain(motivo);
    });
  });
});
