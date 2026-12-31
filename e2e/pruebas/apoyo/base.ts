import { execSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Algorithm, hash } from '@node-rs/argon2';
import { Client } from 'pg';
import { uuidv7 } from 'uuidv7';
// Las semillas no se exportan en `@pasitos/db`, para que no lleguen al servidor.
// eslint-disable-next-line @nx/enforce-module-boundaries
import { SQL_PLAN_DESARROLLO } from '../../../libs/db/src/semillas/plan-desarrollo';

/**
 * Acceso directo a la base desde las pruebas de punta a punta: crear personas del equipo y leer
 * los correos encolados (en el CI no hay trabajador: el enlace sale de la cola). Usa
 * pasitos_sistema, como la semilla.
 */
function getUrlSistema(): string {
  const desdeEntorno = process.env['DATABASE_URL_SISTEMA'];
  if (desdeEntorno) {
    return desdeEntorno;
  }
  const env = readFileSync(resolve(__dirname, '../../../.env'), 'utf-8');
  const linea = env.split('\n').find((l) => l.startsWith('DATABASE_URL_SISTEMA='));
  if (!linea) {
    throw new Error('Falta DATABASE_URL_SISTEMA');
  }
  return linea.slice('DATABASE_URL_SISTEMA='.length).trim();
}

async function withCliente<T>(trabajo: (cliente: Client) => Promise<T>): Promise<T> {
  const cliente = new Client({ connectionString: getUrlSistema() });
  await cliente.connect();
  try {
    return await trabajo(cliente);
  } finally {
    await cliente.end();
  }
}

/** El plan de las pruebas (T-M502 §3): sin límites, para que no frenen lo que se comprueba. */
async function assignPlan(cliente: Client, organizacionId: string): Promise<void> {
  const [plan, version, suscripcion] = SQL_PLAN_DESARROLLO;
  await cliente.query(plan);
  await cliente.query(version);
  await cliente.query(suscripcion(organizacionId));
}

/** Una persona con contraseña; con `dueno`, dueña de una organización (necesita segundo factor). */
export async function createPersona(opciones: {
  email: string;
  password: string;
  nombre: string;
  dueno?: boolean;
  rolPlataforma?: 'admin' | 'soporte';
}): Promise<void> {
  const passwordHash = await hash(opciones.password, {
    algorithm: Algorithm.Argon2id,
    memoryCost: 19_456,
    timeCost: 2,
    parallelism: 1,
  });
  await withCliente(async (cliente) => {
    const usuarioId = uuidv7();
    await cliente.query(
      `insert into usuarios (id, email, nombre, password_hash, email_verificado_at, rol_plataforma)
       values ($1, $2, $3, $4, now(), $5)`,
      [usuarioId, opciones.email, opciones.nombre, passwordHash, opciones.rolPlataforma ?? null],
    );
    if (opciones.dueno) {
      const organizacionId = uuidv7();
      await cliente.query('insert into organizaciones (id, nombre, slug) values ($1, $2, $3)', [
        organizacionId,
        'Organización e2e',
        `e2e-${organizacionId}`,
      ]);
      await assignPlan(cliente, organizacionId);
      await cliente.query(
        `insert into miembros_organizacion (id, organizacion_id, usuario_id, rol)
         values ($1, $2, $3, 'dueno')`,
        [uuidv7(), organizacionId, usuarioId],
      );
    }
  });
}

/** El enlace del último correo de ese tipo para ese destinatario. */
export function getEnlaceCorreo(destinatario: string, tipo: string): Promise<string> {
  return withCliente(async (cliente) => {
    const { rows } = await cliente.query<{ enlace: string }>(
      `select datos->>'enlace' as enlace from envios_correo
        where destinatario = $1 and tipo = $2 order by created_at desc limit 1`,
      [destinatario, tipo],
    );
    const enlace = rows[0]?.enlace;
    if (!enlace) {
      throw new Error(`No hay un correo ${tipo}`);
    }
    return enlace;
  });
}

/** Un correo único por corrida. Los datos de prueba son inventados. */
export function createEmailPrueba(prefijo: string): string {
  return `${prefijo}-${Date.now()}-${Math.floor(Math.random() * 1000)}@example.com`;
}

/** Una IP de prueba (rango de documentación, RFC 5737) para el límite por IP. */
export function createIpPrueba(): string {
  return `198.51.100.${1 + Math.floor(Math.random() * 250)}`;
}

/**
 * Cambia el estado del evento directo en la base: publicarlo de verdad pide el contrato en
 * Stellar, que las pruebas de punta a punta no tienen.
 */
export function setEstadoEvento(eventoId: string, estado: 'publicado' | 'en_curso'): Promise<void> {
  return withCliente(async (cliente) => {
    await cliente.query('update eventos set estado = $1 where id = $2', [estado, eventoId]);
  });
}

/** Lo que arma `seedEventoConFoto` para la prueba de las fotos. */
export interface EventoConFoto {
  readonly eventoId: string;
  readonly retoId: string;
  readonly asistenteId: string;
  /** El enlace de invitación del asistente: `/app/acceso/invitacion/<token>`. */
  readonly token: string;
}

/**
 * Un evento en curso con un reto de foto (20 puntos, 3 intentos), un asistente presente con su
 * invitación y un registrador responsable del reto (HU-322 a HU-324). Los datos son inventados.
 */
export function seedEventoConFoto(responsable: { email: string }): Promise<EventoConFoto> {
  return withCliente(async (cliente) => {
    const organizacionId = uuidv7();
    const eventoId = uuidv7();
    const retoId = uuidv7();
    const asistenteId = uuidv7();
    const miembroId = uuidv7();
    await cliente.query('insert into organizaciones (id, nombre, slug) values ($1, $2, $3)', [
      organizacionId,
      'Organización fotos e2e',
      `e2e-fotos-${organizacionId}`,
    ]);
    await assignPlan(cliente, organizacionId);
    await cliente.query(
      `insert into eventos (id, organizacion_id, slug, nombre, tipo, estado, inicio_at, fin_at)
       values ($1, $2, $3, 'Feria de fotos e2e', 'prueba', 'en_curso', now() - interval '1 hour',
               now() + interval '8 hours')`,
      [eventoId, organizacionId, `fotos-e2e-${eventoId.slice(-12)}`],
    );
    await cliente.query(
      `insert into retos (id, organizacion_id, evento_id, nombre, tipo, puntos, tope_total,
                          instruccion_foto, autorizacion_uso, intentos_max)
       values ($1, $2, $3, 'Foto con la mascota', 'foto', 20, 100,
               'Una foto con la mascota del evento', 'opcional', 3)`,
      [retoId, organizacionId, eventoId],
    );
    await cliente.query(
      `insert into asistentes (id, organizacion_id, evento_id, codigo_asistente, nombre, estado)
       values ($1, $2, $3, 'A-0001', 'Valeria Quispe', 'presente')`,
      [asistenteId, organizacionId, eventoId],
    );
    const token = randomBytes(32).toString('base64url');
    await cliente.query(
      `insert into invitaciones (id, organizacion_id, evento_id, asistente_id, token_hash,
                                 token_cifrado, estado)
       values ($1, $2, $3, $4, $5, $6, 'enviada')`,
      [
        uuidv7(),
        organizacionId,
        eventoId,
        asistenteId,
        createHash('sha256').update(token, 'utf8').digest(),
        Buffer.from('cifrado-de-prueba'),
      ],
    );
    const { rows } = await cliente.query<{ id: string }>(
      'select id from usuarios where email = $1',
      [responsable.email],
    );
    await cliente.query(
      `insert into miembros_evento (id, organizacion_id, evento_id, usuario_id, email_invitado, rol,
                                    estado, aceptado_at)
       values ($1, $2, $3, $4, $5, 'registrador', 'activo', now())`,
      [miembroId, organizacionId, eventoId, rows[0]?.id, responsable.email],
    );
    await cliente.query(
      `insert into reto_responsables (reto_id, miembro_id, organizacion_id, evento_id)
       values ($1, $2, $3, $4)`,
      [retoId, miembroId, organizacionId, eventoId],
    );
    return { eventoId, retoId, asistenteId, token };
  });
}

/**
 * Procesa una vez las fotos recibidas, como el trabajador (que en estas pruebas no corre). Corre
 * desde `e2e/`, igual que el API: los dos ven la misma carpeta de archivos.
 */
export function processFotos(): void {
  execSync(
    'npx tsx --env-file=../.env --tsconfig ../tsconfig.base.json ../apps/trabajador/src/cli/procesar-fotos.ts',
    { cwd: resolve(__dirname, '../..'), stdio: 'pipe' },
  );
}

/**
 * Un evento `real` y *Público*, publicado y próximo, para la sección *Eventos* (HU-405). Con
 * `visibilidad`, uno que no debe aparecer. Empieza en una hora: así queda primero entre los
 * próximos, y los de corridas anteriores ya no son próximos.
 */
export function seedEventoPublico(
  nombre: string,
  visibilidad: 'publico' | 'privado' = 'publico',
): Promise<string> {
  return withCliente(async (cliente) => {
    const organizacionId = uuidv7();
    const eventoId = uuidv7();
    await cliente.query('insert into organizaciones (id, nombre, slug) values ($1, $2, $3)', [
      organizacionId,
      'Comunidad pública e2e',
      `e2e-publica-${organizacionId}`,
    ]);
    await assignPlan(cliente, organizacionId);
    const slug = `publico-e2e-${eventoId.slice(-12)}`;
    await cliente.query(
      `insert into eventos (id, organizacion_id, slug, nombre, tipo, estado, visibilidad,
                            inicio_at, fin_at)
       values ($1, $2, $3, $4, 'real', 'publicado', $5, now() + interval '1 hour',
               now() + interval '9 hours')`,
      [eventoId, organizacionId, slug, nombre, visibilidad],
    );
    return slug;
  });
}

/**
 * Un evento `real`, *Público* y en curso, con un asistente presente y su invitación, para *Ir a mi
 * entrada* (HU-406). Devuelve el slug y el token de la invitación.
 */
export function seedEventoPublicoConInvitado(
  nombre: string,
): Promise<{ slug: string; token: string }> {
  return withCliente(async (cliente) => {
    const organizacionId = uuidv7();
    const eventoId = uuidv7();
    const asistenteId = uuidv7();
    await cliente.query('insert into organizaciones (id, nombre, slug) values ($1, $2, $3)', [
      organizacionId,
      'Comunidad pública e2e',
      `e2e-publica-${organizacionId}`,
    ]);
    await assignPlan(cliente, organizacionId);
    const slug = `publico-e2e-${eventoId.slice(-12)}`;
    await cliente.query(
      `insert into eventos (id, organizacion_id, slug, nombre, tipo, estado, visibilidad,
                            inicio_at, fin_at)
       values ($1, $2, $3, $4, 'real', 'en_curso', 'publico', now() - interval '1 hour',
               now() + interval '8 hours')`,
      [eventoId, organizacionId, slug, nombre],
    );
    await cliente.query(
      `insert into asistentes (id, organizacion_id, evento_id, codigo_asistente, nombre, estado)
       values ($1, $2, $3, 'A-0001', 'Valeria Quispe', 'presente')`,
      [asistenteId, organizacionId, eventoId],
    );
    const token = randomBytes(32).toString('base64url');
    await cliente.query(
      `insert into invitaciones (id, organizacion_id, evento_id, asistente_id, token_hash,
                                 token_cifrado, estado)
       values ($1, $2, $3, $4, $5, $6, 'enviada')`,
      [
        uuidv7(),
        organizacionId,
        eventoId,
        asistenteId,
        createHash('sha256').update(token, 'utf8').digest(),
        Buffer.from('cifrado-de-prueba'),
      ],
    );
    return { slug, token };
  });
}

/**
 * Un evento `real` y *Público* ya cerrado, de la organización de esa persona (dueña), con tres
 * presentes y un reto completado, para el reporte (HU-402). Los datos son inventados. Devuelve el
 * id y el slug.
 */
/** Le pone a un evento cerrado las condiciones de Comunidad: el reporte simple y una cortesía. */
export function setCondicionesComunidad(eventoId: string): Promise<void> {
  return withCliente(async (cliente) => {
    await cliente.query(
      `insert into evento_condiciones (evento_id, organizacion_id, suscripcion_id, periodo_inicio, condiciones)
       select e.id, e.organizacion_id, s.id, s.inicio_at, v.condiciones
         from eventos e
         join suscripciones s on s.organizacion_id = e.organizacion_id
         join plan_versiones v on v.id = s.plan_version_id
        where e.id = $1 and s.estado = 'vigente' and s.fin_at > now()`,
      [eventoId],
    );
  });
}

export function seedEventoCerrado(
  duena: { email: string },
  nombre: string,
): Promise<{ eventoId: string; slug: string }> {
  return withCliente(async (cliente) => {
    const { rows } = await cliente.query<{ organizacion_id: string }>(
      `select m.organizacion_id from miembros_organizacion m join usuarios u on u.id = m.usuario_id
        where u.email = $1 and m.rol = 'dueno'`,
      [duena.email],
    );
    const organizacionId = rows[0]?.organizacion_id;
    if (!organizacionId) throw new Error('La persona no es dueña de una organización');
    const eventoId = uuidv7();
    const retoId = uuidv7();
    const slug = `cerrado-e2e-${eventoId.slice(-12)}`;
    await cliente.query(
      `insert into eventos (id, organizacion_id, slug, nombre, tipo, estado, visibilidad,
                            inicio_at, fin_at, cerrado_at, cierre_estado)
       values ($1, $2, $3, $4, 'real', 'cerrado', 'publico', now() - interval '9 hours',
               now() - interval '1 hour', now() - interval '30 minutes', 'listo')`,
      [eventoId, organizacionId, slug, nombre],
    );
    await cliente.query(
      `insert into retos (id, organizacion_id, evento_id, numero, nombre, puntos, tope_total)
       values ($1, $2, $3, 1, 'Visita el stand de ejemplo', 10, 100)`,
      [retoId, organizacionId, eventoId],
    );
    for (let i = 1; i <= 3; i++) {
      const asistenteId = uuidv7();
      const movimientoId = uuidv7();
      await cliente.query(
        `insert into asistentes (id, organizacion_id, evento_id, codigo_asistente, nombre, estado)
         values ($1, $2, $3, $4, $5, 'presente')`,
        [asistenteId, organizacionId, eventoId, `A-000${i}`, `Persona Inventada ${i}`],
      );
      await cliente.query(
        `insert into movimientos (id, organizacion_id, evento_id, asistente_id, tipo, puntos, origen,
                                  created_at)
         values ($1, $2, $3, $4, 'checkin', 0, 'equipo', now() - interval '8 hours')`,
        [movimientoId, organizacionId, eventoId, asistenteId],
      );
      await cliente.query(
        `insert into check_ins (id, organizacion_id, evento_id, asistente_id, metodo, movimiento_id,
                                created_at)
         values ($1, $2, $3, $4, 'escaneo_entrada', $5, now() - interval '8 hours')`,
        [uuidv7(), organizacionId, eventoId, asistenteId, movimientoId],
      );
      await cliente.query(
        `insert into movimientos (id, organizacion_id, evento_id, asistente_id, tipo, puntos,
                                  reto_id, origen, created_at)
         values ($1, $2, $3, $4, 'reto', 10, $5, 'asistente', now() - interval '5 hours')`,
        [uuidv7(), organizacionId, eventoId, asistenteId, retoId],
      );
    }
    return { eventoId, slug };
  });
}

/**
 * Un evento en curso de la organización de esa persona (dueña), con una asistente presente con
 * 100 puntos, un reto de foto y un premio de 30 puntos, para *Ajustes* (HU-412). Datos inventados.
 */
export function seedEventoParaAjustes(
  duena: { email: string },
  nombre: string,
): Promise<{ eventoId: string; codigo: string; asistente: string; premio: string; reto: string }> {
  return withCliente(async (cliente) => {
    const { rows } = await cliente.query<{ organizacion_id: string }>(
      `select m.organizacion_id from miembros_organizacion m join usuarios u on u.id = m.usuario_id
        where u.email = $1 and m.rol = 'dueno'`,
      [duena.email],
    );
    const organizacionId = rows[0]?.organizacion_id;
    if (!organizacionId) throw new Error('La persona no es dueña de una organización');
    const eventoId = uuidv7();
    const asistenteId = uuidv7();
    const asistente = 'Paula Inventada';
    const premio = 'Taza de ejemplo';
    const reto = 'Foto en el stand de ejemplo';
    await cliente.query(
      `insert into eventos (id, organizacion_id, slug, nombre, tipo, estado, inicio_at, fin_at,
                            retos_requieren_check_in)
       values ($1, $2, $3, $4, 'real', 'en_curso', now() - interval '1 hour',
               now() + interval '6 hours', false)`,
      [eventoId, organizacionId, `ajustes-e2e-${eventoId.slice(-12)}`, nombre],
    );
    await cliente.query(
      `insert into retos (id, organizacion_id, evento_id, numero, nombre, tipo, instruccion_foto,
                          puntos, tope_total)
       values ($1, $2, $3, 1, $4, 'foto', 'Una foto en el stand de ejemplo.', 20, 100)`,
      [uuidv7(), organizacionId, eventoId, reto],
    );
    await cliente.query(
      `insert into premios (id, organizacion_id, evento_id, nombre, puntos, stock_total, estado)
       values ($1, $2, $3, $4, 30, 10, 'activo')`,
      [uuidv7(), organizacionId, eventoId, premio],
    );
    await cliente.query(
      `insert into asistentes (id, organizacion_id, evento_id, codigo_asistente, nombre, estado)
       values ($1, $2, $3, 'A-0001', $4, 'presente')`,
      [asistenteId, organizacionId, eventoId, asistente],
    );
    await cliente.query('update saldos set puntos = 100 where asistente_id = $1', [asistenteId]);
    return { eventoId, codigo: 'A-0001', asistente, premio, reto };
  });
}

/** Lo que arma `seedEventoConTrampa` para *Era trampa* (HU-M203). */
export interface EventoConTrampa {
  readonly eventoId: string;
  readonly asistente: string;
  /** El enlace de invitación de la asistente: `/app/acceso/invitacion/<token>`. */
  readonly token: string;
  /** Los tres retos que cumplió, en orden: 20, 30 y 10 puntos (60 en total). */
  readonly retos: readonly [string, string, string];
}

/**
 * Un evento en curso de la organización de esa persona (dueña), con dos stands y una asistente
 * que cumplió tres retos en 8 s (Stand Uno → Stand Dos → Stand Uno) y su alerta A5 abierta
 * (HU-M201, HU-M203). Los movimientos se escriben como los deja el libro: el movimiento, su
 * participación, el contador del reto y el saldo. Datos inventados.
 */
export function seedEventoConTrampa(
  duena: { email: string },
  nombre: string,
): Promise<EventoConTrampa> {
  return withCliente(async (cliente) => {
    const { rows } = await cliente.query<{ organizacion_id: string }>(
      `select m.organizacion_id from miembros_organizacion m join usuarios u on u.id = m.usuario_id
        where u.email = $1 and m.rol = 'dueno'`,
      [duena.email],
    );
    const organizacionId = rows[0]?.organizacion_id;
    if (!organizacionId) throw new Error('La persona no es dueña de una organización');
    const eventoId = uuidv7();
    const asistenteId = uuidv7();
    const asistente = 'Ana Inventada';
    await cliente.query(
      `insert into eventos (id, organizacion_id, slug, nombre, tipo, estado, inicio_at, fin_at,
                            retos_requieren_check_in)
       values ($1, $2, $3, $4, 'real', 'en_curso', now() - interval '1 hour',
               now() + interval '6 hours', false)`,
      [eventoId, organizacionId, `trampa-e2e-${eventoId.slice(-12)}`, nombre],
    );
    // Dos stands, con una pantalla cada uno.
    const stands: { lugarId: string; pantallaId: string }[] = [];
    for (const [i, nombreLugar] of ['Stand Uno', 'Stand Dos'].entries()) {
      const lugarId = uuidv7();
      const pantallaId = uuidv7();
      await cliente.query(
        `insert into lugares (id, organizacion_id, evento_id, tipo, nombre)
         values ($1, $2, $3, 'stand', $4)`,
        [lugarId, organizacionId, eventoId, nombreLugar],
      );
      await cliente.query(
        `insert into pantallas (id, organizacion_id, evento_id, numero, nombre, lugar_id, estado)
         values ($1, $2, $3, $4, $5, $6, 'activa')`,
        [pantallaId, organizacionId, eventoId, i + 1, `Tablet ${nombreLugar}`, lugarId],
      );
      stands.push({ lugarId, pantallaId });
    }
    await cliente.query(
      `insert into asistentes (id, organizacion_id, evento_id, codigo_asistente, nombre, estado)
       values ($1, $2, $3, 'A-0042', $4, 'presente')`,
      [asistenteId, organizacionId, eventoId, asistente],
    );
    const token = randomBytes(32).toString('base64url');
    await cliente.query(
      `insert into invitaciones (id, organizacion_id, evento_id, asistente_id, token_hash,
                                 token_cifrado, estado)
       values ($1, $2, $3, $4, $5, $6, 'enviada')`,
      [
        uuidv7(),
        organizacionId,
        eventoId,
        asistenteId,
        createHash('sha256').update(token, 'utf8').digest(),
        Buffer.from('cifrado-de-prueba'),
      ],
    );
    // Tres retos cumplidos en 8 s: Stand Uno → Stand Dos → Stand Uno.
    const cumplidos = [
      { reto: 'Selfie en el stand', puntos: 20, stand: 0, segundo: 0 },
      { reto: 'Trivia Marca Uno', puntos: 30, stand: 1, segundo: 4 },
      { reto: 'Seguir redes', puntos: 10, stand: 0, segundo: 8 },
    ];
    const escaneos: { pantallaId: string; lugarId: string; at: string; movimientoId: string }[] =
      [];
    for (const [i, c] of cumplidos.entries()) {
      const retoId = uuidv7();
      const movimientoId = uuidv7();
      const stand = stands[c.stand];
      if (!stand) throw new Error('Falta el stand');
      await cliente.query(
        `insert into retos (id, organizacion_id, evento_id, numero, nombre, tipo, puntos,
                            tope_total, entregados)
         values ($1, $2, $3, $4, $5, 'qr', $6, 100, 1)`,
        [retoId, organizacionId, eventoId, i + 1, c.reto, c.puntos],
      );
      const { rows: hora } = await cliente.query<{ at: Date }>(
        `insert into movimientos (id, organizacion_id, evento_id, asistente_id, tipo, puntos,
                                  reto_id, pantalla_id, origen, created_at)
         values ($1, $2, $3, $4, 'reto', $5, $6, $7, 'asistente',
                 now() - interval '1 minute' + make_interval(secs => $8))
         returning created_at as at`,
        [
          movimientoId,
          organizacionId,
          eventoId,
          asistenteId,
          c.puntos,
          retoId,
          stand.pantallaId,
          c.segundo,
        ],
      );
      await cliente.query(
        `insert into participaciones (id, organizacion_id, evento_id, reto_id, asistente_id, numero,
                                      movimiento_id)
         values ($1, $2, $3, $4, $5, 1, $6)`,
        [uuidv7(), organizacionId, eventoId, retoId, asistenteId, movimientoId],
      );
      escaneos.push({
        pantallaId: stand.pantallaId,
        lugarId: stand.lugarId,
        at: (hora[0]?.at ?? new Date()).toISOString(),
        movimientoId,
      });
    }
    await cliente.query('update saldos set puntos = 60 where asistente_id = $1', [asistenteId]);
    await cliente.query(
      `insert into alertas (id, organizacion_id, evento_id, tipo, asistente_id, datos, clave)
       values ($1, $2, $3, 'A5', $4, $5, $6)`,
      [
        uuidv7(),
        organizacionId,
        eventoId,
        asistenteId,
        JSON.stringify({ escaneos, segundos: 8 }),
        `A5:${asistenteId}:e2e`,
      ],
    );
    return {
      eventoId,
      asistente,
      token,
      retos: cumplidos.map((c) => c.reto) as unknown as [string, string, string],
    };
  });
}

/**
 * Un evento en curso (privado) de la organización de esa persona (dueña), con su **plano**, un
 * stand con su sponsor y una asistente invitada, para el mapa (HU-414). El plano es una imagen
 * gris armada aquí, guardada donde el API de las pruebas lee los archivos (`e2e/.archivos`).
 */
export async function seedEventoConPlano(
  duena: { email: string },
  nombre: string,
): Promise<{
  eventoId: string;
  token: string;
  stand: string;
  vecino: string;
  sponsor: string;
}> {
  const { default: sharp } = await import('sharp');
  return withCliente(async (cliente) => {
    const { rows } = await cliente.query<{ organizacion_id: string }>(
      `select m.organizacion_id from miembros_organizacion m join usuarios u on u.id = m.usuario_id
        where u.email = $1 and m.rol = 'dueno'`,
      [duena.email],
    );
    const organizacionId = rows[0]?.organizacion_id;
    if (!organizacionId) throw new Error('La persona no es dueña de una organización');
    const eventoId = uuidv7();
    const planoId = uuidv7();
    const lugarId = uuidv7();
    const asistenteId = uuidv7();
    const stand = 'Stand de Café Ejemplo';
    const sponsor = 'Café de Ejemplo';
    await cliente.query(
      `insert into eventos (id, organizacion_id, slug, nombre, tipo, estado, inicio_at, fin_at)
       values ($1, $2, $3, $4, 'real', 'en_curso', now() - interval '1 hour',
               now() + interval '6 hours')`,
      [eventoId, organizacionId, `mapa-e2e-${eventoId.slice(-12)}`, nombre],
    );
    // El plano: 1200 × 800, gris claro, en sus tres tamaños.
    const relativa = `eventos/${organizacionId}/${eventoId}/${planoId}`;
    const carpeta = resolve(__dirname, '../../.archivos', relativa);
    mkdirSync(carpeta, { recursive: true });
    const imagen = await sharp({
      create: { width: 1200, height: 800, channels: 3, background: '#e2e8f0' },
    })
      .webp()
      .toBuffer();
    const variantes: Record<string, string> = {};
    for (const variante of ['original', '1200', '400']) {
      writeFileSync(resolve(carpeta, `${variante}.webp`), imagen);
      variantes[variante] = `${relativa}/${variante}.webp`;
    }
    await cliente.query(
      `insert into archivos (id, organizacion_id, evento_id, proposito, nombre_original, mime,
                             tamano_bytes, ancho, alto, estado, variantes)
       values ($1, $2, $3, 'plano', 'plano.webp', 'image/webp', $4, 1200, 800, 'aprobado', $5)`,
      [planoId, organizacionId, eventoId, imagen.length, JSON.stringify(variantes)],
    );
    await cliente.query('update eventos set plano_archivo_id = $1 where id = $2', [
      planoId,
      eventoId,
    ]);
    await cliente.query(
      `insert into lugares (id, organizacion_id, evento_id, tipo, nombre, numero_mapa)
       values ($1, $2, $3, 'stand', $4, 7)`,
      [lugarId, organizacionId, eventoId, stand],
    );
    // Un stand pegado al lado de donde la prueba marca el 7 (a un cuarto del ancho, a la mitad).
    const vecino = 'Stand de Té Ejemplo';
    await cliente.query(
      `insert into lugares (id, organizacion_id, evento_id, tipo, nombre, numero_mapa, mapa_x, mapa_y)
       values ($1, $2, $3, 'stand', $4, 8, 0.27, 0.5)`,
      [uuidv7(), organizacionId, eventoId, vecino],
    );
    await cliente.query(
      `insert into sponsors (id, organizacion_id, evento_id, nombre, lugar_id)
       values ($1, $2, $3, $4, $5)`,
      [uuidv7(), organizacionId, eventoId, sponsor, lugarId],
    );
    await cliente.query(
      `insert into asistentes (id, organizacion_id, evento_id, codigo_asistente, nombre, estado)
       values ($1, $2, $3, 'A-0001', 'Paula Inventada', 'presente')`,
      [asistenteId, organizacionId, eventoId],
    );
    const token = randomBytes(32).toString('base64url');
    await cliente.query(
      `insert into invitaciones (id, organizacion_id, evento_id, asistente_id, token_hash,
                                 token_cifrado, estado)
       values ($1, $2, $3, $4, $5, $6, 'enviada')`,
      [
        uuidv7(),
        organizacionId,
        eventoId,
        asistenteId,
        createHash('sha256').update(token, 'utf8').digest(),
        Buffer.from('cifrado-de-prueba'),
      ],
    );
    return { eventoId, token, stand, vecino, sponsor };
  });
}

/** La latitud y la longitud guardadas del evento (Configuración → Ubicación). */
export function getUbicacionEvento(
  eventoId: string,
): Promise<{ lat: number | null; lng: number | null }> {
  return withCliente(async (cliente) => {
    const { rows } = await cliente.query<{ lat: number | null; lng: number | null }>(
      'select ubicacion_lat as lat, ubicacion_lng as lng from eventos where id = $1',
      [eventoId],
    );
    return rows[0] ?? { lat: null, lng: null };
  });
}

/** Lo que arma `seedEventoConPantalla` para la prueba de las pantallas rápidas. */
export interface EventoConPantalla {
  readonly eventoId: string;
  /** El enlace de conexión de la pantalla: `/sala/conectar/<token>`. */
  readonly token: string;
  /** Los tres retos con QR del stand, en el orden de la agenda. */
  readonly retos: readonly [string, string, string];
}

/**
 * Un evento en curso de la organización de esa persona (dueña) con un stand, tres retos con QR en
 * horario y una pantalla sin conectar, con su enlace. El evento no pide el PIN para cambiar de
 * reto (T-M202). Datos inventados.
 */
export function seedEventoConPantalla(
  duena: { email: string },
  nombre: string,
): Promise<EventoConPantalla> {
  return withCliente(async (cliente) => {
    const { rows } = await cliente.query<{ organizacion_id: string }>(
      `select m.organizacion_id from miembros_organizacion m join usuarios u on u.id = m.usuario_id
        where u.email = $1 and m.rol = 'dueno'`,
      [duena.email],
    );
    const organizacionId = rows[0]?.organizacion_id;
    if (!organizacionId) throw new Error('La persona no es dueña de una organización');
    const eventoId = uuidv7();
    const lugarId = uuidv7();
    const pantallaId = uuidv7();
    await cliente.query(
      `insert into eventos (id, organizacion_id, slug, nombre, tipo, estado, inicio_at, fin_at,
                            retos_requieren_check_in, pin_cambio_reto)
       values ($1, $2, $3, $4, 'real', 'en_curso', now() - interval '1 hour',
               now() + interval '6 hours', false, false)`,
      [eventoId, organizacionId, `pantallas-e2e-${eventoId.slice(-12)}`, nombre],
    );
    await cliente.query(
      `insert into lugares (id, organizacion_id, evento_id, tipo, nombre)
       values ($1, $2, $3, 'stand', 'Stand Uno')`,
      [lugarId, organizacionId, eventoId],
    );
    const pinHash = await hash('4821', {
      algorithm: Algorithm.Argon2id,
      memoryCost: 19_456,
      timeCost: 2,
      parallelism: 1,
    });
    await cliente.query(
      `insert into pantallas (id, organizacion_id, evento_id, numero, nombre, lugar_id, pin_hash)
       values ($1, $2, $3, 1, 'Tablet Stand Uno', $4, $5)`,
      [pantallaId, organizacionId, eventoId, lugarId, pinHash],
    );
    // El primero empezó más tarde: va primero en la agenda.
    const retos = ['Reto Uno', 'Reto Dos', 'Reto Tres'] as const;
    for (const [i, reto] of retos.entries()) {
      await cliente.query(
        `insert into retos (id, organizacion_id, evento_id, numero, nombre, tipo, puntos,
                            tope_total, lugar_id, disponible_desde)
         values ($1, $2, $3, $4, $5, 'qr', 20, 100, $6,
                 now() - make_interval(mins => $7))`,
        [uuidv7(), organizacionId, eventoId, i + 1, reto, lugarId, i === 0 ? 10 : 60],
      );
    }
    const token = randomBytes(32).toString('base64url');
    await cliente.query(
      `insert into tokens (id, token_hash, proposito, evento_id, ref_id, expira_at)
       values ($1, $2, 'conexion_pantalla', $3, $4, now() + interval '1 hour')`,
      [uuidv7(), createHash('sha256').update(token, 'utf8').digest(), eventoId, pantallaId],
    );
    return { eventoId, token, retos: [...retos] };
  });
}

/** Una persona invitada y presente en ese evento. Devuelve el token de su enlace. */
export function seedInvitado(eventoId: string): Promise<string> {
  return withCliente(async (cliente) => {
    const { rows } = await cliente.query<{ organizacion_id: string }>(
      'select organizacion_id from eventos where id = $1',
      [eventoId],
    );
    const organizacionId = rows[0]?.organizacion_id;
    if (!organizacionId) throw new Error('El evento no existe');
    const asistenteId = uuidv7();
    await cliente.query(
      `insert into asistentes (id, organizacion_id, evento_id, codigo_asistente, nombre, estado)
       values ($1, $2, $3, 'A-0001', 'Valeria Quispe', 'presente')`,
      [asistenteId, organizacionId, eventoId],
    );
    const token = randomBytes(32).toString('base64url');
    await cliente.query(
      `insert into invitaciones (id, organizacion_id, evento_id, asistente_id, token_hash,
                                 token_cifrado, estado)
       values ($1, $2, $3, $4, $5, $6, 'enviada')`,
      [
        uuidv7(),
        organizacionId,
        eventoId,
        asistenteId,
        createHash('sha256').update(token, 'utf8').digest(),
        Buffer.from('cifrado-de-prueba'),
      ],
    );
    return token;
  });
}

/** Cambia el modo del QR de un reto de la prueba (HU-M401 y HU-M403). */
export function updateRetoPrueba(
  eventoId: string,
  nombre: string,
  datos: { modo: 'por_tiempo' | 'bajo_demanda'; codigoCorto?: boolean },
): Promise<void> {
  return withCliente(async (cliente) => {
    await cliente.query(
      'update retos set modo_qr = $3, codigo_corto = $4 where evento_id = $1 and nombre = $2',
      [eventoId, nombre, datos.modo, datos.codigoCorto ?? false],
    );
  });
}

/**
 * Convierte un reto del evento en una trivia de tres preguntas *Sí o no* (la correcta es *Sí*) con
 * candado: hay que escanear el QR del lugar (T-M405 y HU-M408). Devuelve su id.
 */
export function setTriviaPrueba(eventoId: string, nombre: string): Promise<string> {
  return withCliente(async (cliente) => {
    const { rows } = await cliente.query<{ id: string }>(
      `update retos set tipo = 'cuestionario', variante_cuestionario = 'evaluado', candado_qr = true,
                        minutos_para_responder = 10, tiempo_limite_segundos = 60,
                        minimo_correctas = 2, intentos_max = 3, version_cuestionario = 1
        where evento_id = $1 and nombre = $2 returning id`,
      [eventoId, nombre],
    );
    const retoId = rows[0]?.id;
    if (!retoId) throw new Error('No está el reto de prueba');
    for (const orden of [1, 2, 3]) {
      const preguntaId = uuidv7();
      await cliente.query(
        `insert into reto_preguntas (id, organizacion_id, reto_id, orden, texto, tipo)
         select $1, organizacion_id, id, $3, $4, 'si_no' from retos where id = $2`,
        [preguntaId, retoId, orden, `¿Es verdad lo número ${String(orden)}?`],
      );
      for (const [i, texto] of ['Sí', 'No'].entries()) {
        await cliente.query(
          `insert into reto_opciones (id, organizacion_id, pregunta_id, orden, texto, es_correcta)
           select $1, organizacion_id, id, $3, $4, $5 from reto_preguntas where id = $2`,
          [uuidv7(), preguntaId, i + 1, texto, texto === 'Sí'],
        );
      }
    }
    return retoId;
  });
}

/** Una ruta en orden con esos retos del evento (T-M403). Devuelve su id. */
export function seedRuta(
  eventoId: string,
  nombre: string,
  retos: readonly string[],
): Promise<string> {
  return withCliente(async (cliente) => {
    const rutaId = uuidv7();
    await cliente.query(
      `insert into retos (id, organizacion_id, evento_id, numero, nombre, tipo, puntos, tope_total,
                          regla_ruta, en_orden)
       select $1, organizacion_id, id, 50, $3, 'ruta', 100, 100, 'seleccion', true
         from eventos where id = $2`,
      [rutaId, eventoId, nombre],
    );
    await cliente.query(
      `insert into ruta_retos (organizacion_id, ruta_id, reto_id, orden)
       select r.organizacion_id, $1, r.id, array_position($3::text[], r.nombre::text)
         from retos r where r.evento_id = $2 and r.nombre = any($3::text[])`,
      [rutaId, eventoId, retos],
    );
    return rutaId;
  });
}

/** Acredita una vez las rutas completadas, como el trabajador (que en estas pruebas no corre). */
export function processRutas(): void {
  execSync(
    'npx tsx --env-file=../.env --tsconfig ../tsconfig.base.json ../apps/trabajador/src/cli/evaluar-rutas.ts',
    { cwd: resolve(__dirname, '../..'), stdio: 'pipe' },
  );
}

/**
 * Un plan publicado con una duración de 10 días (HU-M505). El precio es inventado. Devuelve cómo
 * archivarlo: así no queda entre los que se ofrecen en la base local.
 */
export async function seedPlan(nombre: string): Promise<{ archive: () => Promise<void> }> {
  const planId = uuidv7();
  await withCliente(async (cliente) => {
    await cliente.query(
      `insert into planes (id, codigo, nombre, descripcion) values ($1, $2, $3, 'Datos de prueba')`,
      [planId, `e2e-${planId}`, nombre],
    );
    await cliente.query(
      `insert into plan_versiones (id, plan_id, numero, estado, condiciones, opciones, publicada_at)
       values ($1, $2, 1, 'vigente', $3, $4, now())`,
      [
        uuidv7(),
        planId,
        JSON.stringify({ eventos: { cantidad: 1, ventana: 'mes' }, asistentesPorEvento: 500 }),
        JSON.stringify([
          {
            codigo: 'diez-dias',
            nombre: 'Diez días',
            unidad: 'dias',
            cantidad: 10,
            prueba: false,
            precioBob: '10.50',
            precioUsd: null,
          },
        ]),
      ],
    );
  });
  return {
    archive: () =>
      withCliente(async (cliente) => {
        await cliente.query(`update planes set estado = 'archivado' where id = $1`, [planId]);
      }),
  };
}

/**
 * Pasa a esa dueña del plan de las pruebas (sin límites) a uno real, activo desde ahora por 30 días
 * (M5, etapa 3).
 */
export function assignPlanReal(email: string, codigo: 'comunidad' | 'programa'): Promise<void> {
  return withCliente(async (cliente) => {
    const { rows } = await cliente.query<{ id: string }>(
      `select m.organizacion_id as id from miembros_organizacion m
         join usuarios u on u.id = m.usuario_id where u.email = $1`,
      [email],
    );
    const organizacionId = rows[0]?.id;
    await cliente.query(
      `update suscripciones set estado = 'cancelada' where organizacion_id = $1`,
      [organizacionId],
    );
    await cliente.query(
      `insert into suscripciones (id, organizacion_id, plan_version_id, inicio_at, fin_at)
       select gen_random_uuid(), $1, v.id, now(), now() + interval '30 days'
         from plan_versiones v join planes p on p.id = v.plan_id
        where p.codigo = $2 and v.estado = 'vigente'`,
      [organizacionId, codigo],
    );
  });
}

/** La suscripción de esa dueña venció hace un minuto (HU-M512). */
export function expireSuscripcion(email: string): Promise<void> {
  return withCliente(async (cliente) => {
    await cliente.query(
      `update suscripciones s
          set inicio_at = now() - interval '20 days', fin_at = now() - interval '1 minute'
         from miembros_organizacion m join usuarios u on u.id = m.usuario_id
        where u.email = $1 and s.organizacion_id = m.organizacion_id and s.estado = 'vigente'`,
      [email],
    );
  });
}

/** Un evento real de esa dueña, con su contrato: empezó hace una hora o empieza en media hora. */
export function seedEventoDelPlan(
  email: string,
  nombre: string,
  estado: 'publicado' | 'en_curso',
): Promise<string> {
  return withCliente(async (cliente) => {
    const id = uuidv7();
    await cliente.query(
      `insert into eventos (id, organizacion_id, slug, nombre, estado, contrato_id, inicio_at, fin_at)
       select $1, m.organizacion_id, $2, $3, $4, $5,
              now() + $6::interval, now() + $6::interval + interval '8 hours'
         from miembros_organizacion m join usuarios u on u.id = m.usuario_id where u.email = $7`,
      [
        id,
        `e2e-${id}`,
        nombre,
        estado,
        `C-${id}`,
        estado === 'en_curso' ? '-1 hour' : '30 minutes',
        email,
      ],
    );
    return id;
  });
}

/** Un reto otorgado y activo: con eso alcanza para que el evento esté listo para publicar. */
export function addRetoListo(eventoId: string): Promise<void> {
  return withCliente(async (cliente) => {
    await cliente.query(
      `insert into retos (id, organizacion_id, evento_id, nombre, tipo, puntos, tope_total)
       select $1, organizacion_id, id, 'Participar', 'otorgado', 10, 100 from eventos where id = $2`,
      [uuidv7(), eventoId],
    );
  });
}
