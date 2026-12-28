# Política de privacidad de Pasitos

> **Estado:** 📝 versión beta, **antes de constituir la empresa** · ✅ 1.6 vigente · 🔍 conviene una revisión legal antes de los eventos con público abierto y al constituirse · **Última revisión:** 2026-12-28
> ✅ **1.6 vigente desde el 28/12/2026** (T-M404, `VERSION_TERMINOS = 'beta-2026-12-28'`): suma los **cuestionarios y las encuestas**: qué se guarda de lo que responde cada persona, quién lo ve, que las encuestas anónimas se muestran sin nombres y recién al cerrarlas, y que se puede pedir que se borre. Cambian §2, §4, §6, §7, §8, §10 y el anexo. Va junto con los [términos 1.5](03-terminos-y-condiciones.md).
> ✅ **1.5 vigente desde el 27/12/2026** (`VERSION_TERMINOS = 'beta-2026-12-27'`): el organizador puede pedir el **correo** como obligatorio, opcional o no pedirlo; hasta ahora siempre era opcional (§2, §8 y §11). Además, el menú de la app que se llamaba *Mi cuenta* ahora dice **Perfil** (HU-M301). Va junto con los [términos 1.4](03-terminos-y-condiciones.md).
> ✅ **1.4 vigente desde el 11/12/2026** (HU-M210, `VERSION_TERMINOS = 'beta-2026-12-11'`): suma las **listas para sorteos**. El organizador y el coorganizador pueden descargar la lista de quienes cumplieron un reto o canjearon un premio, **con el carnet completo**. Hasta ahora el organizador solo veía el carnet oculto. Cambian §2 (carnet), §4, §6, §7 y el anexo. Va junto con los [términos 1.3](03-terminos-y-condiciones.md). Se publicó en el mismo commit que HU-M210, sin aviso aparte (decidido el 11/12).
> ✅ **1.3 aprobada el 02/12/2026** (`VERSION_TERMINOS = 'beta-2026-12-02'`): Pasitos pasa de **piloto a beta** (§1 y donde decía *"en el piloto"*); las fotos de los retos **ya no se borran a los 30 o 90 días**; se guardan para que la persona las vea y las descargue en *Mi cuenta → Mis fotos*. Solo las inapropiadas se siguen borrando a los 7 días. Cambian §2 (fotos), §7, §8 y el anexo.
> ✅ **1.2 vigente desde el 21/11/2026:** suma el **número de celular** del asistente (HU-411): solo si el evento lo pide, para que el organizador lo contacte; Pasitos no manda mensajes. Cambian §2, §4, §6, §7, §8 y §11.
> ✅ **1.1 aprobada el 19/11/2026.** Puesta al día con lo que la app hace desde la fase 3: el **carnet**, las **fotos de los retos**, el **autorregistro**, los **grupos** y el formulario de contacto. El responsable es el equipo del proyecto (ver los [Términos §13](03-terminos-y-condiciones.md#13-si-pasitos-se-constituye-como-empresa)). Las notas para el equipo están en el [anexo](#anexo-notas-para-el-equipo-no-se-publica), que no se publica.
> **Lo que va entre llaves** (`{correoPrivacidad}`, `{sitio}`, `{vigenteDesde}`) se completa solo con [`libs/dominio/src/legal/config.ts`](../../libs/dominio/src/legal/config.ts). Después de cambiar este texto: `pnpm legal`.

---

**Versión:** beta 1.6 · **Vigente desde:** {vigenteDesde}

En Pasitos te explicamos qué datos tuyos usamos, para qué, por cuánto tiempo y qué puedes hacer con ellos. Lo escribimos en palabras simples.

## 1. Quiénes somos

**Pasitos** es una plataforma para eventos en la que los asistentes ganan puntos por participar y los canjean por productos dentro del evento.

Es un **proyecto en etapa beta**: ya se usa en eventos reales y sigue en desarrollo. Lo hace un equipo de personas en Bolivia y **todavía no es una empresa constituida**. Mientras dure la beta, el responsable de tus datos es **el equipo del proyecto Pasitos** ("Pasitos" o "nosotros"). Cuando Pasitos se constituya como empresa, esa empresa asumirá esta política y te lo avisaremos.

Contacto para temas de privacidad: **{correoPrivacidad}**.

**Quién decide sobre tus datos:**
- El **organizador del evento** decide a quién invita, qué datos carga, si pide el carnet, qué retos hay y cómo usa las fotos autorizadas. Pasitos usa esos datos **por cuenta del organizador**, para que el evento funcione.
- Pasitos usa por **cuenta propia** los datos técnicos de tu dispositivo, para la seguridad de la plataforma y para evitar trampas (sección 3).

## 2. Qué datos usamos

### Si participas como asistente

| Dato | De dónde viene | Obligatorio |
|---|---|---|
| Nombre | De la lista del organizador, de lo que le dices al registrador o de lo que escribes al registrarte con el QR del evento | Sí |
| Correo electrónico | De la lista del organizador, de lo que le dices al registrador o de lo que escribes, si el evento lo pide | **Solo si el evento lo pide como obligatorio** |
| **Número de celular** | De la lista del organizador, de lo que le dices al registrador o de lo que escribes, si el evento lo pide | **Solo si el evento lo pide como obligatorio** |
| **Carnet de identidad** | Lo escribes tú, si el evento lo pide, o el registrador desde tu documento | **Solo si el evento lo pide** |
| Código de asistente (por ejemplo `A-0231`) | Lo crea Pasitos para ese evento | Sí |
| Grupo (por ejemplo *VIP*) | Lo asigna el organizador | No |
| Asistencia: cuándo llegaste y quién te registró | El registrador o el QR de registro | Sí |
| Movimientos de puntos: retos completados, canjes, ajustes | Tu uso de la app | Sí |
| **Fotos de los retos** y si autorizaste su uso en redes | Tú, al completar un reto con foto | Solo si haces esos retos |
| **Respuestas de cuestionarios y encuestas**: lo que marcas o escribes, si acertaste, cuándo lo enviaste y cuánto tardaste | Tú, al responder un reto de ese tipo | Solo si haces esos retos |
| Que pediste **más tiempo** para responder | Tú, si tocas *Necesito más tiempo* | No |
| **Datos técnicos de tu dispositivo** (sección 3) | Tu navegador, al vincularlo y al usar la app | Sí |

### El carnet de identidad

Algunos eventos piden el carnet para **comprobar que cada persona participa una sola vez**, para entregar ciertos premios y para entregar el premio de un **sorteo** a la persona correcta.
- **Se guarda cifrado.** La persona del equipo que lo verifica lo ve completo **solo en la pantalla de verificación**, para compararlo con tu documento. En el resto del panel se ve oculto (`•••567`).
- **El organizador y el coorganizador lo ven completo en las listas para sorteos** que descargan (sección 6). Nadie más del equipo descarga esas listas.
- **No sale nunca** en el reporte, en Stellar, en los registros técnicos ni en los correos.
- El mismo carnet **no se puede verificar en dos cuentas** del mismo evento.
- **Se borra 30 días después del cierre** del evento. Después solo queda que tu carnet fue verificado, no el número.

### Las fotos de los retos

- **Las ve el equipo del reto y el organizador,** para darte los puntos.
- Al procesarla, **le quitamos los datos ocultos** (la ubicación GPS, el modelo de la cámara) y guardamos un resumen de la imagen para detectar fotos repetidas entre cuentas.
- **Usarla en redes es aparte:** solo si lo autorizaste. Puedes **retirar la autorización** cuando quieras en *Perfil → Mis fotos*: deja de estar en las descargas para redes. Si ya se había descargado, avisamos al organizador para que no la publique.
- **Las ves y las descargas** en *Perfil → Mis fotos*: las aprobadas, las rechazadas (con el motivo) y las que están en revisión. Una foto rechazada por inapropiada no se muestra.
- **Se guardan** para que las sigas teniendo después del evento. **Las inapropiadas se borran del servidor 7 días después del cierre**: queda que mandaste una foto, sin la imagen. Si quieres que borremos las tuyas, escríbenos (sección 8).

### Los cuestionarios y las encuestas

Algunos retos piden escribir una palabra clave, contestar preguntas o responder una encuesta.
- **El organizador y el coorganizador ven tus respuestas** con tu nombre, para saber qué se entendió y qué opina la gente. Los sponsors ven **solo totales**: nunca tu nombre ni lo que escribiste.
- **Si la encuesta es anónima,** el equipo del evento ve las respuestas **sin nombres, y recién cuando la cierra**. Pasitos guarda que la respondiste, para darte los puntos una sola vez. La app te lo dice antes de responder.
- **Una encuesta anónima con muy pocas respuestas puede dejar adivinar** de quién es cada una.
- **Si pides más tiempo,** el equipo ve cuántas personas lo pidieron, no quiénes. No te preguntamos el motivo.
- **No escribas datos personales** en las respuestas de texto: ni tuyos ni de otras personas.

### Si formas parte del equipo de un evento o de Pasitos

Nombre, correo, rol, contraseña (guardada cifrada, nunca la vemos), tu segundo factor si lo usas y el registro de las acciones que haces en la plataforma (bitácora).

### Si nos escribes desde el formulario de contacto

Nombre, correo, organización, datos del evento que nos cuentes y tu mensaje. Solo los usamos para responderte, y los borramos a los **12 meses**.

### Lo que no usamos

- Tu ubicación GPS, tus contactos ni nada fuera de Pasitos.
- Datos de pago: la plataforma no recibe pagos.
- Cookies de publicidad o de seguimiento entre sitios.

## 3. Datos técnicos de tu dispositivo

Tu entrada en Pasitos queda **vinculada al navegador de tu celular**. Para que nadie use tu entrada ni junte varias, registramos:

- **Al vincular tu celular:**
  - un identificador de dispositivo creado por Pasitos;
  - una llave de seguridad que se crea en tu navegador y no sale de él;
  - el tipo y la versión del navegador y del sistema operativo;
  - la marca y el modelo del celular, cuando el navegador los informa;
  - el tamaño de pantalla, el idioma y la zona horaria;
  - algunas características técnicas del equipo;
  - tu dirección IP y tu proveedor de internet;
  - un resumen (huella) de esos datos.
- **Cada vez que ganas o canjeas puntos:** el identificador de dispositivo, la IP, la hora y el resultado.
- **Intentos fallidos:** por ejemplo, si alguien intenta abrir tu enlace de invitación en otro celular.

**Para qué:** solo para detectar y frenar trampas, y para que tú y el organizador puedan ver si alguien usó tu entrada. **No los usamos para publicidad ni para crear perfiles, y no se los damos a sponsors.** El organizador ve las alertas y el modelo de tu celular, pero no tu IP ni la huella.

**Cuánto tiempo:** se borran automáticamente **30 días después del cierre** del evento.

## 4. Para qué usamos tus datos

| Para qué | Datos |
|---|---|
| Dejarte entrar al evento y a la app | Nombre, correo, código de asistente, dispositivo |
| Registrar tu asistencia, tus puntos y tus canjes | Asistencia y movimientos |
| Comprobar que participas una sola vez, si el evento lo pide | Carnet |
| Darte los puntos de los retos con foto y, si lo autorizaste, usar la foto en redes | Fotos |
| Darte los puntos de los cuestionarios y las encuestas, y mostrar sus resultados | Respuestas |
| Darte el doble de tiempo para responder, si lo pides | Que pediste más tiempo |
| Avisarte: invitación, confirmación de que te registraste, recordatorio la víspera | Correo, si lo diste |
| Que el **organizador** te pueda contactar sobre el evento, por ejemplo por WhatsApp. **Pasitos no te manda mensajes al celular** | Celular, si lo diste |
| Que el **organizador** haga **sorteos** entre quienes completaron un reto o canjearon un premio, avise a quien gana y le entregue el premio | Nombre, correo, celular y carnet, si los diste; los retos que completaste y los premios que canjeaste |
| Evitar trampas y proteger tu entrada | Datos técnicos del dispositivo, fotos repetidas, carnet repetido |
| Darle al organizador y a los sponsors el **reporte del evento** | Solo totales, por ejemplo *"287 asistentes, 140 en la charla de las 10:00"*. Nunca tu nombre, tu correo, tu celular ni tu carnet |
| Guardar tu **historial de participación**, para que más adelante lo veas en tu cuenta (sección 7) | Nombre, correo, asistencia y movimientos |
| Atender reclamos y resolver problemas | Lo necesario para cada caso |

**Cuándo podemos usarlos:**
- Con **tu consentimiento**, que das al aceptar esta política cuando vinculas tu celular o te registras, y al autorizar el uso de una foto.
- Porque son **necesarios para prestarte el servicio** que pediste al participar del evento.
- Por **seguridad de la plataforma**, en el caso de los datos técnicos.

Tratamos tus datos conforme a la **Constitución Política del Estado** y las normas bolivianas que se aplican a los servicios digitales.

## 5. El registro en Stellar

Para que nadie pueda inflar los números del evento, Pasitos guarda cada pocos minutos una **huella** de los movimientos de puntos en **Stellar**, una red pública que nadie puede modificar. Durante la beta se usa su **red de pruebas (testnet)**.

- **En Stellar no hay datos personales:** ni tu nombre, ni tu correo, ni tu celular, ni tu carnet, ni tu dispositivo, ni tus fotos. Solo huellas y totales.
- El **archivo público de cada lote** usa un identificador anónimo distinto en cada evento, no tu nombre. En eventos de menos de 30 personas, solo se publican los totales.
- Lo que se registra en Stellar **no se puede borrar**, por la forma en que funciona la red. Por eso nunca registramos ahí nada que te identifique.
- **La relación entre tu nombre y ese identificador anónimo nunca se publica.** Solo la conoce Pasitos.

## 6. Con quién compartimos tus datos

- **El organizador del evento:** tu nombre, correo, celular, código, grupo, asistencia, puntos, canjes, tus fotos, si autorizaste su uso, tus respuestas de cuestionarios y encuestas (las anónimas, sin tu nombre) y las alertas de seguridad de tu entrada. Tu carnet, oculto (`•••567`), salvo en las **listas para sorteos**:
  - el organizador y su coorganizador pueden descargar la lista de quienes completaron un reto o canjearon un premio, con tu **nombre, correo, celular y carnet completo**, para hacer el sorteo y entregar el premio;
  - **no entras en esas listas** si te sacaron del evento o si los retos o canjes se anularon por trampa;
  - **cada descarga queda registrada** con el nombre de quien la hizo, y quien la descarga se compromete a usarla solo para ese sorteo y a borrarla al terminar ([Términos §7](03-terminos-y-condiciones.md#7-si-formas-parte-del-equipo-de-un-evento)).
- **El equipo del evento**, según su rol. Por ejemplo, el registrador ve tu nombre, tu correo y tu celular parcialmente ocultos (`va•••@gmail.com`, `•••• 4567`); quien verifica carnets ve el tuyo completo solo en esa pantalla; el responsable de un reto ve las fotos de ese reto.
- **Sponsors y financiadores:** solo los totales del reporte y de los cuestionarios de sus retos, nunca tus datos personales ni lo que escribiste. **Pasitos no les da las listas para sorteos**, aunque el sorteo sea de su premio.
- **El público, si el organizador lo publica:** el reporte del evento (solo totales) y, si autorizaste su uso, tu foto en las redes del organizador o de Pasitos.
- **Proveedores que nos ayudan a operar.** Solo usan los datos para darnos su servicio. **Algunos están fuera de Bolivia:**
  - **Servidores:** Hetzner, en **Alemania**. Ahí se guardan la base de datos y las fotos.
  - **Red de distribución y protección del sitio:** Cloudflare. Todo el tráfico pasa por sus servidores, que ven tu dirección IP para entregar el contenido y frenar ataques.
  - **Copias de seguridad:** Google Drive. Las copias se cifran antes de subirse: Google no puede leer su contenido.
  - **Envío de correos:** Resend, cuando lo activemos para los correos de Pasitos.
  - **Monitoreo de errores:** Sentry, cuando se active. Recibe los errores técnicos de la app, sin tu nombre, tu correo, tu celular, tu carnet ni tu dirección IP.
  - **Mapas:** Google Maps. La app muestra una imagen del mapa que genera Pasitos, así que Google no recibe tus datos. Solo si tocas *Cómo llegar* se abre Google Maps, con sus propias condiciones.
- **Autoridades,** solo si una ley u orden judicial lo exige.

**No vendemos tus datos.**

## 7. Cuánto tiempo los guardamos

| Datos | Cuánto tiempo |
|---|---|
| **Datos técnicos del dispositivo** (sección 3) | Se borran **30 días después del cierre** del evento |
| **Número del carnet** | Se borra **30 días después del cierre**. Queda solo que fue verificado. Desde entonces, las listas para sorteos salen sin el número |
| **Listas para sorteos** | **Pasitos no guarda el archivo:** lo arma en el momento de la descarga. Queda solo el registro de quién la descargó y cuándo, sin tus datos. La copia descargada la cuida el organizador, que se compromete a borrarla al terminar el sorteo |
| **Fotos de los retos** | Inapropiadas: se borran **7 días** después del cierre. Las demás **se conservan**, para que las veas en *Mis fotos*, hasta que pidas borrarlas |
| **Respuestas de cuestionarios y encuestas**, y que pediste más tiempo | **Se conservan**, hasta que pidas borrarlas |
| Mensajes del formulario de contacto | **12 meses** |
| Nombre, correo, celular, código, grupo, asistencia y movimientos | **Se conservan** como tu historial de participación y para los reportes del evento |
| Bitácora del equipo | **Se conserva** |
| Reporte del evento (solo totales) | Mientras el organizador lo mantenga publicado |
| Huellas en Stellar | Para siempre. No contienen datos personales |
| Cuentas del equipo | Mientras estén activas. Si pides darla de baja, la cerramos; en la bitácora queda tu nombre junto a lo que hiciste |

**Tu historial y tu futura cuenta:** si diste tu correo, cuando Pasitos tenga cuentas personales podrás crear la tuya con ese correo, verificarlo y ver los eventos en los que participaste. Un historial solo se asocia a una cuenta **después de verificar que el correo es tuyo**.

## 8. Tus derechos

Puedes pedirnos:
- **Saber** qué datos tuyos tenemos.
- **Corregirlos** si están mal, por ejemplo tu nombre, tu correo, tu celular o tu carnet. El nombre, el correo, el celular y el carnet (si todavía no se verificó) los puedes corregir tú en *Perfil → Mis datos*. Si recibiste una invitación, tu correo es el de esa invitación: para cambiarlo, habla con el equipo del evento. El celular y el correo con el que te registraste también los puedes **borrar** ahí, salvo que el evento los pida como obligatorios y todavía no haya cerrado.
- **Borrar** tus fotos, una vez cerrado el evento, y tu carnet y los datos técnicos de tu dispositivo antes de los plazos.
- **Borrar lo que respondiste** en los cuestionarios y las encuestas de un evento. Borramos lo que escribiste y separamos de tu nombre lo que marcaste: los totales del evento no cambian, tus puntos tampoco, y no podrás responder otra vez.
- **Retirar la autorización** de uso de una foto, en *Perfil → Mis fotos*.
- **Oponerte** a que usemos tus datos para algo en particular.

Escríbenos a **{correoPrivacidad}**. Te responderemos en un plazo de **15 días hábiles**. Si la consulta es sobre un evento, podemos pedirle ayuda al organizador.

En la app, en *Perfil → Mi dispositivo*, ves qué celular tiene tu entrada, el historial de cambios y si alguien intentó usarla desde otro dispositivo.

## 9. Cómo cuidamos tus datos

- Conexiones cifradas (HTTPS); contraseñas del equipo y carnets guardados cifrados.
- Tu celular firma cada movimiento con una llave que no sale de tu navegador.
- Cada persona del equipo ve solo lo que su rol necesita, y sus acciones quedan registradas.
- Las descargas de listas de invitados y de fotos quedan registradas.

Ningún sistema es perfecto. Si ocurre un incidente que afecte tus datos, te avisaremos a ti, o al organizador, lo antes posible.

## 10. Cookies y almacenamiento del navegador

Pasitos guarda en tu navegador **solo lo necesario para funcionar**: la sesión, el identificador de dispositivo, la llave de seguridad, las fotos y las respuestas que todavía no se enviaron, y una copia de la información del evento para que la app cargue rápido. **No usamos cookies de publicidad ni de analítica de terceros.**

Si borras los datos del navegador, pierdes el acceso, pero no tus puntos: pide un acceso nuevo en la puerta.

## 11. Datos que no pedimos

Como asistente, solo te pedimos tu **nombre**. **El correo, el celular y el carnet, solo si el evento los pide**, y las fotos, solo en los retos que las piden. **No pedimos tu edad, tu dirección ni datos de pago.**

**Menores de edad:** Pasitos no pide la edad. Si un menor participa, lo hace con el permiso de sus padres o tutores, y las fotos donde aparezcan menores solo se mandan con ese permiso.

## 12. Cambios a esta política

Si cambiamos esta política, publicaremos la nueva versión con su fecha, y las anteriores siguen disponibles. Si el cambio es importante, te lo avisaremos en la app o por correo antes de que se aplique.

## 13. Contacto

**Equipo del proyecto Pasitos** · {correoPrivacidad} · Sitio: {sitio}.

---

## Anexo: notas para el equipo (no se publica)

- **Sin empresa constituida:** el responsable es el equipo del proyecto. En la práctica, si hubiera un reclamo, responden las personas del equipo. Por eso esta versión:
  - pide solo los datos necesarios y borra pronto los sensibles (carnet, datos técnicos y fotos inapropiadas). Las demás fotos se conservan desde el 02/12/2026, para la galería de *Mis fotos*;
  - no cobra nada a los asistentes, no recibe pagos en la plataforma y no promete lo que no se puede cumplir. Lo que se cobre a un organizador va en el acuerdo con él, fuera de la plataforma;
  - dice que la empresa, cuando exista, asume todo (Términos §13).
- **Antes de publicar:** crear los correos `hola@` y `privacidad@` del dominio. Con **Cloudflare Email Routing** (gratis, en la misma cuenta del dominio) se reenvían a un correo del equipo sin tener un servidor de correo.
- **Cambios en el código que pide esta versión** (fase 4):
  - **borrar el número del carnet** (`ci_cifrado`, `ci_ultimos` y `ci_hash_verificado`) 30 días después del cierre, conservando `ci_verificado_at` (HU-409, ajuste 11);
  - borrar las fotos, el carnet y los datos técnicos **a pedido**, antes de los plazos: una acción de soporte desde la consola, con bitácora.
- **Pendiente de revisión legal** 🔍:
  - el marco boliviano aplicable a datos personales en servicios digitales (Constitución, art. 21 y art. 130 —acción de protección de privacidad—; Ley 164 de Telecomunicaciones y TIC y su reglamento, D. S. 1793);
  - **si las respuestas de cuestionarios y encuestas (1.6, T-M404) se pueden conservar sin plazo**, con el borrado a pedido;
  - los datos que salen del país (servidores en Alemania, Cloudflare, Google Drive);
  - si conservar el nombre y el correo sin plazo, para el historial y los reportes, requiere ofrecer un derecho de borrado también para esos datos;
  - lo mismo para **las fotos de los retos**, que desde el 02/12/2026 se conservan sin plazo (salvo las inapropiadas). Las autorizadas para redes siguen siendo las únicas que el organizador descarga;
  - si el acuerdo con el organizador necesita una cláusula de encargo de tratamiento;
  - **los sorteos (1.4, HU-M210):** si un sorteo con premios en un evento es un *juego promocional* que necesita autorización de la Autoridad de Fiscalización del Juego (Ley 060 de Juegos de Lotería y de Azar). Por ahora los Términos §4 dejan los permisos a cargo del organizador; conviene decírselo también en el acuerdo con él;
  - si darle al organizador el **carnet completo** en las listas para sorteos necesita un consentimiento aparte, o alcanza con esta política. Lo que lo justifica: entregar el premio a la persona correcta y que el carnet ya se pedía para eso.

  Ver Legal y cumplimiento *(interno)*.
- **La sección 3 sale de** Acceso del asistente §6 *(interno)*. Si cambia lo que se registra, hay que actualizar esta política.
- **El borrado a los 30 días** tiene que ser un proceso automático, verificado en las pruebas (V21).
- **Aviso de la 1.3 (§12):** conservar las fotos más tiempo es un cambio importante. Hay que avisarlo a los asistentes de los eventos abiertos, en la app o por correo. Todavía no hay un aviso automático en la app.
- **Aviso de la 1.4 (§12):** decidido el 11/12 **no mandar aviso aparte**: se publica la versión nueva con su fecha y se acepta al vincular el celular o registrarse. El permiso de la Ley 060 para los sorteos se lo menciona el equipo a cada organizador en el acuerdo.
- **Aviso de la 1.6 (§12):** decidido el 27/12, sin aviso aparte: no hay eventos reales abiertos, y cada persona acepta la versión vigente al entrar a un evento.
- **Borrar las respuestas a pedido** (§8): `pnpm respuestas:borrar`, después de comprobar que quien lo pide es esa persona. Sin `--confirmar` solo muestra qué borraría. Queda en la bitácora, sin el contenido.
- **Las listas para sorteos** (HU-M210) salen de `GET retos/:id/personas/xlsx` y `GET premios/:id/personas/xlsx`, con el permiso `invitados.export` (D y C) y la acción de bitácora `sorteo.export`. Si cambia quién las descarga o qué columnas tienen, hay que actualizar §2, §4 y §6.
- **Asociar el historial a una cuenta futura** exige verificar el correo, porque el correo que se anota en la puerta no está verificado.
