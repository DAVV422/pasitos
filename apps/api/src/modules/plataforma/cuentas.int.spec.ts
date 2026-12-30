import { Writable } from 'node:stream';
import { and, eq, isNull } from 'drizzle-orm';
import {
  asistentes,
  bitacora,
  enviosCorreo,
  miembrosEvento,
  miembrosOrganizacion,
  sessions,
  sponsors,
  tokens,
  usuarios,
} from '@pasitos/db';
import { startBaseDePrueba, type BaseDePrueba } from '@pasitos/db/pruebas';
import { uuidv7 } from 'uuidv7';
import { seedUsuario, startApiDePrueba, type ApiDePrueba } from '../../pruebas/api-de-prueba';
import {
  addRol,
  createEventoDePrueba,
  createPersonaConSesion,
  type EventoDePrueba,
  type PersonaDePrueba,
} from '../../pruebas/equipo-de-prueba';
import { createTokenAleatorio } from '../auth/auth.repository';

const PASSWORD = 'una frase larga de prueba';

/** Las cuentas en la consola, con PostgreSQL real (HU-M501 a HU-M503). Requiere Docker. */
describe('Cuentas en la consola (HU-M501 a HU-M503)', () => {
  let base: BaseDePrueba;
  let api: ApiDePrueba;
  let registros = '';
  let superadmin: PersonaDePrueba;
  let admin: PersonaDePrueba;
  let soporte: PersonaDePrueba;
  let maria: PersonaDePrueba;
  let luis: PersonaDePrueba;
  let eventoA: EventoDePrueba;
  let eventoB: EventoDePrueba;

  beforeAll(async () => {
    base = await startBaseDePrueba();
    api = await startApiDePrueba(base, {
      destinoLogs: new Writable({
        write(trozo, _codificacion, listo) {
          registros += String(trozo);
          listo();
        },
      }),
    });
    const ahora = api.reloj.now();
    const crear = (nombre: string, rolPlataforma?: 'superadmin' | 'admin' | 'soporte') =>
      createPersonaConSesion(base, nombre, ahora, rolPlataforma ? { rolPlataforma } : {});
    superadmin = await crear('Super Admin', 'superadmin');
    admin = await crear('Ada Admin', 'admin');
    soporte = await crear('Sofía Soporte', 'soporte');
    maria = await createPersonaConSesion(base, 'María Núñez', ahora, {
      email: 'maria.nunez@example.com',
    });
    luis = await crear('Luis Condori');
    eventoA = await createEventoDePrueba(base, { nombre: 'Evento A', estado: 'en_curso' });
    eventoB = await createEventoDePrueba(base, { nombre: 'Evento B' });
    // María es dueña de la organización A y registradora en un evento de la B.
    await addRol(base, eventoA, maria, 'dueno');
    await addRol(base, eventoB, maria, 'registrador');
    await addRol(base, eventoA, luis, 'registrador');
  }, 180_000);

  afterAll(async () => {
    await api?.close();
    await base?.stop();
  });

  function pedir(
    method: 'GET' | 'POST' | 'PATCH',
    url: string,
    quien: PersonaDePrueba | null,
    body?: object,
  ) {
    return api.app.inject({
      method,
      url: `/api/v1${url}`,
      ...(quien ? { headers: { cookie: quien.cookie } } : {}),
      ...(body ? { payload: body } : {}),
    });
  }

  async function search(filtros: object): Promise<{ nombre: string; id: string }[]> {
    const respuesta = await pedir('POST', '/plataforma/usuarios/buscar', soporte, filtros);
    expect(respuesta.statusCode).toBe(200);
    return respuesta.json().items;
  }
  const nombres = async (filtros: object) => (await search(filtros)).map((c) => c.nombre);

  describe('lista (HU-M501)', () => {
    it('busca por parte del nombre o del correo, sin tildes ni mayúsculas', async () => {
      expect(await nombres({ q: 'nunez' })).toEqual(['María Núñez']);
      expect(await nombres({ q: 'NÚÑ' })).toEqual(['María Núñez']);
      expect(await nombres({ q: 'maria.nun' })).toEqual(['María Núñez']);
      // `%` y `_` son texto, no comodines.
      expect(await nombres({ q: '%%' })).toEqual([]);
      const corta = await pedir('POST', '/plataforma/usuarios/buscar', soporte, { q: 'n' });
      expect(corta.json().code).toBe('VALIDACION');
    });

    it('dice dónde participa cada cuenta', async () => {
      const [fila] = await search({ q: 'nunez' });
      expect(fila).toMatchObject({
        organizaciones: 1,
        eventos: 1,
        estado: 'activa',
        segundoFactor: true,
        rolPlataforma: null,
      });
      expect(fila).not.toHaveProperty('password_hash');
    });

    it('rol y organización se cumplen en la misma participación', async () => {
      expect(await nombres({ rol: 'registrador' })).toEqual(['Luis Condori', 'María Núñez']);
      // María es de la organización A, pero ahí es dueña: no es registradora de A.
      const enA = { organizacionId: eventoA.organizacionId };
      expect(await nombres({ rol: 'registrador', ...enA })).toEqual(['Luis Condori']);
      expect(await nombres({ rol: 'dueno', ...enA })).toEqual(['María Núñez']);
      expect(await nombres(enA)).toEqual(['Luis Condori', 'María Núñez']);
      expect(await nombres({ rol: 'soporte' })).toEqual(['Sofía Soporte']);
      expect(await nombres({ rol: 'soporte', ...enA })).toEqual([]);
    });

    it('filtra por estado de la cuenta', async () => {
      await base.sistema.db.insert(usuarios).values([
        { id: uuidv7(), email: 'pendiente@example.com', nombre: 'Pía Pendiente' },
        {
          id: uuidv7(),
          email: 'bloqueada@example.com',
          nombre: 'Bea Bloqueada',
          passwordHash: 'x',
          estado: 'bloqueado',
        },
      ]);
      expect(await nombres({ estado: 'pendiente' })).toEqual(['Pía Pendiente']);
      expect(await nombres({ estado: 'bloqueada' })).toEqual(['Bea Bloqueada']);
      expect(await nombres({ estado: 'activa', q: 'bea' })).toEqual([]);
    });

    it('pagina sin repetir ni saltar personas con el mismo nombre', async () => {
      await base.sistema.db.insert(usuarios).values(
        Array.from({ length: 7 }, (_, i) => ({
          id: uuidv7(),
          email: `igual${i}@example.com`,
          nombre: 'Nombre Repetido',
        })),
      );
      const vistos: string[] = [];
      let cursor: string | null = null;
      do {
        const respuesta = await pedir('POST', '/plataforma/usuarios/buscar', soporte, {
          q: 'repetido',
          limit: 3,
          ...(cursor ? { cursor } : {}),
        });
        const cuerpo = respuesta.json();
        vistos.push(...cuerpo.items.map((c: { id: string }) => c.id));
        cursor = cuerpo.pagination.nextCursor;
      } while (cursor);
      expect(vistos).toHaveLength(7);
      expect(new Set(vistos).size).toBe(7);
    });

    it('ningún asistente aparece', async () => {
      const [asistente] = await base.sistema.db
        .select({ nombre: asistentes.nombre })
        .from(asistentes)
        .limit(1);
      expect(asistente?.nombre).toBe('Invitada de prueba');
      expect(await nombres({ q: 'Invitada de prueba' })).toEqual([]);
    });

    it('sin rol de plataforma, 404; y lo buscado no queda en los registros', async () => {
      const ajeno = await pedir('POST', '/plataforma/usuarios/buscar', luis, { q: 'nunez' });
      expect(ajeno.statusCode).toBe(404);
      await search({ q: 'texto-que-no-se-registra' });
      expect(registros).toContain('/plataforma/usuarios/buscar');
      expect(registros).not.toContain('texto-que-no-se-registra');
    });
  });

  describe('ficha (HU-M502)', () => {
    it('muestra las dos participaciones, las sesiones y ningún secreto', async () => {
      const respuesta = await pedir('GET', `/plataforma/usuarios/${maria.usuarioId}`, soporte);
      expect(respuesta.statusCode).toBe(200);
      expect(respuesta.json()).toMatchObject({
        nombre: 'María Núñez',
        estado: 'activa',
        enEsperaHasta: null,
        segundoFactor: { appDeCodigos: true, passkeys: 0 },
        organizaciones: [{ id: eventoA.organizacionId, participa: true, eventos: 1 }],
        eventosEnCurso: [{ id: eventoA.eventoId, nombre: 'Evento A' }],
        eventos: 1,
        historial: [],
      });
      expect(respuesta.json().sesiones).toHaveLength(1);
      expect(respuesta.body).not.toMatch(/hash|secret|token|cifrad|sin-uso-en-pruebas/i);
      const eventos = await pedir(
        'GET',
        `/plataforma/usuarios/${maria.usuarioId}/eventos`,
        soporte,
      );
      expect(eventos.json().items).toEqual([
        expect.objectContaining({ nombre: 'Evento B', rol: 'registrador', participa: true }),
      ]);
    });

    it('un rol revocado sale como que ya no participa; si volvió, vale el vigente', async () => {
      const persona = await createPersonaConSesion(base, 'Rita Revocada', api.reloj.now());
      const viejo = await addRol(base, eventoA, persona, 'registrador');
      await base.sistema.db
        .update(miembrosEvento)
        .set({ estado: 'revocado' })
        .where(eq(miembrosEvento.id, viejo ?? ''));
      const url = `/plataforma/usuarios/${persona.usuarioId}/eventos`;
      expect((await pedir('GET', url, soporte)).json().items).toEqual([
        expect.objectContaining({ rol: 'registrador', participa: false }),
      ]);
      const nuevo = await addRol(base, eventoA, persona, 'financiador');
      const [sponsor] = await base.sistema.db
        .select({ id: sponsors.id })
        .from(sponsors)
        .where(eq(sponsors.eventoId, eventoA.eventoId));
      await base.sistema.db
        .update(miembrosEvento)
        .set({ sponsorId: sponsor?.id ?? null })
        .where(eq(miembrosEvento.id, nuevo ?? ''));
      expect((await pedir('GET', url, soporte)).json().items).toEqual([
        expect.objectContaining({
          rol: 'financiador',
          participa: true,
          sponsor: 'Sponsor de prueba',
        }),
      ]);
    });

    it('los eventos se paginan del más reciente al más viejo', async () => {
      const persona = await createPersonaConSesion(base, 'Pablo Páginas', api.reloj.now());
      for (let i = 0; i < 3; i++) {
        const evento = await createEventoDePrueba(base, { nombre: `Mismo inicio ${i}` });
        await addRol(base, evento, persona, 'registrador');
      }
      const url = `/plataforma/usuarios/${persona.usuarioId}/eventos?limit=2`;
      const primera = (await pedir('GET', url, soporte)).json();
      const segunda = (
        await pedir('GET', `${url}&cursor=${primera.pagination.nextCursor}`, soporte)
      ).json();
      const ids = [...primera.items, ...segunda.items].map((e: { id: string }) => e.id);
      expect(new Set(ids).size).toBe(3);
      expect(segunda.pagination.nextCursor).toBeNull();
    });

    it('un id que no existe responde 404, y sin rol de plataforma también', async () => {
      const nadie = uuidv7();
      for (const url of [
        `/plataforma/usuarios/${nadie}`,
        `/plataforma/usuarios/${nadie}/eventos`,
      ]) {
        expect((await pedir('GET', url, soporte)).statusCode).toBe(404);
      }
      expect((await pedir('GET', `/plataforma/usuarios/${maria.usuarioId}`, luis)).statusCode).toBe(
        404,
      );
    });
  });

  describe('bloquear (HU-M503)', () => {
    const bloquear = (quien: PersonaDePrueba, id: string, estado = 'bloqueado') =>
      pedir('PATCH', `/plataforma/usuarios/${id}/estado`, quien, {
        estado,
        motivo: 'motivo reservado de prueba',
      });

    it('corta el acceso al instante, anula sus enlaces y al desbloquear conserva sus roles', async () => {
      const email = 'bloquear@example.com';
      const id = await seedUsuario(base, {
        email,
        password: PASSWORD,
        nombre: 'Blas Bloqueado',
        dueno: true,
      });
      const { token, hash } = createTokenAleatorio();
      await base.sistema.db.insert(sessions).values({
        id: uuidv7(),
        tipo: 'usuario',
        usuarioId: id,
        tokenHash: hash,
        ultimoUsoAt: api.reloj.now(),
        expiraAt: new Date(api.reloj.now().getTime() + 86_400_000),
      });
      const persona = { usuarioId: id, cookie: `px_equipo=${token}` };
      expect((await pedir('GET', '/auth/yo', persona)).statusCode).toBe(200);
      const enlace = createTokenAleatorio();
      await base.sistema.db.insert(tokens).values({
        id: uuidv7(),
        proposito: 'restablecer_password',
        refId: id,
        tokenHash: enlace.hash,
        expiraAt: new Date(api.reloj.now().getTime() + 86_400_000),
      });

      expect((await bloquear(superadmin, id)).statusCode).toBe(204);
      // Repetir no deja otra fila ni otro correo.
      expect((await bloquear(superadmin, id)).statusCode).toBe(204);

      expect((await pedir('GET', '/auth/yo', persona)).statusCode).toBe(401);
      const entrar = await pedir('POST', '/auth/login', null, { email, password: PASSWORD });
      expect(entrar.json().code).toBe('CREDENCIALES_INVALIDAS');
      const restablecer = await pedir('POST', '/auth/password/restablecer', null, {
        token: enlace.token,
        password: 'otra frase larga de prueba',
      });
      expect(restablecer.json().code).toBe('ENLACE_VENCIDO');

      const correos = await base.sistema.db
        .select()
        .from(enviosCorreo)
        .where(eq(enviosCorreo.destinatario, email));
      expect(correos.map((c) => c.tipo)).toEqual(['cuenta_bloqueada_por_pasitos']);
      expect(JSON.stringify(correos)).not.toContain('motivo reservado');
      const filas = await base.sistema.db.select().from(bitacora).where(eq(bitacora.objetoId, id));
      expect(filas).toHaveLength(1);
      expect(filas[0]).toMatchObject({
        accion: 'usuario.block',
        despues: { estado: 'bloqueado', motivo: 'motivo reservado de prueba' },
      });
      expect(registros).not.toContain('motivo reservado');
      const ficha = await pedir('GET', `/plataforma/usuarios/${id}`, soporte);
      expect(ficha.json()).toMatchObject({
        estado: 'bloqueada',
        sesiones: [],
        historial: [{ texto: 'Bloqueó una cuenta', motivo: 'motivo reservado de prueba' }],
      });

      // El intento de entrar sumó un fallo: desbloquear lo pone en cero.
      expect((await bloquear(superadmin, id, 'activo')).statusCode).toBe(204);
      const [cuenta] = await base.sistema.db.select().from(usuarios).where(eq(usuarios.id, id));
      expect(cuenta).toMatchObject({ estado: 'activo', intentosFallidos: 0, bloqueadoHasta: null });
      expect((await pedir('GET', '/auth/yo', persona)).statusCode).toBe(401);
      expect(
        (await pedir('POST', '/auth/login', null, { email, password: PASSWORD })).statusCode,
      ).toBe(200);
      expect(
        await base.sistema.db.$count(
          miembrosOrganizacion,
          and(eq(miembrosOrganizacion.usuarioId, id), eq(miembrosOrganizacion.estado, 'activo')),
        ),
      ).toBe(1);
    });

    it('una cuenta bloqueada que no terminó de crearse no acepta su invitación', async () => {
      const email = 'invitada.bloqueada@example.com';
      const { id } = (
        await pedir('POST', '/plataforma/usuarios', superadmin, {
          email,
          nombre: 'Ivo Invitado',
          rol: 'soporte',
        })
      ).json();
      const [envio] = await base.sistema.db
        .select({ datos: enviosCorreo.datos })
        .from(enviosCorreo)
        .where(eq(enviosCorreo.destinatario, email));
      const token = (envio?.datos as { enlace: string }).enlace.split('/').at(-1);
      expect((await bloquear(superadmin, id)).statusCode).toBe(204);
      const aceptar = await pedir('POST', `/auth/invitaciones/${token}/aceptar`, null, {
        nombre: 'Ivo Invitado',
        password: PASSWORD,
        aceptaTerminos: true,
      });
      expect(aceptar.json().code).toBe('ENLACE_VENCIDO');
      const [cuenta] = await base.sistema.db.select().from(usuarios).where(eq(usuarios.id, id));
      expect(cuenta?.passwordHash).toBeNull();
    });

    it('nadie más bloquea; ni a uno mismo ni al administrador principal', async () => {
      for (const quien of [admin, soporte]) {
        const respuesta = await bloquear(quien, luis.usuarioId);
        expect(respuesta.statusCode).toBe(403);
        expect(respuesta.json().code).toBe('SIN_PERMISO');
      }
      expect((await bloquear(superadmin, superadmin.usuarioId)).json().code).toBe(
        'ROL_NO_PERMITIDO',
      );
      expect((await bloquear(superadmin, uuidv7())).statusCode).toBe(404);
      const sinMotivo = await pedir(
        'PATCH',
        `/plataforma/usuarios/${luis.usuarioId}/estado`,
        superadmin,
        { estado: 'bloqueado' },
      );
      expect(sinMotivo.json().code).toBe('VALIDACION');
      expect(
        await base.sistema.db.$count(
          sessions,
          and(eq(sessions.usuarioId, luis.usuarioId), isNull(sessions.revocadaAt)),
        ),
      ).toBe(1);
    });
  });
});
