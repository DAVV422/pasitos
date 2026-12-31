import { and, desc, eq } from 'drizzle-orm';
import {
  accesosPasitos,
  asistentes,
  bitacora,
  enviosCorreo,
  eventos,
  usuarios,
  withOrganizacion,
} from '@pasitos/db';
import { startBaseDePrueba, type BaseDePrueba } from '@pasitos/db/pruebas';
import { listRutas } from '../../common/permisos/rutas';
import { startApiDePrueba, type ApiDePrueba } from '../../pruebas/api-de-prueba';
import {
  addConexionDePrueba,
  addInvitado,
  addMovimientoDePrueba,
  addRol,
  createEventoDePrueba,
  createPersonaConSesion,
  createRecursoDePrueba,
  type EventoDePrueba,
  type PersonaDePrueba,
} from '../../pruebas/equipo-de-prueba';
import { runV9 } from '../../pruebas/v9';

const HORA_MS = 3_600_000;
const MOTIVO = 'Nos pidieron ayuda con un reto.';

/**
 * Pasitos en el evento de un cliente (HU-M516 y HU-M517), con PostgreSQL real. Requiere Docker.
 */
describe('Pasitos en el evento de un cliente (HU-M516 y HU-M517)', () => {
  let base: BaseDePrueba;
  let api: ApiDePrueba;
  let superadmin: PersonaDePrueba;
  let admin: PersonaDePrueba;
  let soporte: PersonaDePrueba;
  let duena: PersonaDePrueba;
  let evento: EventoDePrueba;

  beforeAll(async () => {
    base = await startBaseDePrueba();
    api = await startApiDePrueba(base);
    superadmin = await crear('Super Admin', 'superadmin');
    admin = await crear('Ada Admin', 'admin');
    soporte = await crear('Sofía Soporte', 'soporte');
    duena = await crear('Dora Dueña');
    evento = await createEvento();
    await base.sistema.db
      .update(asistentes)
      .set({ email: 'invitada.secreta@example.com', celular: '+59171234567' })
      .where(eq(asistentes.eventoId, evento.eventoId));
  }, 180_000);

  afterAll(async () => {
    await api?.close();
    await base?.stop();
  });

  function crear(nombre: string, rolPlataforma?: 'superadmin' | 'admin' | 'soporte') {
    return createPersonaConSesion(
      base,
      nombre,
      api.reloj.now(),
      rolPlataforma ? { rolPlataforma } : {},
    );
  }

  /** Un evento de la dueña; con contrato, para poder cerrarlo. */
  async function createEvento(estado = 'en_curso') {
    const nuevo = await createEventoDePrueba(base, { nombre: 'Feria del cliente', estado });
    await base.sistema.db
      .update(eventos)
      .set({ contratoId: `C${nuevo.eventoId.replaceAll('-', '').toUpperCase()}` })
      .where(eq(eventos.id, nuevo.eventoId));
    await addRol(base, nuevo, duena, 'dueno');
    return nuevo;
  }

  function pedir(
    method: 'GET' | 'POST' | 'PATCH',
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

  const open = (quien: PersonaDePrueba, eventoId: string, motivo?: string) =>
    pedir('POST', `/plataforma/eventos/${eventoId}/acceso`, quien, motivo ? { motivo } : {});

  async function findUltima(eventoId: string, accion: string) {
    const [fila] = await base.sistema.db
      .select()
      .from(bitacora)
      .where(and(eq(bitacora.eventoId, eventoId), eq(bitacora.accion, accion)))
      .orderBy(desc(bitacora.id))
      .limit(1);
    return fila;
  }

  describe('ficha y acceso (HU-M516)', () => {
    it('la ficha muestra el evento, su dueña, su equipo y sus dispositivos', async () => {
      const respuesta = await pedir('GET', `/plataforma/eventos/${evento.eventoId}`, soporte);
      expect(respuesta.statusCode).toBe(200);
      expect(respuesta.json()).toMatchObject({
        nombre: 'Feria del cliente',
        estado: 'en_curso',
        dueno: { nombre: 'Dora Dueña', estado: 'activo' },
        dia: { asistencia: { presentes: 0, total: 1 }, participacion: { canjes: 0 } },
        sponsors: [{ nombre: 'Sponsor de prueba' }],
        dispositivos: [
          { tipo: 'pantalla', nombre: 'Tablet Sala A' },
          { tipo: 'mesa', nombre: 'Mesa 1' },
        ],
        acceso: null,
      });
      expect((await pedir('GET', `/plataforma/eventos/${evento.eventoId}`, duena)).statusCode).toBe(
        404,
      );
    });

    it('la lista se busca por nombre y se filtra por estado, tipo y organización', async () => {
      const buscar = async (consulta: string) =>
        (await pedir('GET', `/plataforma/eventos?${consulta}`, soporte)).json().items.length;
      expect(await buscar('q=feria')).toBe(1);
      expect(await buscar('q=%25%25')).toBe(0);
      expect(await buscar(`organizacionId=${evento.organizacionId}&estado=en_curso`)).toBe(1);
      expect(await buscar('q=feria&tipo=demo')).toBe(0);
    });

    it('sin acceso, 404; sin motivo no se abre; con motivo, el organizador lo ve', async () => {
      const url = `/eventos/${evento.eventoId}`;
      expect((await pedir('GET', url, soporte)).statusCode).toBe(404);
      expect((await open(soporte, evento.eventoId)).json().code).toBe('VALIDACION');
      const abierto = await open(soporte, evento.eventoId, MOTIVO);
      expect(abierto.json()).toEqual({
        rolPropio: false,
        venceAt: new Date(api.reloj.now().getTime() + 8 * HORA_MS).toISOString(),
      });
      expect((await pedir('GET', url, soporte)).json()).toMatchObject({
        miRol: 'pasitos',
        miDaRetos: false,
      });
      const { items } = (await pedir('GET', `${url}/bitacora`, duena)).json();
      expect(items[0]).toMatchObject({
        quien: { nombre: 'Sofía Soporte', rol: 'Pasitos' },
        texto: 'Abrió el evento en modo lectura',
        despues: { motivo: MOTIVO },
      });
      // Y queda también en la bitácora de la consola.
      const consola = (await pedir('GET', '/plataforma/bitacora', admin)).json().items;
      expect(consola[0].accion).toBe('evento.acceso_pasitos');
    });

    it('con un acceso vigente no pide el motivo ni crea otro', async () => {
      expect((await open(soporte, evento.eventoId)).statusCode).toBe(200);
      const filas = await base.sistema.db
        .select()
        .from(accesosPasitos)
        .where(eq(accesosPasitos.eventoId, evento.eventoId));
      expect(filas).toHaveLength(1);
      // El acceso es de quien lo pidió: no abre el evento a otra persona de Pasitos.
      expect((await pedir('GET', `/eventos/${evento.eventoId}`, admin)).statusCode).toBe(404);
    });

    it('cada ruta: solo las marcadas responden, y ninguna escribe', async () => {
      const { resultados } = await runV9(
        api.app,
        [{ nombre: 'Pasitos', cookie: soporte.cookie, rol: 'pasitos' }],
        {
          eventoId: evento.eventoId,
          recursos: {
            ...evento.recursos,
            miembros: await addInvitado(base, evento),
            movimientos: await addMovimientoDePrueba(base, evento),
            conexiones: await addConexionDePrueba(base, evento),
            personas: await createRecursoDePrueba(base, evento, 'personas'),
          },
          parametros: {
            asistenteId: evento.recursos.asistentes,
            sponsorId: evento.recursos.sponsors,
            numero: '1',
            variante: '400',
          },
        },
      );
      expect(resultados.filter((r) => r.esperado !== r.obtenido)).toEqual([]);
      expect(resultados.filter((r) => r.esperado === 'pasa').length).toBeGreaterThan(20);
      const abiertas = listRutas(api.app).filter((r) => r.accesoPasitos);
      expect(abiertas.every((r) => r.metodo === 'GET')).toBe(true);
    }, 120_000);

    it('el correo y el celular de los invitados nunca salen completos', async () => {
      const abiertas = listRutas(api.app).filter((r) => r.accesoPasitos);
      const recursos: Record<string, string> = evento.recursos;
      for (const ruta of abiertas) {
        const url = ruta.ruta.replace(/:(\w+)/g, (_, nombre: string) =>
          nombre === 'eventoId'
            ? evento.eventoId
            : nombre === 'sponsorId'
              ? evento.recursos.sponsors
              : nombre === 'numero'
                ? '1'
                : (recursos[ruta.permiso?.recurso ?? ''] ?? ''),
        );
        const { payload } = await pedir('GET', url, soporte);
        expect(payload, url).not.toContain('invitada.secreta');
        expect(payload, url).not.toContain('71234567');
      }
      const lista = await pedir('GET', `/eventos/${evento.eventoId}/asistentes`, soporte);
      expect(lista.json().items[0].email).toContain('@example.com');
      expect(lista.json().items[0].celular).toContain('4567');
    });

    it('con un rol propio en el evento usa ese rol y no el acceso', async () => {
      const otro = await createEvento();
      await addRol(base, otro, admin, 'coorganizador');
      expect((await open(admin, otro.eventoId)).json()).toEqual({ rolPropio: true, venceAt: null });
      expect((await pedir('GET', `/eventos/${otro.eventoId}`, admin)).json().miRol).toBe(
        'coorganizador',
      );
      expect(await findUltima(otro.eventoId, 'evento.acceso_pasitos')).toBeUndefined();
    });

    it('quitarle el rol de Pasitos corta el acceso en el siguiente pedido', async () => {
      const breve = await crear('Bruno Breve', 'soporte');
      await open(breve, evento.eventoId, MOTIVO);
      const url = `/eventos/${evento.eventoId}`;
      expect((await pedir('GET', url, breve)).statusCode).toBe(200);
      await base.sistema.db
        .update(usuarios)
        .set({ rolPlataforma: null })
        .where(eq(usuarios.id, breve.usuarioId));
      expect((await pedir('GET', url, breve)).statusCode).toBe(404);
    });

    it('vencido, vuelve a responder 404 y a pedir el motivo', async () => {
      await base.sistema.db
        .update(accesosPasitos)
        .set({ venceAt: api.reloj.now() })
        .where(eq(accesosPasitos.usuarioId, soporte.usuarioId));
      expect((await pedir('GET', `/eventos/${evento.eventoId}`, soporte)).statusCode).toBe(404);
      expect((await open(soporte, evento.eventoId)).json().code).toBe('VALIDACION');
    });

    it('la conexión del API no puede leer los accesos', async () => {
      await expect(
        withOrganizacion(base.app.db, evento.organizacionId, (tx) =>
          tx.select().from(accesosPasitos),
        ),
      ).rejects.toThrow();
    });
  });

  describe('pausar y cerrar (HU-M517)', () => {
    const motivo = 'Una pantalla muestra un QR que no corresponde.';
    const pause = (quien: PersonaDePrueba, id: string, body: object = { motivo }) =>
      pedir('POST', `/plataforma/eventos/${id}/pausar`, quien, body);
    const close = (quien: PersonaDePrueba, id: string, body: object) =>
      pedir('POST', `/plataforma/eventos/${id}/cerrar`, quien, body);
    const listCorreos = (id: string) =>
      base.sistema.db.select().from(enviosCorreo).where(eq(enviosCorreo.refId, id));

    it('soporte no puede, y sin un motivo de 10 letras tampoco', async () => {
      const { eventoId } = await createEvento();
      expect((await pause(soporte, eventoId)).statusCode).toBe(403);
      expect((await close(soporte, eventoId, { motivo, confirmacion: 'CERRAR' })).statusCode).toBe(
        403,
      );
      expect((await pause(admin, eventoId, { motivo: 'corto' })).json().code).toBe('VALIDACION');
      expect((await close(admin, eventoId, { confirmacion: 'CERRAR' })).json().code).toBe(
        'VALIDACION',
      );
      expect((await close(admin, eventoId, { motivo, confirmacion: 'si' })).json().code).toBe(
        'CONFIRMACION_INVALIDA',
      );
      expect(await listCorreos(eventoId)).toHaveLength(0);
    });

    it('pausa, le avisa a la dueña con el motivo, y ella puede reanudar', async () => {
      const { eventoId } = await createEvento();
      expect((await pause(admin, eventoId)).statusCode).toBe(204);
      expect(await findUltima(eventoId, 'evento.pause')).toMatchObject({
        actorNombre: 'Ada Admin',
        actorRol: 'Pasitos',
        antes: { estado: 'en_curso' },
        despues: { estado: 'pausado', motivo },
      });
      const correos = await listCorreos(eventoId);
      expect(correos).toHaveLength(1);
      expect(correos[0]).toMatchObject({
        tipo: 'evento_pausado_por_pasitos',
        datos: { nombre: 'Dora Dueña', motivo },
      });
      const reanudado = await pedir('POST', `/eventos/${eventoId}/reanudar`, duena);
      expect(reanudado.json().estado).toBe('en_curso');
    });

    it('dos pausas a la vez: una sola vale y sale un solo correo', async () => {
      const { eventoId } = await createEvento();
      const estados = (await Promise.all([pause(admin, eventoId), pause(superadmin, eventoId)]))
        .map((r) => (r.statusCode === 204 ? 'ok' : r.json().code))
        .sort();
      expect(estados).toEqual(['TRANSICION_NO_PERMITIDA', 'ok']);
      expect(await listCorreos(eventoId)).toHaveLength(1);
    });

    it.each(['publicado', 'en_curso', 'pausado'])('cierra desde %s', async (estado) => {
      const { eventoId } = await createEvento(estado);
      const previa = await pedir(
        'GET',
        `/plataforma/eventos/${eventoId}/cierre/vista-previa`,
        admin,
      );
      expect(previa.json()).toMatchObject({ personasConSaldo: 0, fotosSinRevisar: 1 });
      const respuesta = await close(admin, eventoId, { motivo, confirmacion: 'CERRAR' });
      expect(respuesta.json()).toMatchObject({ estado: 'cerrado' });
      expect(await findUltima(eventoId, 'evento.close')).toMatchObject({
        actorRol: 'Pasitos',
        antes: { estado },
        despues: { estado: 'cerrado', origen: 'pasitos', motivo },
      });
      expect((await listCorreos(eventoId)).map((c) => c.tipo)).toEqual([
        'evento_cerrado_por_pasitos',
      ]);
      const cierre = (await pedir('GET', `/eventos/${eventoId}/cierre`, duena)).json();
      expect(cierre.cerradoPor).toMatch(/, de Pasitos$/);
      expect(cierre.cierreEstado).toBe('sellando');
    });

    it('un borrador o un evento cerrado no se pausa ni se cierra', async () => {
      const borrador = await createEvento('borrador');
      const cerrado = await createEvento('cerrado');
      for (const { eventoId } of [borrador, cerrado]) {
        expect((await pause(admin, eventoId)).json().code).toBe('TRANSICION_NO_PERMITIDA');
        const intento = await close(admin, eventoId, { motivo, confirmacion: 'CERRAR' });
        expect(intento.json().code).toBe('TRANSICION_NO_PERMITIDA');
      }
    });
  });
});
