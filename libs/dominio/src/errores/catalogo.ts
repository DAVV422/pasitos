/**
 * Catálogo único de códigos de error del API (D40).
 * Fuente: docs/09-desarrollo/04-respuestas-y-errores.md §4.3.
 * Agregar un código es parte del PR que lo usa.
 */
export const CATALOGO_ERRORES = {
  // Generales
  VALIDACION: { status: 400, title: 'Datos inválidos', mensaje: 'Revisa los campos marcados.' },
  NO_ENCONTRADO: { status: 404, title: 'No encontrado', mensaje: 'No encontramos lo que buscas.' },
  EVENTO_SIN_PAGINA_PUBLICA: {
    status: 404,
    title: 'Sin página pública',
    mensaje: 'Este evento no tiene página pública.',
  },
  PREMIO_FUERA_DE_HORARIO: {
    status: 409,
    title: 'Premio fuera de horario',
    mensaje: 'Este premio no se puede canjear a esta hora.',
  },
  // HU-M117: el premio pide cumplir un reto (de su sponsor o uno elegido).
  RETO_REQUERIDO: {
    status: 409,
    title: 'Falta un reto',
    mensaje: 'Para canjear este premio primero tienes que cumplir un reto.',
  },
  REPORTE_NO_DISPONIBLE: {
    status: 409,
    title: 'Reporte no disponible',
    mensaje: 'El reporte está listo cuando el evento se cierra.',
  },
  REPORTE_NO_COMPARTIBLE: {
    status: 409,
    title: 'Reporte no compartible',
    mensaje: 'El reporte de un evento demo no se puede compartir.',
  },
  DEMASIADOS_INTENTOS: {
    status: 429,
    title: 'Demasiados intentos',
    mensaje: 'Espera un momento e intenta de nuevo.',
  },
  ERROR_INTERNO: {
    status: 500,
    title: 'Error interno',
    mensaje: 'Algo salió mal. Intenta de nuevo.',
  },
  SERVICIO_NO_DISPONIBLE: {
    status: 503,
    title: 'Servicio no disponible',
    mensaje: 'El servicio no está disponible en este momento.',
  },
  IDEMPOTENCIA_CONFLICTO: {
    status: 409,
    title: 'Operación ya enviada',
    mensaje: 'Esta operación ya se envió con otros datos.',
  },
  // Equipo y sesión
  NO_AUTENTICADO: {
    status: 401,
    title: 'No autenticado',
    mensaje: 'Inicia sesión para continuar.',
  },
  SESION_VENCIDA: {
    status: 401,
    title: 'Sesión vencida',
    mensaje: 'Tu sesión venció. Inicia sesión de nuevo.',
  },
  TERMINAL_DESCONECTADA: {
    status: 401,
    title: 'Terminal desconectada',
    mensaje: 'Esta pantalla se desconectó. Pide que la conecten de nuevo.',
  },
  SIN_PERMISO: { status: 403, title: 'Sin permiso', mensaje: 'No tienes permiso para esto.' },
  CREDENCIALES_INVALIDAS: {
    status: 401,
    title: 'Correo o contraseña incorrectos',
    mensaje: 'El correo o la contraseña no son correctos.',
  },
  SEGUNDO_FACTOR_REQUERIDO: {
    status: 401,
    title: 'Falta el segundo factor',
    mensaje: 'Confirma tu identidad con tu segundo factor.',
  },
  CODIGO_INVALIDO: {
    status: 401,
    title: 'Código incorrecto',
    mensaje: 'El código no es correcto o ya venció. Prueba con el que muestra tu app ahora.',
  },
  PASSWORD_INSEGURA: {
    status: 422,
    title: 'Contraseña insegura',
    mensaje: 'Elige otra contraseña: esta es muy corta o muy conocida.',
  },
  ENLACE_VENCIDO: {
    status: 422,
    title: 'Enlace vencido',
    mensaje: 'Este enlace ya no sirve. Pide uno nuevo.',
  },
  ENLACE_YA_USADO: {
    status: 409,
    title: 'Enlace ya usado',
    mensaje: 'Este enlace ya se usó. Si eras tú, entra con tu cuenta.',
  },
  INVITACION_EQUIPO_OTRO_CORREO: {
    status: 403,
    title: 'La invitación es para otra cuenta',
    mensaje: 'Esta invitación es para otro correo. Entra con esa cuenta.',
  },
  ROL_NO_PERMITIDO: {
    status: 403,
    title: 'Rol no permitido',
    mensaje: 'No puedes invitar, cambiar ni quitar a alguien con ese rol.',
  },
  // Archivos (Subida de archivos §6)
  ARCHIVO_MUY_GRANDE: {
    status: 413,
    title: 'Archivo muy grande',
    mensaje: 'El archivo supera el tamaño máximo.',
  },
  ARCHIVO_TIPO_NO_PERMITIDO: {
    status: 422,
    title: 'Tipo de archivo no permitido',
    mensaje: 'Este tipo de archivo no está permitido. Usa PNG, JPEG o WebP.',
  },
  ARCHIVO_CORRUPTO: {
    status: 422,
    title: 'Archivo dañado',
    mensaje: 'No pudimos abrir el archivo. Puede estar dañado.',
  },
  ARCHIVO_INVALIDO: {
    status: 400,
    title: 'Archivo inválido',
    mensaje: 'El archivo no cumple los requisitos.',
  },
  // Contenido
  LUGAR_EN_USO: {
    status: 409,
    title: 'Lugar en uso',
    mensaje: 'Este lugar se usa en otra parte. Quita esa referencia primero.',
  },
  RECURSO_EN_USO: {
    status: 409,
    title: 'En uso',
    mensaje: 'Se usa en otra parte. Quita esa referencia primero.',
  },
  // Invitados
  ASISTENTE_YA_REGISTRADO: {
    status: 409,
    title: 'Ya está en la lista',
    mensaje: 'Esa persona ya está en la lista.',
  },
  ASISTENTE_POSIBLE_DUPLICADO: {
    status: 409,
    title: 'Posible duplicado',
    mensaje: 'Hay alguien con un nombre muy parecido en la lista.',
  },
  PERSONA_CON_RETO: {
    status: 409,
    title: 'Tiene un reto',
    mensaje: 'Esta persona está en un reto. Sin su entrada, nadie podrá escanearla.',
  },
  PERSONA_SIN_RETO: {
    status: 422,
    title: 'Sin reto',
    mensaje: 'Esta persona no tiene un reto.',
  },
  PERSONA_YA_ESCANEADA: {
    status: 409,
    title: 'Ya la escaneaste',
    mensaje: 'Ya escaneaste a esta persona.',
  },
  ENTRADA_PROPIA: {
    status: 422,
    title: 'Es tu propia entrada',
    mensaje: 'Esa es tu entrada. Escanea la de otra persona.',
  },
  ENTRADA_IMPRESA: {
    status: 422,
    title: 'Es una tarjeta impresa',
    mensaje:
      'La tarjeta impresa no sirve para este reto. Pídele que abra Mi entrada en su celular.',
  },
  ENTRADA_YA_VINCULADA: {
    status: 409,
    title: 'Entrada ya vinculada',
    mensaje: 'Esa entrada ya es de otra persona de la lista.',
  },
  ENTRADA_NO_SIRVE: {
    status: 422,
    title: 'La entrada no sirve',
    mensaje: 'Esa entrada se quitó de la lista de invitados. Elige otra.',
  },
  INVITACION_YA_USADA: {
    status: 409,
    title: 'Invitación ya usada',
    mensaje: 'Esta persona ya abrió su invitación. Si cambió de celular, se hace en la puerta.',
  },
  // Acceso del asistente (HU-306, API §2.1 y §12)
  DISPOSITIVO_YA_VINCULADO: {
    status: 409,
    title: 'Navegador con otra entrada',
    mensaje: 'Este navegador ya tiene otra entrada en este evento.',
  },
  DISPOSITIVO_NO_VINCULADO: {
    status: 403,
    title: 'Entrada abierta en otro celular',
    mensaje: 'Este celular no tiene tu acceso. Pídelo en la puerta.',
  },
  NAVEGADOR_NO_SOPORTADO: {
    status: 422,
    title: 'Navegador no soportado',
    mensaje: 'Abre el enlace en Chrome o Safari, no dentro de otra app.',
  },
  // Puerta (HU-301, HU-302)
  CHECK_IN_YA_HECHO: {
    status: 409,
    title: 'Ya está presente',
    mensaje: 'Esta persona ya está presente.',
  },
  ALERTA_YA_ATENDIDA: {
    status: 409,
    title: 'Aviso tomado',
    mensaje: 'Otra persona ya está atendiendo este aviso.',
  },
  REGISTRO_PUERTA_CERRADO: {
    status: 422,
    title: 'Registro cerrado',
    mensaje: 'El registro en la puerta está cerrado para este evento.',
  },
  LIMITE_REGISTRO_ALCANZADO: {
    status: 422,
    title: 'Límite de registros',
    mensaje: 'Se alcanzó el límite de registros en puerta.',
  },
  ASISTENTE_CANCELADO: {
    status: 422,
    title: 'Fuera de la lista',
    mensaje: 'Esta persona ya no está en la lista del evento.',
  },
  // HU-M204: la persona fue sacada del evento. Sin datos personales en el mensaje.
  ASISTENTE_SACADO: {
    status: 403,
    title: 'Fuera del evento',
    mensaje: 'Ya no participas en este evento. Si crees que es un error, habla con el equipo.',
  },
  MOTIVO_REQUERIDO: {
    status: 422,
    title: 'Falta el motivo',
    mensaje: 'Esta persona ya tiene un celular vinculado. Indica el motivo para cambiarlo.',
  },
  QR_ASISTENTE_VENCIDO: {
    status: 422,
    title: 'Acceso vencido',
    mensaje: 'El código venció. Pide al registrador que lo genere de nuevo.',
  },
  FIRMA_INVALIDA: {
    status: 403,
    title: 'Firma inválida',
    mensaje: 'No pudimos verificar tu celular. Pide ayuda en la puerta.',
  },
  IMPORTACION_INVALIDA: {
    status: 422,
    title: 'Archivo no válido',
    mensaje: 'No encontramos la columna del nombre.',
  },
  OPERACION_NO_LISTA: {
    status: 409,
    title: 'Operación no lista',
    mensaje: 'La operación todavía no terminó o ya venció.',
  },
  // Catálogo
  STOCK_MENOR_A_COMPROMETIDO: {
    status: 422,
    title: 'Stock menor a lo comprometido',
    mensaje: 'El stock no puede ser menor que lo reservado y lo ya entregado.',
  },
  PREMIO_CON_CANJES: {
    status: 409,
    title: 'Premio con canjes',
    mensaje: 'Este premio ya tuvo canjes. Puedes ocultarlo.',
  },
  // Evento
  EVENTO_NO_PUBLICABLE: {
    status: 422,
    title: 'Falta completar el evento',
    mensaje: 'Todavía falta completar algo para publicar el evento.',
  },
  EVENTO_SIN_CONTRATO: {
    status: 409,
    title: 'Todavía no está en Stellar',
    mensaje: 'Todavía estamos registrando el evento en Stellar. Prueba en un minuto.',
  },
  VERIFICACION_FALLIDA: {
    status: 422,
    title: 'Verificación fallida',
    mensaje: 'No pudimos comprobar que no eres un robot. Recarga la página.',
  },
  CONFIRMACION_INVALIDA: {
    status: 422,
    title: 'Confirmación inválida',
    mensaje: 'Escribe CERRAR para confirmar.',
  },
  TRANSICION_NO_PERMITIDA: {
    status: 409,
    title: 'Cambio de estado no permitido',
    mensaje: 'El evento no está en un estado que permita este cambio. Recarga la página.',
  },
  EVENTO_NO_ACTIVO: {
    status: 422,
    title: 'Evento no activo',
    mensaje: 'El evento no está en curso.',
  },
  EVENTO_CERRADO: {
    status: 422,
    title: 'Evento cerrado',
    mensaje: 'El evento ya cerró. Los puntos vencieron.',
  },
  // Retos y puntos
  QR_INVALIDO: {
    status: 422,
    title: 'QR no válido',
    mensaje: 'Este QR no es de Pasitos o no es de este evento.',
  },
  AJUSTE_PROPIO: {
    status: 403,
    title: 'Ajuste propio',
    mensaje: 'No puedes ajustar tus propios puntos.',
  },
  YA_ANULADO: {
    status: 409,
    title: 'Ya anulado',
    mensaje: 'Esto ya se anuló.',
  },
  PIN_INVALIDO: {
    status: 403,
    title: 'PIN incorrecto',
    mensaje: 'El PIN no es correcto.',
  },
  QR_VENCIDO: {
    status: 422,
    title: 'QR vencido',
    mensaje: 'Este QR ya venció. Escanea el que se ve ahora en la pantalla.',
  },
  // HU-M401: el operador mostró otro, o pausó, generó otro o cambió de reto.
  QR_ANULADO: {
    status: 422,
    title: 'QR cancelado',
    mensaje: 'Este código fue cancelado. Pide que te muestren uno nuevo.',
  },
  QR_REGISTRO_INVALIDO: {
    status: 404,
    title: 'QR de registro inválido',
    mensaje: 'Este QR no es de Pasitos o está incompleto. Busca a alguien del equipo.',
  },
  QR_REGISTRO_VENCIDO: {
    status: 422,
    title: 'QR de registro vencido',
    mensaje: 'Este QR ya cambió. Escanea el que se ve ahora.',
  },
  QR_REGISTRO_INACTIVO: {
    status: 422,
    title: 'QR de registro inactivo',
    mensaje: 'Este QR ya no está activo. Busca a alguien del equipo.',
  },
  QR_NO_ASIGNADO: {
    status: 403,
    title: 'QR de otra persona',
    mensaje: 'Este QR de registro lo muestra otra persona o una tablet.',
  },
  PERMISO_REGISTRO_VENCIDO: {
    status: 422,
    title: 'Permiso de registro vencido',
    mensaje: 'Pasó mucho tiempo. Vuelve a escanear el QR.',
  },
  GRUPO_EN_USO: {
    status: 409,
    title: 'Grupo en uso',
    mensaje: 'Este grupo tiene personas, retos, premios o QR de registro. Quítalos primero.',
  },
  SOLO_PARA_GRUPO: {
    status: 403,
    title: 'Solo para un grupo',
    mensaje: 'Esto es solo para las personas de un grupo.',
  },
  CI_YA_VERIFICADO: {
    status: 409,
    title: 'Carnet ya verificado',
    mensaje: 'Este carnet ya está verificado y no se puede cambiar.',
  },
  CI_VERIFICADO_EN_OTRA_CUENTA: {
    status: 409,
    title: 'Carnet en otra cuenta',
    mensaje: 'Este carnet ya se verificó en otra cuenta del evento.',
  },
  NO_VERIFICA_CI: {
    status: 403,
    title: 'No verifica carnets',
    mensaje: 'No tienes permiso para verificar carnets en este evento.',
  },
  // HU-415: dar un reto otorgado desde el stand, solo quien es responsable de ese reto.
  NO_RESPONSABLE_RETO: {
    status: 403,
    title: 'Reto de otra persona',
    mensaje: 'Este reto no está a tu cargo. Pídele al organizador que te sume como responsable.',
  },
  VERIFICACION_CI_INACTIVA: {
    status: 422,
    title: 'Verificación apagada',
    mensaje: 'La verificación de carnet no está activada en este evento.',
  },
  FOTO_EN_REVISION: {
    status: 409,
    title: 'Foto en revisión',
    mensaje: 'Ya tienes una foto en revisión en este reto. Espera la respuesta.',
  },
  INTENTOS_AGOTADOS: {
    status: 422,
    title: 'Sin intentos',
    mensaje: 'Ya usaste todos los intentos de este reto.',
  },
  // T-M405: el candado de presencia.
  DESBLOQUEO_REQUERIDO: {
    status: 422,
    title: 'Falta escanear',
    mensaje: 'Escanea el QR del lugar para responder.',
  },
  DESBLOQUEO_VENCIDO: {
    status: 422,
    title: 'Se acabó el tiempo',
    mensaje: 'Se acabó el tiempo para responder. Escanea el QR de nuevo.',
  },
  ACTUALIZAR_APP: {
    status: 409,
    title: 'Actualiza la app',
    mensaje: 'Actualiza la app para responder: ciérrala, ábrela y escanea de nuevo.',
  },
  // HU-M407 y HU-M408.
  CLAVE_NO_ABIERTA: {
    status: 422,
    title: 'Todavía no',
    mensaje: 'Todavía no se puede escribir la palabra clave.',
  },
  ESPERA_ENTRE_INTENTOS: {
    status: 422,
    title: 'Espera un momento',
    mensaje: 'Todavía no puedes intentarlo de nuevo.',
  },
  INTENTO_CERRADO: {
    status: 409,
    title: 'Ese intento terminó',
    mensaje: 'Ese intento ya terminó. Vuelve al reto para empezar de nuevo.',
  },
  // T-M406: otra persona del equipo cambió las preguntas.
  CONTENIDO_CAMBIADO: {
    status: 409,
    title: 'Hay cambios nuevos',
    mensaje: 'Otra persona cambió este cuestionario. Vuelve a cargarlo antes de guardar.',
  },
  ENCUESTA_CERRADA: {
    status: 409,
    title: 'Encuesta cerrada',
    mensaje: 'Esta encuesta ya cerró.',
  },
  // HU-M418 y HU-M419: las conexiones. Ninguno dice quién es la otra persona.
  CONEXION_CONSIGO_MISMO: {
    status: 422,
    title: 'Es tu propio QR',
    mensaje: 'Ese es tu QR. Escanea el de otra persona.',
  },
  CONEXION_REPETIDA: {
    status: 409,
    title: 'Ya están conectadas',
    mensaje: 'Ya te conectaste con esta persona.',
  },
  CONEXION_FUERA_DE_GRUPO: {
    status: 422,
    title: 'No vale con esta persona',
    mensaje: 'Este reto es para conectar con alguien de otro grupo.',
  },
  CONEXION_SIN_INTENTOS: {
    status: 422,
    title: 'Sin más intentos',
    mensaje: 'Ya le pediste conectarse dos veces. Si quiere, puede escanear tu QR.',
  },
  META_ALCANZADA: {
    status: 422,
    title: 'Meta alcanzada',
    mensaje: 'Una de las dos ya hizo todas las conexiones de este reto.',
  },
  DEMASIADO_RAPIDO: {
    status: 429,
    title: 'Espera un momento',
    mensaje: 'Espera unos segundos antes de escanear a otra persona.',
  },
  SOLICITUD_NO_DISPONIBLE: {
    status: 409,
    title: 'Ya no está disponible',
    mensaje: 'Esta solicitud ya no está disponible. Pueden volver a escanearse.',
  },
  AUTORIZACION_REQUERIDA: {
    status: 422,
    title: 'Falta la autorización',
    mensaje: 'Este reto es para difusión: marca la autorización de uso para enviar tu foto.',
  },
  FOTO_NO_DISPONIBLE: {
    status: 404,
    title: 'Foto no disponible',
    mensaje: 'Esta foto no existe o no te toca revisarla.',
  },
  FOTO_YA_TOMADA: {
    status: 409,
    title: 'Foto tomada',
    mensaje: 'Esta foto la está revisando otra persona.',
  },
  FOTO_YA_REVISADA: {
    status: 409,
    title: 'Foto ya revisada',
    mensaje: 'Esta foto ya se revisó.',
  },
  CONFIRMAR_RIESGO: {
    status: 422,
    title: 'Falta confirmar el riesgo',
    mensaje: 'Un QR fijo se puede copiar y compartir. Marca «Entiendo los riesgos» para crearlo.',
  },
  QR_YA_USADO: {
    status: 409,
    title: 'QR usado',
    mensaje: 'Este código ya fue usado.',
  },
  SIN_CHECK_IN: {
    status: 422,
    title: 'Falta el check-in',
    mensaje: 'Primero marca tu asistencia en la puerta.',
  },
  RETO_YA_COMPLETADO: {
    status: 409,
    title: 'Reto ya completado',
    mensaje: 'Ya completaste este reto.',
  },
  RETO_NO_DISPONIBLE: {
    status: 422,
    title: 'Reto no disponible',
    mensaje: 'Este reto no está activo ahora.',
  },
  // HU-M402: el servicio pone el número (`detail`).
  CUPO_DE_TANDA_LLENO: {
    status: 409,
    title: 'Tanda completa',
    mensaje: 'Ya entraron los primeros. ¡Más suerte en la próxima!',
  },
  // HU-M403: el código para escribir de una pantalla.
  CODIGO_CORTO_INVALIDO: {
    status: 422,
    title: 'Código incorrecto',
    mensaje: 'Ese código no es correcto. Revisa el que se ve ahora en la pantalla.',
  },
  CODIGO_CORTO_REPETIDO: {
    status: 409,
    title: 'Código repetido',
    mensaje: 'Escríbelo de nuevo cuando cambie.',
  },
  // T-M402: todavía no entró en el contrato del evento, o espera que suba su tope.
  RETO_EN_PREPARACION: {
    status: 409,
    title: 'Reto en preparación',
    mensaje: 'Este reto se está preparando. Intenta de nuevo en un momento.',
  },
  RETO_CON_PARTICIPACIONES: {
    status: 409,
    title: 'Reto con participaciones',
    mensaje: 'Este reto ya tiene participaciones. Puedes desactivarlo.',
  },
  // HU-M117: un reto que pide un premio no se borra.
  RETO_EN_USO: {
    status: 409,
    title: 'Reto en uso',
    mensaje: 'Este reto lo pide un premio o una ruta. Quítalo de ahí antes de borrarlo.',
  },
  // T-M403: falta un reto anterior de una ruta en orden; `detail` dice qué pierde si acepta.
  RETO_FUERA_DE_ORDEN: {
    status: 409,
    title: 'Todavía no te toca',
    mensaje: 'Todavía no te toca este reto. Si aceptas los puntos ahora, pierdes la ruta.',
  },
  RUTA_EN_USO: {
    status: 409,
    title: 'Ruta en uso',
    mensaje:
      'Ya hay personas que cumplieron retos de esta ruta: no se puede cambiar el orden. Crea otra ruta.',
  },
  TOPE_NO_BAJA: {
    status: 422,
    title: 'El tope solo sube',
    mensaje: 'Una vez publicado, el tope de un reto solo puede subir.',
  },
  TOPE_ALCANZADO: {
    status: 422,
    title: 'Tope alcanzado',
    mensaje: 'Este reto ya entregó todos sus premios.',
  },
  TOPE_PUNTOS_PERSONA: {
    status: 422,
    title: 'Máximo de puntos alcanzado',
    mensaje: 'Llegaste al máximo de puntos de este evento.',
  },
  // Canjes
  SALDO_INSUFICIENTE: {
    status: 409,
    title: 'Saldo insuficiente',
    mensaje: 'Te faltan puntos para este canje.',
  },
  PREMIO_AGOTADO: {
    status: 409,
    title: 'Premio agotado',
    mensaje: 'Este premio se agotó.',
  },
  CANJE_VENCIDO: {
    status: 422,
    title: 'Cobro vencido',
    mensaje: 'El cobro venció. Pide que generen uno nuevo.',
  },
  CANJE_YA_CONFIRMADO: {
    status: 409,
    title: 'Cobro pagado',
    mensaje: 'Este canje ya se confirmó.',
  },
  MAXIMO_POR_PERSONA: {
    status: 422,
    title: 'Máximo por persona',
    mensaje: 'Ya canjeaste el máximo de este premio.',
  },
  DEMASIADOS_SPONSORS: {
    status: 409,
    title: 'Demasiadas organizaciones',
    mensaje: 'Baja los PDF de a uno.',
  },
  // Planes y suscripciones (HU-M504 y HU-M505)
  PLAN_NO_DISPONIBLE: {
    status: 409,
    title: 'Plan no disponible',
    mensaje: 'Ese plan o esa duración ya no se ofrece. Actualiza la página y elige otra vez.',
  },
  PLAN_SIN_CAMBIOS: {
    status: 409,
    title: 'Sin cambios para publicar',
    mensaje: 'No hay cambios por publicar en este plan.',
  },
  SUSCRIPCION_SUPERPUESTA: {
    status: 409,
    title: 'Suscripciones superpuestas',
    mensaje: 'Esas fechas se pisan con otra suscripción de la organización.',
  },
  SUSCRIPCION_ESTADO_NO_PERMITIDO: {
    status: 409,
    title: 'Acción no permitida',
    mensaje: 'Esa acción no se puede hacer con la suscripción en su estado actual.',
  },
  // Límites según la suscripción (T-M503 §3). El `detail` lleva el texto según quién lo lee.
  SUSCRIPCION_REQUERIDA: {
    status: 409,
    title: 'Falta un plan',
    mensaje: 'La organización todavía no tiene un plan.',
  },
  SUSCRIPCION_NO_ACTIVA: {
    status: 409,
    title: 'Suscripción no activa',
    mensaje: 'El plan de la organización no cubre esta acción.',
  },
  CUPO_EVENTOS_AGOTADO: {
    status: 409,
    title: 'Sin eventos disponibles',
    mensaje: 'El plan ya no tiene eventos disponibles para esa fecha.',
  },
  LIMITE_DEL_PLAN: {
    status: 409,
    title: 'Límite del plan',
    mensaje: 'Llegaste al límite del plan.',
  },
  EVENTO_ANTES_DE_HORA: {
    status: 409,
    title: 'Todavía no se puede abrir',
    mensaje: 'Puedes abrir el evento desde 2 horas antes de que empiece.',
  },
  MODULO_NO_INCLUIDO: {
    status: 403,
    title: 'Función no incluida',
    mensaje: 'Esta función no está incluida en el plan de este evento.',
  },
  ACCESO_REPORTE_TERMINADO: {
    status: 410,
    title: 'Acceso terminado',
    mensaje: 'El acceso a este reporte terminó. Pídele al organizador que lo amplíe.',
  },
  // Las solicitudes de Comunidad (HU-M515).
  SOLICITUD_RESUELTA: {
    status: 409,
    title: 'La solicitud ya se resolvió',
    mensaje: 'Otra persona ya resolvió esta solicitud. Actualiza la página para ver cómo quedó.',
  },
  // Desbloquear un evento (HU-M514).
  CORTESIA_AGOTADA: {
    status: 409,
    title: 'Sin desbloqueos de cortesía',
    mensaje:
      'Ya usaste los desbloqueos de cortesía de tu plan. Puedes pedir este evento a Pasitos.',
  },
  DESBLOQUEO_NO_DISPONIBLE: {
    status: 409,
    title: 'No hace falta desbloquear',
    mensaje: 'Este evento ya tiene el reporte completo.',
  },
  // Extras (HU-M510) y pagos (HU-M509).
  EXTRA_EN_USO: {
    status: 409,
    title: 'Extra en uso',
    mensaje: 'Ese extra ya se usó.',
  },
  EXTRA_CON_PAGOS: {
    status: 409,
    title: 'Extra con pagos',
    mensaje: 'Ese extra tiene pagos. Primero anúlalos o devuélvelos.',
  },
  DEVOLUCION_MAYOR_AL_PAGO: {
    status: 409,
    title: 'Devolución mayor a lo pagado',
    mensaje: 'No se puede devolver más de lo que se pagó en esa moneda.',
  },
  PAGO_YA_ANULADO: {
    status: 409,
    title: 'Registro ya anulado',
    mensaje: 'Ese registro ya está anulado.',
  },
  REFERENCIA_REPETIDA: {
    status: 409,
    title: 'Comprobante repetido',
    mensaje: 'Ya hay otro pago con esa referencia y ese método.',
  },
} as const satisfies Record<string, DefinicionError>;

export interface DefinicionError {
  readonly status: number;
  readonly title: string;
  readonly mensaje: string;
}

export type CodigoError = keyof typeof CATALOGO_ERRORES;

/** Error de un campo, solo en `VALIDACION`. */
export interface ErrorDeCampo {
  readonly field: string;
  readonly code: string;
  readonly message: string;
}

/** Cuerpo de una respuesta de error (Problem Details, RFC 9457, con extensiones). */
export interface ProblemDetails {
  readonly type: string;
  readonly title: string;
  readonly status: number;
  readonly code: CodigoError;
  readonly detail: string;
  readonly traceId: string;
  readonly errors?: readonly ErrorDeCampo[];
  readonly meta?: Readonly<Record<string, unknown>>;
}

/** `urn:pasitos:error:<codigo-en-kebab>` mientras no exista el dominio. */
export function buildTipoError(code: CodigoError): string {
  return `urn:pasitos:error:${code.toLowerCase().replaceAll('_', '-')}`;
}

export function isCodigoError(valor: string): valor is CodigoError {
  return Object.hasOwn(CATALOGO_ERRORES, valor);
}
