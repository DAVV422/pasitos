/**
 * Catálogo único de correos (T-007 §4, ajuste 17 de la fase 2). **Los textos de todos los correos
 * viven solo aquí**: cambiar un asunto o un párrafo es tocar este archivo y nada más.
 * La versión legible para revisar está en docs/version-piloto/implementacion/fase-2/correos.md.
 *
 * Formato de los textos:
 * - `{variable}`: se reemplaza por el dato (escapado en el HTML). Si falta, el correo no se arma.
 * - `[ … ]`: parte opcional; se muestra solo si todas sus variables tienen valor (`Hola[, {nombre}].`).
 * - `**…**`: negrita. No hay otro formato.
 *
 * Las variables tienen tipos derivados de los textos (`DatosCorreo<'restablecer_password'>`): si un
 * texto suma `{fecha}` y quien encola no la manda, no compila.
 */

/** Prioridades del tope diario (D57, Infraestructura §10.1). */
export const PRIORIDADES_CORREO = {
  seguridad: 1,
  equipo: 2,
  puerta: 3,
  invitaciones: 4,
} as const;
export type PrioridadCorreo = (typeof PRIORIDADES_CORREO)[keyof typeof PRIORIDADES_CORREO];

export interface DefinicionCorreo {
  readonly prioridad: PrioridadCorreo;
  readonly asunto: string;
  readonly parrafos: readonly string[];
  readonly boton?: { readonly texto: string; readonly enlace: string };
  /** Aviso corto debajo del botón y del enlace escrito. */
  readonly bajoBoton?: string;
  /** Por qué le llega este correo. */
  readonly pie: string;
}

/** Lo común a todos los correos. */
export const COMUN_CORREOS = {
  remitenteNombre: 'Pasitos',
  eslogan: 'Pasitos · Cada paso cuenta',
  textoEnlace: 'Si el botón no funciona, copia este enlace en tu navegador:',
  zonaHoraria: 'America/La_Paz',
} as const;

/** Variables que pone el trabajador al enviar (de la configuración), no quien encola. */
export const VARIABLES_DEL_SISTEMA = ['correoSoporte'] as const;

/** Qué va a hacer cada rol, para `invitacion_equipo` (`{queHace}`). */
export const QUE_HACE_POR_ROL = {
  coorganizador: 'Vas a poder configurar el evento y su equipo',
  registrador: 'Vas a recibir a los asistentes en la puerta',
  operador_mesa: 'Vas a entregar los premios en la mesa de canje',
  operador_stand: 'Vas a manejar las pantallas de tu stand',
  financiador: 'Vas a ver el reporte del evento',
} as const;

export const CORREOS = {
  // ── Seguridad (HU-201, HU-202) ─────────────────────────────────────────────
  restablecer_password: {
    prioridad: 1,
    asunto: 'Restablece tu contraseña de Pasitos',
    parrafos: [
      'Hola, {nombre}.',
      'Pediste cambiar tu contraseña. El enlace vale 30 minutos y sirve una sola vez.',
      'Si no fuiste tú, ignora este correo: tu contraseña sigue igual.',
    ],
    boton: { texto: 'Elegir contraseña nueva', enlace: '{enlace}' },
    pie: 'Te llega este correo porque alguien pidió cambiar la contraseña de tu cuenta de Pasitos.',
  },
  password_cambiada: {
    prioridad: 1,
    asunto: 'Cambiaste tu contraseña de Pasitos',
    parrafos: [
      'Hola, {nombre}.',
      'Tu contraseña se cambió el {fecha} a las {hora}. Cerramos tus otras sesiones.',
      'Si no fuiste tú, escríbenos a {correoSoporte} enseguida.',
    ],
    pie: 'Te llega este correo porque cambió la contraseña de tu cuenta de Pasitos.',
  },
  cuenta_bloqueada: {
    prioridad: 1,
    asunto: 'Bloqueamos tu cuenta de Pasitos por 15 minutos',
    parrafos: [
      'Hola, {nombre}.',
      'Hubo 10 intentos seguidos de entrar a tu cuenta con una contraseña incorrecta, así que la bloqueamos 15 minutos.',
      'Si fuiste tú, espera y prueba de nuevo, o restablece tu contraseña. Si no fuiste tú, cambia tu contraseña apenas puedas.',
    ],
    boton: { texto: 'Restablecer mi contraseña', enlace: '{enlace}' },
    pie: 'Te llega este correo para cuidar tu cuenta de Pasitos.',
  },
  segundo_factor_restablecido: {
    prioridad: 1,
    asunto: 'Restablecimos tu segundo factor en Pasitos',
    parrafos: [
      'Hola, {nombre}.',
      'Como lo pediste, borramos tu segundo factor y cerramos tus sesiones. La próxima vez que entres vas a configurar uno nuevo.',
      'Si no lo pediste, escríbenos a {correoSoporte}.',
    ],
    boton: { texto: 'Entrar a Pasitos', enlace: '{enlace}' },
    pie: 'Te llega este correo para cuidar tu cuenta de Pasitos.',
  },
  // HU-M503: la bloqueó Pasitos (`cuenta_bloqueada` es la espera por intentos).
  cuenta_bloqueada_por_pasitos: {
    prioridad: 1,
    asunto: 'Tu cuenta de Pasitos está bloqueada',
    parrafos: [
      'Hola, {nombre}.',
      'Bloqueamos tu cuenta y cerramos tus sesiones. Por ahora no puedes entrar.',
      'Si crees que es un error o quieres saber más, escríbenos a {correoSoporte}.',
    ],
    pie: 'Te llega este correo porque cambió el estado de tu cuenta de Pasitos.',
  },
  cuenta_desbloqueada: {
    prioridad: 1,
    asunto: 'Ya puedes volver a entrar a Pasitos',
    parrafos: [
      'Hola, {nombre}.',
      'Desbloqueamos tu cuenta. Entra con tu correo y tu contraseña de siempre.',
      'Conservas tus organizaciones, tus eventos y tus roles.',
    ],
    boton: { texto: 'Entrar a Pasitos', enlace: '{enlace}' },
    pie: 'Te llega este correo porque cambió el estado de tu cuenta de Pasitos.',
  },

  // HU-M517: Pasitos frenó el evento de un cliente. El motivo es el que escribió la persona.
  evento_pausado_por_pasitos: {
    prioridad: 1,
    asunto: 'Pausamos tu evento {evento}',
    parrafos: [
      'Hola, {nombre}.',
      'Pausamos {evento}: por ahora no se ganan ni se canjean puntos. La puerta sigue funcionando.',
      'El motivo: {motivo}',
      'Cuando esté resuelto, puedes reanudarlo desde el panel. Si tienes dudas, escríbenos a {correoSoporte}.',
    ],
    boton: { texto: 'Ver el evento', enlace: '{enlace}' },
    pie: 'Te llega este correo porque eres dueño de este evento en Pasitos.',
  },
  evento_cerrado_por_pasitos: {
    prioridad: 1,
    asunto: 'Cerramos tu evento {evento}',
    parrafos: [
      'Hola, {nombre}.',
      'Cerramos {evento}: vencieron los puntos sin usar y el evento ya no se puede volver a abrir.',
      'El motivo: {motivo}',
      'Su reporte queda disponible en el panel. Si crees que es un error, escríbenos a {correoSoporte}.',
    ],
    boton: { texto: 'Ver el evento', enlace: '{enlace}' },
    pie: 'Te llega este correo porque eres dueño de este evento en Pasitos.',
  },

  // ── Equipo (HU-202, HU-203) ────────────────────────────────────────────────
  invitacion_organizacion: {
    prioridad: 2,
    asunto: 'Te invitamos a organizar eventos con Pasitos',
    parrafos: [
      'Hola, {nombre}.',
      '{quienInvita}, de Pasitos, te invitó a administrar **{organizacion}**. Desde tu cuenta vas a crear tus eventos, sumar a tu equipo y ver tus reportes.',
      'El enlace vale 7 días.',
    ],
    boton: { texto: 'Aceptar la invitación', enlace: '{enlace}' },
    pie: 'Te llega este correo porque Pasitos te invitó a administrar una organización.',
  },
  invitacion_plataforma: {
    prioridad: 2,
    asunto: 'Te sumamos al equipo de Pasitos',
    parrafos: [
      'Hola, {nombre}.',
      '{quienInvita} te dio acceso a la consola de Pasitos como **{rol}**.',
      'El enlace vale 7 días. Al entrar vas a configurar tu segundo factor.',
    ],
    boton: { texto: 'Aceptar la invitación', enlace: '{enlace}' },
    pie: 'Te llega este correo porque te dieron acceso a la consola de Pasitos.',
  },
  rol_plataforma_asignado: {
    prioridad: 2,
    asunto: 'Ahora tienes acceso a la consola de Pasitos',
    parrafos: [
      'Hola, {nombre}.',
      '{quienInvita} te dio acceso a la consola de Pasitos como **{rol}**.',
      'Entra con tu cuenta de siempre; vas a necesitar tu segundo factor.',
    ],
    boton: { texto: 'Entrar a la consola', enlace: '{enlace}' },
    pie: 'Te llega este correo porque te dieron acceso a la consola de Pasitos.',
  },
  // HU-M515: quien pidió el plan Comunidad no tiene otra forma de enterarse.
  solicitud_rechazada: {
    prioridad: 2,
    asunto: 'Tu solicitud del plan Comunidad',
    parrafos: [
      'Hola, {nombre}.',
      'Gracias por tu interés en usar Pasitos con **{comunidad}**. Revisamos tu solicitud y, por ahora, no podemos aprobarla.',
      '{motivo}',
      'Si algo cambia, puedes enviar otra solicitud cuando quieras.',
    ],
    pie: 'Te llega este correo porque solicitaste el plan Comunidad de Pasitos.',
  },
  solicitud_informacion: {
    prioridad: 2,
    asunto: 'Una pregunta sobre tu solicitud del plan Comunidad',
    parrafos: [
      'Hola, {nombre}.',
      'Estamos revisando la solicitud de **{comunidad}** y necesitamos un dato más:',
      '{pregunta}',
      'Responde a este correo y seguimos con la revisión.',
    ],
    pie: 'Te llega este correo porque solicitaste el plan Comunidad de Pasitos.',
  },

  // Desde *Mi plan* (HU-M508). El mensaje tampoco va en el correo.
  pedido_plan: {
    prioridad: 2,
    asunto: 'Pedido de {organizacion}: {pedido}',
    parrafos: [
      'Hay un pedido nuevo desde «Mi plan».',
      '**{organizacion}** · {plan} · {pedido}',
      'Por privacidad, el mensaje está solo en la consola.',
    ],
    boton: { texto: 'Ver en la consola', enlace: '{enlace}' },
    pie: 'Te llega este correo porque eres administrador de Pasitos.',
  },

  // HU-M507 §3: avisa, nunca frena.
  asistentes_del_plan: {
    prioridad: 2,
    asunto: '{evento} llegó a los {maximo} asistentes de tu plan',
    parrafos: [
      'Hola, {nombre}.',
      '**{evento}** llegó a los {maximo} asistentes que incluye tu plan. **La gente puede seguir entrando**: el registro, los puntos y los canjes siguen igual.',
      'Después del evento te escribimos para ver las personas de más.',
    ],
    boton: { texto: 'Ver el evento', enlace: '{enlace}' },
    pie: 'Te llega este correo porque eres el dueño de {evento}.',
  },

  // ── La suscripción (HU-M510, HU-M511 y HU-M512) ───────────────────────────
  // HU-M513 §7: el acceso a los módulos de un evento tiene un plazo.
  acceso_por_terminar: {
    prioridad: 2,
    asunto: 'El reporte completo de {evento} termina el {fecha}',
    parrafos: [
      'Hola, {nombre}.',
      'El acceso a **{modulos}** de **{evento}** vale hasta el **{fecha}**, inclusive.',
      'Descarga tus reportes antes de ese día. Después vas a ver el reporte simple, y los enlaces que compartiste con tus sponsors dejarán de abrir.',
      'No se borra nada: si quieres más tiempo, pídelo desde el reporte.',
    ],
    boton: { texto: 'Ver el reporte', enlace: '{enlace}' },
    pie: 'Te llega este correo porque eres dueño de {evento} en Pasitos.',
  },
  suscripcion_por_vencer: {
    prioridad: 2,
    asunto: 'Tu suscripción de Pasitos vence el {fecha}',
    parrafos: [
      'Hola, {nombre}.',
      'El plan **{plan}** de **{organizacion}** vence el **{fecha}**. Ese día todavía está incluido.',
      '[{sinCubrir}]',
      'Escríbenos desde «Mi plan» y lo renovamos.',
    ],
    boton: { texto: 'Renovar', enlace: '{enlace}' },
    pie: 'Te llega este correo porque eres dueño de {organizacion} en Pasitos.',
  },
  piloto_por_terminar: {
    prioridad: 2,
    asunto: 'Tu acceso piloto termina el {fecha}',
    parrafos: [
      'Hola, {nombre}.',
      'Tu acceso piloto termina el **{fecha}**. Elige un plan para tus próximos eventos.',
      '[{sinCubrir}]',
      'Tus eventos cerrados y sus reportes siguen disponibles.',
    ],
    boton: { texto: 'Elegir un plan', enlace: '{enlace}' },
    pie: 'Te llega este correo porque eres dueño de {organizacion} en Pasitos.',
  },
  // Los urgentes tienen reserva propia: salen aunque las invitaciones agoten el tope del día (D57).
  suscripcion_vencida: {
    prioridad: 1,
    asunto: 'Tu suscripción de Pasitos venció',
    parrafos: [
      'Hola, {nombre}.',
      'El plan **{plan}** de **{organizacion}** venció el **{fecha}**.',
      '[{enCurso}]',
      '[{publicados}]',
      '[{borradores}]',
      'Tus eventos cerrados y sus reportes siguen disponibles.',
    ],
    boton: { texto: 'Renovar', enlace: '{enlace}' },
    pie: 'Te llega este correo porque eres dueño de {organizacion} en Pasitos.',
  },
  piloto_terminado: {
    prioridad: 1,
    asunto: 'Tu acceso piloto de Pasitos terminó',
    parrafos: [
      'Hola, {nombre}.',
      'Tu acceso piloto terminó el **{fecha}**. Elige un plan para tus próximos eventos.',
      '[{enCurso}]',
      '[{publicados}]',
      '[{borradores}]',
      'Tus eventos cerrados y sus reportes siguen disponibles.',
    ],
    boton: { texto: 'Elegir un plan', enlace: '{enlace}' },
    pie: 'Te llega este correo porque eres dueño de {organizacion} en Pasitos.',
  },
  suscripcion_suspendida: {
    prioridad: 1,
    asunto: 'Tu suscripción de Pasitos está suspendida',
    parrafos: [
      'Hola, {nombre}.',
      'Suspendimos el plan **{plan}** de **{organizacion}**.',
      '[{enCurso}]',
      '[{publicados}]',
      '[{borradores}]',
      'Si tienes dudas, escríbenos a {correoSoporte}.',
    ],
    boton: { texto: 'Ver mi plan', enlace: '{enlace}' },
    pie: 'Te llega este correo porque eres dueño de {organizacion} en Pasitos.',
  },
  suscripcion_cancelada: {
    prioridad: 1,
    asunto: 'Cancelamos tu suscripción de Pasitos',
    parrafos: [
      'Hola, {nombre}.',
      'Cancelamos el plan **{plan}** de **{organizacion}**.',
      '[{enCurso}]',
      '[{publicados}]',
      '[{borradores}]',
      'Tus eventos cerrados y sus reportes siguen disponibles. Si tienes dudas, escríbenos a {correoSoporte}.',
    ],
    boton: { texto: 'Ver mi plan', enlace: '{enlace}' },
    pie: 'Te llega este correo porque eres dueño de {organizacion} en Pasitos.',
  },
  suscripcion_renovada: {
    prioridad: 2,
    asunto: 'Renovamos tu suscripción de Pasitos',
    parrafos: [
      'Hola, {nombre}.',
      '**{organizacion}** tiene el plan **{plan}** del **{desde}** al **{hasta}**.',
      'En «Mi plan» ves todo lo que incluye.',
    ],
    boton: { texto: 'Ver mi plan', enlace: '{enlace}' },
    pie: 'Te llega este correo porque eres dueño de {organizacion} en Pasitos.',
  },
  evento_sin_iniciar: {
    prioridad: 1,
    asunto: '{evento} no pudo iniciar',
    parrafos: [
      'Hola, {nombre}.',
      'Ya es la hora de **{evento}** y no pudo iniciar: {motivo}.',
      '**Se abre solo** apenas tengas un plan activo, si todavía no terminó. Escríbenos cuanto antes.',
    ],
    boton: { texto: 'Ver mi plan', enlace: '{enlace}' },
    pie: 'Te llega este correo porque eres dueño de {organizacion} en Pasitos.',
  },
  evento_sin_iniciar_pasitos: {
    prioridad: 1,
    asunto: '{evento} no pudo iniciar',
    parrafos: [
      '**{evento}**, de **{organizacion}**, no pudo iniciar: {motivo}. Puede haber gente esperando.',
      'Al renovar o reactivar su suscripción se abre solo, si todavía no terminó.',
    ],
    boton: { texto: 'Ver la organización', enlace: '{enlace}' },
    pie: 'Te llega este correo porque eres administrador de Pasitos.',
  },
  extra_sumado: {
    prioridad: 2,
    asunto: 'Sumamos {extra} a {destino}',
    parrafos: ['Hola, {nombre}.', 'Sumamos **{extra}** a {destino}.', '[{detalle}]'],
    boton: { texto: 'Ver mi plan', enlace: '{enlace}' },
    pie: 'Te llega este correo porque eres dueño de {organizacion} en Pasitos.',
  },
  extra_de_borrador_borrado: {
    prioridad: 2,
    asunto: '{organizacion} borró un borrador con un extra cobrado',
    parrafos: [
      '**{organizacion}** borró el borrador **{evento}**, que tenía un extra con un monto acordado: {extra}.',
      'El extra quedó anulado. Dale otro o devuélvele el pago desde su ficha.',
    ],
    boton: { texto: 'Ver la organización', enlace: '{enlace}' },
    pie: 'Te llega este correo porque eres administrador de Pasitos.',
  },

  // ── Cierre del evento (HU-401) ────────────────────────────────────────────
  cierre_automatico: {
    prioridad: 2,
    asunto: '{evento} se cierra solo en 2 horas',
    parrafos: [
      'Hola, {nombre}.',
      '**{evento}** terminó el {fechaFin} y todavía no lo cerraste. Para que los puntos venzan y se genere el reporte, lo vamos a cerrar automáticamente a las **{hora}**.',
      'Si quieres cerrarlo antes, o revisar algo primero, entra al panel.',
    ],
    boton: { texto: 'Ir al evento', enlace: '{enlace}' },
    pie: 'Te llega este correo porque eres el dueño de {evento}.',
  },

  invitacion_equipo: {
    prioridad: 2,
    asunto: '{quienInvita} te invitó al equipo de {evento}',
    parrafos: [
      'Hola[, {nombre}].',
      '{quienInvita} te invitó como **{rol}** en **{evento}** ({fecha}). {queHace}.',
      'El enlace vale 7 días. Si no esperabas esta invitación, ignora este correo.',
    ],
    boton: { texto: 'Aceptar la invitación', enlace: '{enlace}' },
    pie: 'Te llega este correo porque {quienInvita} te invitó al equipo de {evento}.',
  },

  // ── Invitaciones a asistentes (HU-211) ─────────────────────────────────────
  invitacion_evento: {
    prioridad: 4,
    asunto: 'Tu entrada para {evento}',
    parrafos: [
      'Hola, {nombre}.',
      'Ya estás en la lista de **{evento}**, el {fecha} en {lugar}.',
      'Abre este enlace **en tu celular** para tener tu entrada: vas a ver la agenda, los retos y, el día del evento, vas a ganar {nombrePuntos} participando.',
      'Tu código de asistente es **{codigo}**. El enlace es personal: no lo compartas.',
    ],
    boton: { texto: 'Abrir mi entrada', enlace: '{enlace}' },
    bajoBoton:
      'Si lo abres desde Gmail o WhatsApp y no funciona, cópialo y ábrelo en Chrome o Safari.',
    pie: 'Te llega este correo porque {organizacion} te inscribió en {evento}.',
  },

  // ── Puerta (HU-303, V22) ───────────────────────────────────────────────────
  // Es solo un aviso: no hay que confirmar nada (D35).
  registro_puerta: {
    prioridad: 3,
    asunto: 'Te registraste en {evento}',
    parrafos: [
      'Hola, {nombre}.',
      'Te registraste en **{evento}**, el {fecha} en {lugar}.',
      'Tu código de asistente es **{codigo}**. Si en la puerta te lo piden, dilo así.',
      'Es solo un aviso: no tienes que confirmar nada.',
    ],
    pie: 'Te llega este correo porque te registraste en la puerta de {evento} con esta dirección.',
  },
} as const satisfies Record<string, DefinicionCorreo>;

export type TipoCorreo = keyof typeof CORREOS;
export const TIPOS_CORREO = Object.keys(CORREOS) as TipoCorreo[];

// ── Tipos de las variables, derivados de los textos ─────────────────────────

type TextosDe<D> =
  | (D extends { readonly asunto: infer A } ? A : never)
  | (D extends { readonly parrafos: readonly (infer P)[] } ? P : never)
  | (D extends { readonly pie: infer X } ? X : never)
  | (D extends { readonly bajoBoton: infer X } ? X : never)
  | (D extends { readonly boton: { readonly texto: infer T; readonly enlace: infer E } }
      ? T | E
      : never);

type VariablesEn<S> = S extends `${string}{${infer V}}${infer R}` ? V | VariablesEn<R> : never;
type OpcionalesEn<S> = S extends `${string}[${infer Dentro}]${infer R}`
  ? VariablesEn<Dentro> | OpcionalesEn<R>
  : never;

type DelSistema = (typeof VARIABLES_DEL_SISTEMA)[number];
type Todas<T extends TipoCorreo> = VariablesEn<TextosDe<(typeof CORREOS)[T]>>;
type Opcionales<T extends TipoCorreo> = OpcionalesEn<TextosDe<(typeof CORREOS)[T]>>;

/** Los datos que hay que mandar al encolar un correo de tipo `T`. */
export type DatosCorreo<T extends TipoCorreo> = {
  readonly [K in Exclude<Todas<T>, Opcionales<T> | DelSistema>]: string;
} & {
  readonly [K in Exclude<Opcionales<T>, DelSistema>]?: string;
};
