import type { DatosCorreo, TipoCorreo } from './catalogo';

/**
 * Datos inventados de cada correo, para las pruebas y para `pnpm correos:vista`. El tipo obliga a
 * sumar un ejemplo al sumar un correo al catálogo.
 */
export const EJEMPLOS_CORREO: { readonly [T in TipoCorreo]: DatosCorreo<T> } = {
  restablecer_password: {
    nombre: 'Ana',
    enlace: 'http://localhost:4200/admin/restablecer/ejemplo',
  },
  password_cambiada: { nombre: 'Ana', fecha: '21/11/2026', hora: '15:00' },
  cuenta_bloqueada: { nombre: 'Ana', enlace: 'http://localhost:4200/admin/recuperar' },
  segundo_factor_restablecido: { nombre: 'Ana', enlace: 'http://localhost:4200/admin/entrar' },
  cuenta_bloqueada_por_pasitos: { nombre: 'Ana' },
  cuenta_desbloqueada: { nombre: 'Ana', enlace: 'http://localhost:4200/admin/entrar' },
  evento_pausado_por_pasitos: {
    nombre: 'Ana',
    evento: 'Feria de prueba',
    motivo: 'Una pantalla muestra un QR que no corresponde.',
    enlace: 'http://localhost:4200/admin/eventos/1',
  },
  evento_cerrado_por_pasitos: {
    nombre: 'Ana',
    evento: 'Feria de prueba',
    motivo: 'El evento no cumple los términos de uso.',
    enlace: 'http://localhost:4200/admin/eventos/1',
  },
  invitacion_organizacion: {
    nombre: 'Ana',
    quienInvita: 'Luis',
    organizacion: 'Comunidad de Ejemplo',
    enlace: 'http://localhost:4200/admin/invitacion/ejemplo',
  },
  invitacion_plataforma: {
    nombre: 'Ana',
    quienInvita: 'Luis',
    rol: 'soporte',
    enlace: 'http://localhost:4200/plataforma/invitacion/ejemplo',
  },
  rol_plataforma_asignado: {
    nombre: 'Ana',
    quienInvita: 'Luis',
    rol: 'administrador',
    enlace: 'http://localhost:4200/plataforma/entrar',
  },
  invitacion_equipo: {
    nombre: 'Ana',
    quienInvita: 'Luis',
    rol: 'registradora',
    evento: 'Encuentro de Ejemplo 2026',
    fecha: '21/11/2026',
    queHace: 'Vas a recibir a los asistentes en la puerta',
    enlace: 'http://localhost:4200/admin/invitacion/ejemplo',
  },
  invitacion_evento: {
    nombre: 'Ana',
    evento: 'Encuentro de Ejemplo 2026',
    fecha: '21/11/2026',
    lugar: 'Centro de Convenciones de Ejemplo',
    nombrePuntos: 'pasos',
    codigo: 'A7K2',
    organizacion: 'Comunidad de Ejemplo',
    enlace: 'http://localhost:4200/app/acceso/invitacion/ejemplo',
  },
  nuevo_contacto: {
    quien: 'Comunidad de Ejemplo',
    nombre: 'Carla',
    organizacion: 'Comunidad de Ejemplo',
    tipoEvento: 'Meetup o comunidad',
    asistentes: 'Entre 100 y 300',
    enlace: 'http://localhost:8080/plataforma/contactos/ejemplo',
  },
  nuevos_contactos: {
    cantidad: '6',
    enlace: 'http://localhost:8080/plataforma/contactos',
  },
  pedido_plan: {
    organizacion: 'Comunidad de Ejemplo',
    plan: 'Comunidad',
    pedido: 'Ampliar un límite',
    enlace: 'http://localhost:8080/plataforma/contactos/ejemplo',
  },
  asistentes_del_plan: {
    nombre: 'Ana',
    evento: 'Encuentro de Ejemplo 2026',
    maximo: '300',
    enlace: 'http://localhost:4200/admin/eventos/ejemplo',
  },
  cierre_automatico: {
    nombre: 'Ana',
    evento: 'Encuentro de Ejemplo 2026',
    fechaFin: '21/11/2026',
    hora: '19:00',
    enlace: 'http://localhost:4200/admin/eventos/ejemplo/cierre',
  },
  registro_puerta: {
    nombre: 'Carla',
    evento: 'Encuentro de Ejemplo 2026',
    fecha: '21/11/2026',
    lugar: 'Centro de Convenciones de Ejemplo',
    codigo: 'A-0232',
  },
};
