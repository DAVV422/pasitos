import * as z from 'zod';
import { esquemaNombreEvento } from '../eventos/ciclo';
import { esquemaEmail, esquemaPasswordNueva } from '../auth/esquemas';
import { ROLES_EVENTO } from '../permisos/matriz';
import { esquemaAsignarSuscripcion } from '../planes/esquemas';

/** Entradas de la consola de plataforma (HU-202) y de aceptar una invitación (HU-203 §3). */
export const esquemaNombrePersona = z.string().trim().min(2).max(80);

export const esquemaSlug = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, { error: 'Solo minúsculas, números y guiones.' })
  .min(3)
  .max(60);

export const esquemaCrearOrganizacion = z.object({
  nombre: z.string().trim().min(2).max(120),
  slug: esquemaSlug.optional(),
  duenoEmail: esquemaEmail,
  duenoNombre: esquemaNombrePersona,
  /** HU-M505: una organización nueva no queda sin suscripción. */
  suscripcion: esquemaAsignarSuscripcion,
});

export const esquemaEditarOrganizacion = z
  .object({
    nombre: z.string().trim().min(2).max(120).optional(),
    estado: z.enum(['activa', 'suspendida']).optional(),
    motivo: z.string().trim().max(300).optional(),
  })
  .refine((d) => d.nombre !== undefined || d.estado !== undefined, {
    error: 'Indica el nombre o el estado.',
  });

export const esquemaCambiarDueno = z.object({
  email: esquemaEmail,
  nombre: esquemaNombrePersona,
  motivo: z.string().trim().min(5).max(300),
});

export const esquemaEventoPrueba = z
  .object({
    nombre: esquemaNombreEvento,
    inicioAt: z.iso.datetime({ offset: true }),
    finAt: z.iso.datetime({ offset: true }),
  })
  .refine((d) => new Date(d.finAt) > new Date(d.inicioAt), {
    error: 'El fin tiene que ser después del inicio.',
    path: ['finAt'],
  });

export const ROLES_PLATAFORMA_NOMBRABLES = ['admin', 'soporte'] as const;

export const esquemaInvitarPlataforma = z.object({
  email: esquemaEmail,
  nombre: esquemaNombrePersona,
  rol: z.enum(ROLES_PLATAFORMA_NOMBRABLES),
});

export const esquemaCambiarRolPlataforma = z.object({
  rol: z.enum(ROLES_PLATAFORMA_NOMBRABLES).nullable(),
  motivo: z.string().trim().min(5).max(300),
});

export const esquemaRestablecerSegundoFactor = z.object({
  motivo: z.string().trim().min(5).max(300),
  /** Cómo se comprobó la identidad (*"Videollamada con su CI, 21/11 15:00"*). */
  verificacion: z.string().trim().min(10).max(300),
});

export const ROLES_PLATAFORMA = ['superadmin', 'admin', 'soporte'] as const;

/** Estado que ve la consola: *pendiente* es quien fue invitado y todavía no creó su contraseña. */
export const ESTADOS_CUENTA = ['activa', 'pendiente', 'bloqueada'] as const;
export type EstadoCuenta = (typeof ESTADOS_CUENTA)[number];

export const NOMBRES_ESTADO_CUENTA: Readonly<Record<EstadoCuenta, string>> = {
  activa: 'Activa',
  pendiente: 'Invitación pendiente',
  bloqueada: 'Bloqueada',
};

/** Los roles por los que se filtra la lista de usuarios: los de plataforma y los de un evento. */
export const ROLES_FILTRO_CUENTA = [...ROLES_PLATAFORMA, ...ROLES_EVENTO] as const;
export type RolFiltroCuenta = (typeof ROLES_FILTRO_CUENTA)[number];

/** Lista de usuarios de la consola (HU-M501 §3). */
export const esquemaBuscarCuentas = z.object({
  q: z.string().trim().min(2).max(120).optional(),
  rol: z.enum(ROLES_FILTRO_CUENTA).optional(),
  organizacionId: z.uuid().optional(),
  estado: z.enum(ESTADOS_CUENTA).optional(),
  cursor: z.uuid().optional(),
  limit: z.number().int().min(1).max(100).default(50),
});

/** Bloquear o desbloquear una cuenta (HU-M503). */
export const esquemaEstadoCuenta = z.object({
  estado: z.enum(['activo', 'bloqueado']),
  motivo: z.string().trim().min(5).max(300),
});

/** Lo que dura el acceso de lectura de Pasitos al evento de un cliente (HU-M516 §2). */
export const HORAS_ACCESO_PASITOS = 8;

/** Abrir el evento de un cliente (HU-M516): el organizador lee el motivo en su bitácora. */
export const esquemaAccesoPasitos = z.object({
  motivo: z.string().trim().min(5).max(300).optional(),
});

/** Pausar o cerrar el evento de un cliente (HU-M517): el dueño lee el motivo. */
export const esquemaPausarDesdePasitos = z.object({
  motivo: z.string().trim().min(10).max(300),
});
export const esquemaCerrarDesdePasitos = esquemaPausarDesdePasitos.extend({
  confirmacion: z.string().max(20),
});

export const esquemaIntervaloAnclaje = z.object({
  intervaloAnclajeMin: z
    .union([z.literal(2), z.literal(5), z.literal(10), z.literal(15), z.literal(30)])
    .nullable(),
  motivo: z.string().trim().min(5).max(300),
});

export const esquemaAceptarInvitacion = z.object({
  nombre: esquemaNombrePersona.optional(),
  password: esquemaPasswordNueva.optional(),
  aceptaTerminos: z.literal(true).optional(),
});

export const NOMBRES_ROL_PLATAFORMA = {
  superadmin: 'Administrador principal',
  admin: 'Administrador',
  soporte: 'Soporte',
} as const;
