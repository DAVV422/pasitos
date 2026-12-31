# Respuestas y errores del API

> **Estado:** ✅ vigente (D40) · **Última revisión:** 2026-11-13
> Cómo responde el API cuando una operación sale bien, cuando queda en proceso y cuando falla, y cómo lo maneja cada lado. Es el contrato entre [Backend](02-backend.md) y [Frontend](03-frontend.md).

## 1. Principios

1. **El código de estado HTTP dice qué pasó.** Nunca se responde `200` con un error adentro.
2. **Las respuestas exitosas devuelven el recurso directamente**, sin envoltorio (`{ data: ... }`).
3. **Los errores siguen un solo formato** para todo el API: *Problem Details* ([RFC 9457](https://www.rfc-editor.org/rfc/rfc9457)), con un **código propio** del catálogo.
4. **El cliente decide por código, no por texto.** Los textos pueden cambiar; los códigos no.
5. **Ningún error expone detalles internos:** ni trazas, ni SQL, ni nombres de tablas, ni datos de otras personas.
6. **Las operaciones que mueven puntos son idempotentes:** repetirlas no duplica nada.

### 1.1 ¿Envolver las respuestas exitosas? (D40 ✅: opción A)

Hay tres opciones comunes:

| Opción | Cómo se ve | A favor | En contra |
|---|---|---|---|
| **A · Recurso directo** (propuesta) | `{ "id": "...", "estado": "confirmado" }` | Es lo que hacen los API públicos grandes (GitHub, Stripe) y es lo que recomienda HTTP: el código de estado ya dice cómo salió | Si un día hay que agregar metadatos a una respuesta que no los tenía, cambia su forma |
| **B · Envoltorio mínimo** | `{ "data": { ... }, "meta": { ... } }` | Todas las respuestas tienen la misma forma; los metadatos (paginación, avisos) tienen su lugar sin romper nada | Un nivel más en cada respuesta, sin información nueva |
| **C · Envoltorio clásico** | `{ "status": 200, "success": true, "message": "Canje realizado", "data": { ... } }` | Muy usado en proyectos NestJS y Express; el equipo lo conoce | `status` y `success` repiten lo que ya dice HTTP y pueden contradecirlo (`200` con `success: false`). `message` pone en el backend textos que son del frontend |

**Decisión:** A. **C se descartó porque:**
- El texto que ve la persona lo decide el frontend según el código (`libs/dominio/textos`). Un `message` del backend termina mostrándose tal cual o ignorándose.
- `status` dentro del cuerpo puede no coincidir con el estado HTTP.

En cualquiera de las tres, **los errores siguen el formato de §4**.

## 2. Formato general

- JSON en UTF-8. Campos en `camelCase`.
- **Fechas** en ISO 8601 UTC: `"2026-11-21T14:05:00.000Z"`.
- **Ids** como texto (UUID v7). **Puntos** como enteros.
- Campos opcionales sin valor: se omiten o van en `null`, según el esquema; nunca `""` para decir "no hay".
- **Versión** en la ruta: `/api/v1/...`. Agregar campos no cambia la versión; quitar o cambiar el significado de un campo sí.
- Cada respuesta lleva el header `X-Request-Id` con el `traceId`.

## 3. Respuestas exitosas

| Situación | Estado | Cuerpo |
|---|---|---|
| Consulta de un recurso | `200 OK` | El recurso |
| Consulta de una lista | `200 OK` | `{ items, pagination }` |
| Creación | `201 Created` | El recurso creado + header `Location` |
| Acción sobre un recurso (confirmar, anular, marcar asistencia) | `200 OK` | El recurso en su nuevo estado |
| Tarea que sigue en segundo plano (reporte, exportación) | `202 Accepted` | La operación y dónde consultarla (§7) |
| Acción sin nada que devolver (cerrar sesión) | `204 No Content` | Vacío |

**Un recurso:**

```http
POST /api/v1/eventos/01JF.../canjes/01JG.../confirmar
Idempotency-Key: 9b2f6c1e-3d4a-4f6b-9a7e-2c1d0e8f7a6b
```

```json
{
  "id": "01JG8Z3K2M7Q9R4T6V8X0Y2A4C",
  "comprobante": "C-4821",
  "estado": "confirmado",
  "premio": { "id": "01JF...", "nombre": "Café" },
  "puntos": 30,
  "saldo": 50,
  "createdAt": "2026-11-21T14:05:00.000Z"
}
```

**Una lista** (paginación por cursor):

```json
{
  "items": [ { "id": "...", "nombre": "Charla de apertura", "puntos": 20 } ],
  "pagination": { "limit": 20, "nextCursor": "eyJpZCI6IjAxSkYuLi4ifQ" }
}
```

`nextCursor` es `null` cuando no hay más páginas. Se pide la siguiente con `?cursor=...&limit=20` (máximo 100).

## 4. Errores

### 4.1 Formato

```http
HTTP/1.1 409 Conflict
Content-Type: application/problem+json
X-Request-Id: 01JG8Z5W1B3D5F7H9K1M3P5R7T
```

```json
{
  "type": "urn:pasitos:error:saldo-insuficiente",
  "title": "Saldo insuficiente",
  "status": 409,
  "code": "SALDO_INSUFICIENTE",
  "detail": "Te faltan 10 puntos para este canje.",
  "traceId": "01JG8Z5W1B3D5F7H9K1M3P5R7T",
  "meta": { "faltan": 10 }
}
```

| Campo | Qué es | Siempre |
|---|---|---|
| `type` | Identificador del tipo de error. Cuando exista el dominio, será una URL a su documentación | Sí |
| `title` | Nombre corto del error, igual para todas las veces que ocurre | Sí |
| `status` | El mismo código HTTP | Sí |
| `code` | **Código del catálogo** (§4.3). Es lo que usa el cliente | Sí |
| `detail` | Explicación para la persona, en español, sin datos internos | Sí |
| `traceId` | Para encontrar el caso en los logs | Sí |
| `errors` | Lista de errores por campo, solo en `VALIDACION` | No |
| `meta` | Datos útiles para la pantalla (`faltan`, `reintentarEn`) | No |

**Error de validación:**

```json
{
  "type": "urn:pasitos:error:validacion",
  "title": "Datos inválidos",
  "status": 400,
  "code": "VALIDACION",
  "detail": "Revisa los campos marcados.",
  "traceId": "01JG...",
  "errors": [
    { "field": "nombre", "code": "REQUERIDO", "message": "Escribe el nombre del asistente." },
    { "field": "email", "code": "FORMATO_INVALIDO", "message": "El correo no tiene un formato válido." }
  ]
}
```

### 4.2 Qué código HTTP corresponde

| Estado | Cuándo | Ejemplos de `code` |
|---|---|---|
| `400` | La entrada no cumple el esquema | `VALIDACION` |
| `401` | No hay sesión o venció | `NO_AUTENTICADO`, `SESION_VENCIDA`, `CREDENCIALES_INVALIDAS` |
| `403` | Hay sesión, pero no tiene permiso | `SIN_PERMISO`, `DISPOSITIVO_NO_VINCULADO`, `FIRMA_INVALIDA` |
| `404` | No existe, **o existe pero es de otro evento** (no se revela) | `NO_ENCONTRADO` |
| `409` | Choca con el estado actual | `SALDO_INSUFICIENTE`, `RETO_YA_COMPLETADO`, `PREMIO_AGOTADO`, `INVITACION_YA_USADA`, `IDEMPOTENCIA_CONFLICTO` |
| `422` | Está bien formado, pero una regla del negocio no lo permite | `EVENTO_CERRADO`, `SIN_CHECK_IN`, `QR_VENCIDO`, `TOPE_ALCANZADO`, `LIMITE_REGISTRO_ALCANZADO` |
| `429` | Demasiados intentos (con header `Retry-After`) | `DEMASIADOS_INTENTOS` |
| `500` | Error inesperado | `ERROR_INTERNO` |
| `503` | Una dependencia no está disponible o hay mantenimiento | `SERVICIO_NO_DISPONIBLE` |

### 4.3 Catálogo de códigos

El catálogo vive en **`libs/dominio/errores.ts`** y es la única fuente: de ahí salen el estado HTTP, el `title` y el texto por defecto. Agregar un código es parte del PR que lo usa.

| Código | Estado | Texto para la persona |
|---|---|---|
| **Generales** | | |
| `VALIDACION` | 400 | Revisa los campos marcados. |
| `NO_ENCONTRADO` | 404 | No encontramos lo que buscas. |
| `DEMASIADOS_INTENTOS` | 429 | Espera un momento e intenta de nuevo. |
| `ERROR_INTERNO` | 500 | Algo salió mal. Intenta de nuevo. |
| `SERVICIO_NO_DISPONIBLE` | 503 | El servicio no está disponible en este momento. |
| `IDEMPOTENCIA_CONFLICTO` | 409 | Esta operación ya se envió con otros datos. |
| **Equipo y sesión** | | |
| `NO_AUTENTICADO` | 401 | Inicia sesión para continuar. |
| `SESION_VENCIDA` | 401 | Tu sesión venció. Inicia sesión de nuevo. |
| `CREDENCIALES_INVALIDAS` | 401 | El correo o la contraseña no son correctos. |
| `SIN_PERMISO` | 403 | No tienes permiso para esto. |
| `SEGUNDO_FACTOR_REQUERIDO` | 401 | Confirma tu identidad con tu segundo factor. |
| `CODIGO_INVALIDO` | 401 | El código no es correcto o ya venció. Prueba con el que muestra tu app ahora. |
| `PASSWORD_INSEGURA` | 422 | Elige otra contraseña: esta es muy corta o muy conocida. |
| `ENLACE_VENCIDO` | 422 | Este enlace ya no sirve. Pide uno nuevo. |
| `ENLACE_YA_USADO` | 409 | Este enlace ya se usó. Si eras tú, entra con tu cuenta. |
| `INVITACION_EQUIPO_OTRO_CORREO` | 403 | Esta invitación es para otro correo. Entra con esa cuenta. |
| `ROL_NO_PERMITIDO` | 403 | No puedes invitar, cambiar ni quitar a alguien con ese rol. |
| `AJUSTE_PROPIO` | 403 | No puedes ajustar tus propios puntos. |
| `PIN_INVALIDO` | 403 | El PIN no es correcto. |
| **Acceso del asistente** | | |
| `INVITACION_YA_USADA` | 409 | Esta invitación ya se abrió en otro celular. Pide ayuda en la puerta. |
| `INVITACION_REVOCADA` | 422 | Este acceso ya no es válido. Pide uno nuevo en la puerta. |
| `QR_ASISTENTE_VENCIDO` | 422 | El código venció. Pide al registrador que lo genere de nuevo. |
| `NAVEGADOR_NO_SOPORTADO` | 422 | Abre el enlace en Chrome o Safari, no dentro de otra app. |
| `DISPOSITIVO_NO_VINCULADO` | 403 | Este celular no tiene tu acceso. Pídelo en la puerta. |
| `FIRMA_INVALIDA` | 403 | No pudimos verificar tu celular. Pide ayuda en la puerta. |
| `SIN_CHECK_IN` | 422 | Primero marca tu asistencia en la puerta. |
| `DISPOSITIVO_YA_VINCULADO` | 409 | Este navegador ya tiene otra entrada en este evento. |
| **Puerta** | | |
| `LIMITE_REGISTRO_ALCANZADO` | 422 | Se alcanzó el límite de registros en puerta. |
| `REGISTRO_PUERTA_CERRADO` | 422 | El registro en la puerta está cerrado para este evento. |
| `ASISTENTE_YA_REGISTRADO` | 409 | Esta persona ya está registrada en el evento. |
| `ASISTENTE_POSIBLE_DUPLICADO` | 409 | Ya hay alguien con un nombre o correo parecido. Revisa antes de continuar. |
| `CHECK_IN_YA_HECHO` | 409 | Esta persona ya está presente. |
| `ASISTENTE_CANCELADO` | 422 | Esta persona ya no está en la lista del evento. |
| `MOTIVO_REQUERIDO` | 422 | Esta persona ya tiene un celular vinculado. Indica el motivo para cambiarlo. |
| `ALERTA_YA_ATENDIDA` | 409 | Otra persona ya está atendiendo este aviso. |
| **Archivos** ([Subida de archivos §6](../04-tecnico/10-subida-de-archivos.md#6-errores)) | | |
| `ARCHIVO_MUY_GRANDE` | 413 | El archivo supera el tamaño máximo. |
| `ARCHIVO_TIPO_NO_PERMITIDO` | 422 | Este tipo de archivo no está permitido. Usa PNG, JPEG o WebP. |
| `ARCHIVO_CORRUPTO` | 422 | No pudimos abrir el archivo. Puede estar dañado. |
| `ARCHIVO_INVALIDO` | 400 | El archivo no cumple los requisitos. |
| **Retos y puntos** | | |
| `QR_VENCIDO` | 422 | Este QR ya venció. Escanea el que se ve ahora en la pantalla. Bajo demanda (`meta.bajoDemanda`): Se acabó el tiempo de este código. Pide que te muestren uno nuevo. |
| `QR_ANULADO` | 422 | Este código fue cancelado. Pide que te muestren uno nuevo. |
| `QR_INVALIDO` | 422 | Este QR no es de Pasitos o no es de este evento. |
| `RETO_YA_COMPLETADO` | 409 | Ya completaste este reto. |
| `QR_YA_USADO` | 409 | Este código ya fue usado. |
| `RETO_NO_DISPONIBLE` | 422 | Este reto no está activo ahora. |
| `TOPE_ALCANZADO` | 422 | Este reto ya entregó todos sus premios. |
| `RETO_EN_PREPARACION` | 409 | Este reto se está preparando. Intenta de nuevo en un momento. |
| `RETO_FUERA_DE_ORDEN` | 409 | Todavía no te toca este reto. Puedes seguir la ruta, o aceptar sus puntos y perderla. `meta`: `puntos`, `rutas` (`nombre`, `puntos`) y, con QR o código, `prueba` y `segundos`: se acepta con `POST /app/reclamos/fuera-de-orden` |
| `RUTA_EN_USO` | 409 | Ya hay personas que cumplieron retos de esta ruta: no se puede cambiar el orden. Crea otra ruta. |
| `CUPO_DE_TANDA_LLENO` | 409 | Ya entraron los primeros. ¡Más suerte en la próxima! |
| `CODIGO_CORTO_INVALIDO` | 422 | Ese código no es correcto. Revisa el que se ve ahora en la pantalla. |
| `CODIGO_CORTO_REPETIDO` | 409 | Escríbelo de nuevo cuando cambie. |
| `DESBLOQUEO_REQUERIDO` | 422 | Escanea el QR del lugar para responder. |
| `DESBLOQUEO_VENCIDO` | 422 | Se acabó el tiempo para responder. Escanea el QR de nuevo. |
| `ACTUALIZAR_APP` | 409 | Actualiza la app para responder: ciérrala, ábrela y escanea de nuevo. Es para una app vieja que escanea un reto con candado: no manda `conCandado: true` |
| `CLAVE_NO_ABIERTA` | 422 | Todavía no se puede escribir la palabra clave. |
| `ESPERA_ENTRE_INTENTOS` | 422 | Todavía no puedes intentarlo de nuevo. |
| `INTENTO_CERRADO` | 409 | Ese intento ya terminó. Vuelve al reto para empezar de nuevo. |
| `CONTENIDO_CAMBIADO` | 409 | Otra persona cambió este cuestionario. Vuelve a cargarlo antes de guardar. |
| `ENCUESTA_CERRADA` | 409 | Esta encuesta ya cerró. |
| `RETO_CON_PARTICIPACIONES` | 409 | Este reto ya tiene participaciones. Puedes desactivarlo. |
| `TOPE_NO_BAJA` | 422 | Una vez publicado, el tope de un reto solo puede subir. |
| `TOPE_PUNTOS_PERSONA` | 422 | Llegaste al máximo de puntos de este evento. |
| **Canjes** | | |
| `SALDO_INSUFICIENTE` | 409 | Te faltan puntos para este canje. |
| `PREMIO_AGOTADO` | 409 | Este premio se agotó. |
| `CANJE_VENCIDO` | 422 | El cobro venció. Pide que generen uno nuevo. |
| `CANJE_YA_CONFIRMADO` | 409 | Este canje ya se confirmó. |
| `YA_ANULADO` | 409 | Esto ya se anuló. |
| `MAXIMO_POR_PERSONA` | 422 | Ya canjeaste el máximo de este premio. |
| **Evento** | | |
| `EVENTO_CERRADO` | 422 | El evento ya cerró. Los puntos vencieron. |
| `TERMINAL_DESCONECTADA` | 401 | Esta pantalla se desconectó. Pide que la conecten de nuevo. |
| `ASISTENTE_YA_REGISTRADO` | 409 | Esa persona ya está en la lista. |
| `ASISTENTE_POSIBLE_DUPLICADO` | 409 | Hay alguien con un nombre muy parecido en la lista. |
| `INVITACION_YA_USADA` | 409 | Esta persona ya abrió su invitación. Si cambió de celular, se hace en la puerta. |
| `IMPORTACION_INVALIDA` | 422 | No encontramos la columna del nombre. |
| `OPERACION_NO_LISTA` | 409 | La operación todavía no terminó o ya venció. |
| `STOCK_MENOR_A_COMPROMETIDO` | 422 | El stock no puede ser menor que lo reservado y lo ya entregado. |
| `PREMIO_CON_CANJES` | 409 | Este premio ya tuvo canjes. Puedes ocultarlo. |
| `LUGAR_EN_USO` | 409 | Este lugar se usa en otra parte. Quita esa referencia primero. |
| `RECURSO_EN_USO` | 409 | Se usa en otra parte. Quita esa referencia primero. |
| **Planes (consola de Pasitos)** | | |
| `PLAN_NO_DISPONIBLE` | 409 | Ese plan o esa duración ya no se ofrece. Actualiza la página y elige otra vez. |
| `PLAN_SIN_CAMBIOS` | 409 | No hay cambios por publicar en este plan. |
| `SUSCRIPCION_SUPERPUESTA` | 409 | Esas fechas se pisan con otra suscripción de la organización. |
| `SUSCRIPCION_ESTADO_NO_PERMITIDO` | 409 | Esa acción no se puede hacer con la suscripción en su estado actual. |
| `EXTRA_EN_USO` | 409 | Ese extra ya se usó. |
| `EXTRA_CON_PAGOS` | 409 | Ese extra tiene pagos. Primero anúlalos o devuélvelos. |
| `DEVOLUCION_MAYOR_AL_PAGO` | 409 | No se puede devolver más de lo que se pagó en esa moneda. |
| `PAGO_YA_ANULADO` | 409 | Ese registro ya está anulado. |
| `REFERENCIA_REPETIDA` | 409 | Ya hay otro pago con esa referencia y ese método. |
| `SUSCRIPCION_REQUERIDA` | 409 | La organización todavía no tiene un plan. |
| `SUSCRIPCION_NO_ACTIVA` | 409 | El plan de la organización no cubre esta acción. |
| `CUPO_EVENTOS_AGOTADO` | 409 | El plan ya no tiene eventos disponibles para esa fecha. |
| `LIMITE_DEL_PLAN` | 409 | Llegaste al límite del plan. |
| `EVENTO_ANTES_DE_HORA` | 409 | Puedes abrir el evento desde 2 horas antes de que empiece. |
| `MODULO_NO_INCLUIDO` | 403 | Esta función no está incluida en el plan de este evento. |
| `CORTESIA_AGOTADA` | 409 | Ya usaste los desbloqueos de cortesía de tu plan. Puedes pedir este evento a Pasitos. |
| `DESBLOQUEO_NO_DISPONIBLE` | 409 | Este evento ya tiene el reporte completo. |
| `ACCESO_REPORTE_TERMINADO` | 410 | El acceso a este reporte terminó. Pídele al organizador que lo amplíe. |
| `SOLICITUD_RESUELTA` | 409 | Otra persona ya resolvió esta solicitud. Actualiza la página para ver cómo quedó. |

De `SUSCRIPCION_REQUERIDA` a `MODULO_NO_INCLUIDO`, el `detail` cambia según quién lo lee: al dueño le dice sus fechas y cómo resolverlo; a los demás, que hablen con el dueño. `meta` nunca lleva precios.
| `EVENTO_NO_PUBLICABLE` | 422 | Todavía falta completar algo para publicar el evento. |
| `EVENTO_SIN_CONTRATO` | 409 | Todavía estamos registrando el evento en Stellar. Prueba en un minuto. |
| `TRANSICION_NO_PERMITIDA` | 409 | El evento no está en un estado que permita este cambio. Recarga la página. |
| `EVENTO_NO_INICIADO` | 422 | El evento todavía no empezó. |
| `EVENTO_NO_ACTIVO` | 422 | El evento no está en curso. |
| `EVENTO_SIN_PAGINA_PUBLICA` | 404 | Este evento no tiene página pública. |

## 5. Del lado del backend

- Los servicios lanzan **`AppError`** con un código del catálogo y, si hace falta, `meta`:

  ```ts
  throw new AppError('SALDO_INSUFICIENTE', { meta: { faltan: costo - saldo } });
  ```

- Un **`ProblemDetailsFilter` global** convierte todo en la respuesta de §4.1:

| Lo que llega al filtro | Lo que responde |
|---|---|
| `AppError` | Su código, estado y texto del catálogo |
| Error de Zod (entrada inválida) | `400 VALIDACION` con `errors[]` |
| `HttpException` de NestJS o Fastify (por ejemplo, ruta inexistente) | Su estado, con el código general que corresponda |
| Cualquier otro error | `500 ERROR_INTERNO`. Se registra con su traza en los logs y en Sentry; al cliente solo le llega el mensaje genérico |

- **Recursos de otro evento:** se responde `404 NO_ENCONTRADO`, no `403`, para no revelar que existen.
- **Login:** el mismo `CREDENCIALES_INVALIDAS` si el correo no existe o si la contraseña está mal.

## 6. Operaciones que mueven puntos: idempotencia

Ganar puntos, confirmar un canje, hacer un ajuste y registrar en la puerta llevan el header **`Idempotency-Key`** (un UUID que genera el cliente por cada intento del usuario).

| Caso | Respuesta |
|---|---|
| Primera vez | Se procesa y se guarda la respuesta junto con la clave (24 h) |
| Misma clave y mismo cuerpo | **Se devuelve la respuesta guardada**, sin procesar de nuevo |
| Misma clave, otro cuerpo | `409 IDEMPOTENCIA_CONFLICTO` |
| La primera todavía se está procesando | `409 IDEMPOTENCIA_CONFLICTO` con `meta.enProceso: true`; el cliente reintenta en 1 s |
| Sin la clave | `400 VALIDACION` |

Así, si el celular pierde la señal justo al confirmar, el reintento devuelve el mismo canje en lugar de cobrar dos veces.

## 7. Operaciones en segundo plano

Lo que tarda más de un segundo (generar el reporte, exportar invitados, enviar invitaciones masivas) **no se espera en el request**:

```http
POST /api/v1/eventos/01JF.../reportes
→ 202 Accepted
Location: /api/v1/operaciones/01JH...
```

```json
{ "id": "01JH...", "tipo": "build-reporte", "estado": "en_proceso", "createdAt": "..." }
```

`GET /api/v1/operaciones/:id` devuelve el estado:

| `estado` | Qué trae |
|---|---|
| `en_proceso` | `progreso` opcional (0–100) |
| `completada` | `resultado` (por ejemplo, la URL del reporte) |
| `fallida` | `error` con el mismo formato de §4.1 |

El panel también recibe el cambio por SSE, sin tener que consultar a cada rato.

## 8. Eventos en vivo (SSE)

- Endpoint por app: `GET /api/v1/eventos/:eventoId/en-vivo`.
- Nombre del evento: `<dominio>.<participio>`, en español: `canje.confirmado`, `asistencia.registrada`, `reto.completado`, `lote.anclado`, `alerta.creada`.
- Datos en JSON con el mismo formato que las respuestas del API.
- Cada mensaje lleva `id:` para que el navegador retome desde el último recibido si se corta la conexión.

```text
id: 01JG8Z...
event: canje.confirmado
data: {"canjeId":"01JG...","comprobante":"C-4821","mesaId":"01JF..."}
```

## 9. Del lado del frontend

El resumen está en [Frontend §5](03-frontend.md#5-manejo-de-respuestas-y-errores):

- El `erroresInterceptor` convierte toda respuesta de error, la falta de red y el tiempo agotado en un **`ErrorApi`** (`code`, `status`, `detail`, `traceId`, `errors`, `meta`). La falta de red usa el código local `SIN_CONEXION`.
- La pantalla elige qué hacer según el **código**; el texto sale de `libs/dominio/textos/errores.ts`.
- Si llega un código que la app no conoce, muestra el `detail` del servidor y el código de soporte.
