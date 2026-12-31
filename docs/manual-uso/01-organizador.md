# Manual del organizador

> **Para quién:** la persona dueña del evento en Pasitos (el dueño de la organización).
> **Dónde trabajas:** el **panel del organizador** (`/admin`), desde una computadora.
> **Volver al índice:** [Manuales de uso](README.md)

## 1. Tu rol

Eres quien arma el evento y responde por él. Puedes hacer **todo** en tu evento, y hay cosas que **solo tú** puedes hacer:

- **Cerrar el evento.**
- **Compartir el reporte con un enlace público.**
- Nombrar o quitar **coorganizadores**.
- **Crear eventos**, **borrar un borrador** y ver **tu plan**.

Tu equipo te ayuda con el resto: coorganizadores, registradores en la puerta, operadores de mesa y operadores de stand.

## 2. Entrar al panel

1. Abre `/admin/entrar` y escribe tu **correo y contraseña**.
2. Si la plataforma te lo pide, configura el **segundo factor**: una passkey (huella o Face ID) o una app de códigos. Con eso, aunque alguien sepa tu contraseña, no puede entrar.
3. Llegas a **Mis eventos**.

**Tu cuenta** (`/admin/cuenta`): cambiar la contraseña, administrar el segundo factor y ver las sesiones abiertas para cerrarlas.

**Si olvidaste tu contraseña:** en la pantalla de entrada, usa la opción para recuperarla (`/admin/recuperar`). Te llega un enlace que vale 30 minutos y sirve una vez. Al cambiarla se cierran tus otras sesiones.

**Ten en cuenta:** el panel te pide volver a entrar después de 12 horas sin uso. Si fallas la contraseña muchas veces seguidas, la cuenta se bloquea 15 minutos.

## 3. El ciclo de vida del evento

```
Borrador ──Publicar──▶ Publicado ──llega la hora (o «Abrir ahora»)──▶ En curso ──Cerrar──▶ Cerrado
                                                                       │  ▲
                                                                  Pausar / Reanudar
```

| Estado | Qué ven los asistentes | Qué puedes cambiar |
|---|---|---|
| **Borrador** | Nada | Todo |
| **Publicado** | La información, la agenda y los retos, todavía sin puntos. La puerta ya puede hacer check-in | Todo, con las reglas de abajo |
| **En curso** | Todo. Se ganan y se canjean puntos | Todo, con las reglas de abajo |
| **Pausado** | *"Pausamos un momento. Tus puntos están seguros"*. No se ganan ni se canjean puntos | La configuración |
| **Cerrado** | Su saldo final, su historial y el resumen, en solo lectura durante 30 días | Nada. Solo consultar y compartir el reporte |

**El evento se abre solo** a la hora de inicio. Si quieres abrirlo antes, usa **Abrir ahora** en el *Resumen*: funciona **desde 2 horas antes** del inicio, y esas horas de preparación no cuentan como duración. Un evento de prueba se abre cuando quieras.

**Reglas una vez publicado:**
- Al publicar, el evento y sus retos se registran en Stellar.
- **El tope de un reto que ya activaste solo puede subir**, nunca bajar. Si te pasaste, desactiva el reto. Uno que nunca activaste se corrige entero y se puede borrar.
- **Un reto con participaciones no se borra: se desactiva.**
- Si cambias los puntos de un reto o el precio de un premio, el cambio vale **solo para lo que viene**.
- **No se puede cancelar ni devuelve el lugar de tu plan.** Si no lo vas a hacer, ciérralo.

### Tu plan

En **Mis eventos → Mi plan** ves qué incluye tu suscripción, cuánto usaste y hasta cuándo dura. Solo la ve el dueño.

- **Eventos:** cada uno se descuenta **al publicarlo**, del mes de tu suscripción en que **empieza**. El mes corre desde el día en que empezó tu plan, no desde el 1. Un borrador no gasta nada.
- **Tu suscripción tiene que cubrir la fecha de inicio.** Si termina antes, renuévala para publicarlo. Alcanza con que la renovación esté cargada.
- **Por evento:** cuánto dura como máximo y cuántos colaboradores, pantallas, mesas, retos e invitaciones por correo entran. En cada pantalla ves cuánto llevas, por ejemplo *"18 de 20 pantallas"*. Al llegar, el botón se deshabilita y dice qué hacer.
- **Reemplazar una tablet rota siempre se puede**, aunque estés en el límite.
- **Asistentes: nunca se frena a nadie en la puerta.** Te avisamos al 80 % y al llegar al 100 %. Si te pasas, la gente sigue entrando y Pasitos lo conversa contigo después.

**Hablar con Pasitos** envía un mensaje para renovar, ampliar un límite, pedir un evento extra u otra cosa. Te respondemos a tu correo. Se pueden enviar hasta 3 cada 24 horas.

- **Desbloqueos de cortesía:** cuántos incluye tu plan, si los trae. Se usan desde el reporte de un evento cerrado, que te dice cuántos te quedan ([§7](#el-reporte-simple-y-el-completo)).
- **Precio y pagos:** lo que acordaste con Pasitos, lo que pagaste y lo que falta. Los pagos los carga Pasitos; tardar en pagar no apaga nada solo. Tu equipo no ve esto.

**Antes de que venza tu suscripción** te avisamos por correo, normalmente 7, 3 y 1 día antes, y con una franja en el panel. Cuando esté renovada, te llega la confirmación.

**Si tu suscripción vence, se suspende o se cancela:**

| Tu evento está | Qué pasa |
|---|---|
| En **borrador** | Lo sigues editando. No puedes crear otro ni publicarlo |
| **Publicado**, sin empezar | **No puede iniciar**, ni a mano ni a su hora. Su página y las entradas siguen visibles. Al renovar se abre solo, si ya es la hora y todavía no terminó |
| **En curso** o **en pausa** | **Sigue normal**: la puerta, los puntos y los canjes no cambian, y lo puedes pausar y reanudar. Lo que no puedes es alargarlo |
| **Cerrado** | Sus reportes y enlaces siguen |

A tus asistentes no les decimos nada de tu suscripción.

## 4. Preparar el evento, paso a paso

Te recomendamos este orden. Cada paso tiene su pantalla en el menú lateral del evento, que está ordenado por momentos:

| Grupo del menú | Qué tiene |
|---|---|
| *(arriba, sin grupo)* | **Resumen** |
| **Preparar** | Configuración, Equipo, Invitados, QR de registro, Lugares, Mapa, Agenda, Personas, Organizaciones, Preguntas, Retos, Catálogo, Pantallas y Mesas |
| **En vivo** | Puerta, Alertas, Fotos por revisar, Dar un reto, Verificar carnet, Mis pantallas y Ajustes |
| **Cerrar** | Cerrar el evento, Reporte (con el evento cerrado), Fotos y Bitácora |

El menú abre solo el grupo que toca según el estado del evento.

### Paso 1 · Crear el evento

1. En **Mis eventos**, toca **Crear evento**.
2. Escribe el nombre y las fechas de inicio y fin (la duración máxima depende de tu plan, hasta 7 días). El formulario dice de qué mes de tu plan se va a descontar.
3. Se crea en **Borrador**. Nadie lo ve todavía y no gasta tu plan.

**Si el botón está deshabilitado**, el texto de al lado dice por qué: no tienes un plan activo o ya tienes todos los borradores que permite.

**El nombre del evento** tiene hasta 90 letras. En el cartel del QR de registro y en los PDF sale completo: si es largo, va en dos o tres líneas con letra más chica. Uno corto se lee mejor de lejos.

**Borrar un borrador:** en **Configuración → Datos**, abajo de todo. Pide escribir el nombre del evento y **no se puede recuperar**: se borran sus retos, pantallas, equipo, invitados e imágenes. Si ya enviaste invitaciones, te dice cuántas personas la recibieron, porque sus enlaces dejan de servir. Un evento publicado no se borra: se cierra.

> 💡 **Para ensayar**, pide a Pasitos un evento de **prueba**: funciona igual, pero no se mezcla con los reales.

### Paso 2 · Configuración

Menú **Preparar → Configuración**. Tiene varias pestañas:

| Pestaña | Qué cargas |
|---|---|
| **Datos** | Nombre, descripción, fechas, **nombre de los puntos** (por ejemplo *pasos* o *estrellas*), contacto de la organización y **wifi** (el wifi lo ven solo los asistentes, nunca es público) |
| **Imágenes** | Logo, portada y plano del lugar |
| **Ubicación** | Nombre del lugar y dirección, con el buscador de Google Maps |
| **Visibilidad** | Quién ve el evento: **Privado** (por defecto), **Solo con enlace** (quien tenga el enlace, sin aparecer en buscadores) o **Público** (en la sección *Eventos* del sitio). Y qué **secciones** se muestran al público |
| **Reglas y puerta** | Las reglas de puntos y de la puerta (ver abajo) |
| **Grupos** | Grupos como *VIP*, *Prensa* o *Ponentes*, con su color (ver el [paso 8](#paso-8--personas-invitados-qr-de-registro-y-grupos)) |

**Reglas y puerta** — lo más importante de configurar:

| Opción | Para qué | Recomendación |
|---|---|---|
| **Puntos de bienvenida** | Se suman cuando la persona pasa por la puerta (0 a 1000) | 0 si vas a usar QR de registro fijos (impresos) |
| **Tope de puntos por persona** | Lo máximo que puede ganar una persona. Vacío: sin tope | Opcional |
| **Tope por ajuste manual** | Lo máximo que se suma o resta en un ajuste | Algo como 100 |
| **Registro en la puerta** | Que los registradores puedan registrar a quien llega sin estar inscrito | Activado |
| **Tope de registros del evento** y **tope por registrador** | Cuántas personas se pueden registrar en la puerta, en total o por cada registrador. Vacío: sin límite | Úsalo si te preocupa que se creen invitados falsos |
| **Pedir el carnet al registrarse** | Se pide el carnet (opcional para la persona) en el autorregistro y en la puerta | Solo si vas a verificar carnets |
| **Puntos por verificar** | Lo que gana la persona cuando alguien del equipo verifica su carnet físico | Por ejemplo, 30 |
| **Pedir el correo al registrarse** | Obligatorio, opcional o no pedirlo, en el autorregistro y en la puerta. Quien está en tu lista de invitados usa el de su invitación | Opcional. Con correo, a quien registras en la puerta le llega un aviso con su código |
| **Pedir el celular al registrarse** | Para poder contactar a la persona por WhatsApp | Opcional |
| **Pedir el PIN para cambiar de reto en las pantallas** | Si está marcada, cambiar el reto que muestra una pantalla (o abrir otro reto en otra pestaña) pide el PIN de la pantalla. *Pausar* y *Generar otro* lo piden siempre. Al desmarcarla, el panel te advierte que cualquiera que toque la pantalla podrá cambiar el reto. Se puede cambiar con el evento en curso: las pantallas abiertas lo toman sin recargar | Marcada (es lo que viene). Desmárcala en ferias llenas, donde el operador del stand cambia de reto muchas veces y no tiene tiempo para el PIN |

### Paso 3 · Contenido para los asistentes

También en **Preparar**. Es lo que la gente ve en la app.

| Pantalla | Qué cargas |
|---|---|
| **Lugares** | Salas, stands, la mesa de canje, baños, salida. **Créalos primero**: los retos, las pantallas y el mapa se apoyan en ellos |
| **Mapa** | **Sube el plano** y marca en él dónde está cada lugar. Si dos stands están pegados, el mapa te avisa (*Muy cerca*) para que los marques con precisión |
| **Agenda** | Las actividades con hora, lugar, expositor y organización |
| **Personas** | Speakers, mentores y jurado, con su foto, sus papeles y sus actividades. Está explicado [abajo](#personas-invitadas) |
| **Organizaciones** | Los sponsors, aliados y quienes apoyan el evento: logo, descripción, enlace y qué son. Está explicado [abajo](#organizaciones) |
| **Preguntas** | Las preguntas frecuentes |

#### Organizaciones

En **Preparar → Organizaciones** cargas a los sponsors y a todos los que acompañan el evento.

- **Qué es para el evento:** Sponsor, Financiador, Coorganizador, Aliado, Apoyo, Comunidad, Medio o Proveedor. En la app y en la página pública salen agrupados por ese nombre (*Sponsors*, *Aliados*, *Con el apoyo de*…). Si todos son sponsors, se ve solo *Sponsors*, como siempre.
- **Etiqueta** (opcional): el detalle, por ejemplo *"Sponsor Oro"*. Quien presta el espacio va como *Apoyo* con la etiqueta *"Sede del evento"*.
- **Las flechas** ordenan dentro de cada grupo.
- **No da acceso al panel.** *Financiador* y *Coorganizador* aquí son solo un título. Para que una persona entre al panel, invítala desde *Equipo*.
- **Todas pueden tener** retos, premios, stand y su propio reporte.

#### Personas invitadas

En **Preparar → Personas** cargas una sola vez a cada speaker, mentor o jurado. **No les da acceso al panel**: es información del evento.

- **Papeles:** la misma persona puede tener varios (speaker, mentoría y jurado). En la app sale en cada grupo. *Cómo se muestra* precisa el papel, por ejemplo *"Jurado de innovación"*.
- **En la agenda:** marca sus actividades. Su nombre reemplaza al *Expositor* y lleva a su ficha. Si no cargas personas, la agenda se ve como siempre.
- **Permiso:** antes de guardar confirmas que está de acuerdo en aparecer. Queda quién lo confirmó y cuándo. Si cambias la foto, se confirma otra vez.
- **Página pública:** la sección *Personas* viene **apagada**. Se prende en *Configuración*, con las demás secciones públicas.

**Su entrada.** Para que use la app y puedan escanearla, en su menú ⋯ toca **Vincular o crear su entrada**. Puedes buscarla en la lista de invitados o crearla ahí. **Crearla no envía nada:** la invitación se envía desde *Invitados*. También puedes tocar **Ver su QR de acceso** y que lo escanee con la cámara de su celular. Verlo queda en la bitácora. Si la sacas del evento, el panel avisa *"Su entrada ya no sirve"*.

### Paso 4 · Retos

Menú **Preparar → Retos → Nuevo reto**. Un reto es lo que la gente hace para ganar puntos.

**Tipos de reto:**

| Tipo | Cómo se completa | Ejemplo |
|---|---|---|
| **Con QR** | La persona escanea el QR que muestra la pantalla del lugar del reto | Asistir a una charla, visitar un stand |
| **Con foto** | La persona saca o sube una foto; alguien del equipo la revisa y la aprueba | *"Una foto tuya con la mascota del stand"* |
| **Otorgado** | El equipo lo da por cumplido a mano | *"Entregó su proyecto"*, ganador de una trivia |
| **Cuestionario** | La persona escribe una palabra clave, contesta preguntas o responde una encuesta en la app | *"¿Cuál fue la palabra de la charla?"*, una trivia, *"¿Qué te pareció el evento?"* |
| **Conexión** | Dos personas se conectan: una escanea el QR que la otra muestra en la app, y esta acepta | *"Conoce a 5 personas"*, *"Estudiantes con empresas"* |
| **Persona** | La persona encuentra a un mentor o a una speaker y escanea la entrada que abre en su app | *"Conoce a la speaker Ana"*, *"Habla con 3 mentores"* |
| **Ruta** | Se cumple sola cuando la persona completa otros retos | *"Visita los 6 stands y gana 100 puntos extra"* |

**Todo reto nuevo se crea inactivo.** Los asistentes no lo ven, y puedes corregirlo todo, también el tope con el evento ya publicado. Cuando esté listo, toca **Activar ahora** en el aviso que sale al guardarlo, o **Activar** en su menú ⋯. Si quieres que se vea apenas lo guardes, marca **Activo** antes de guardar. El *Resumen* te avisa si quedan retos inactivos; no frena la publicación.

**Datos de cada reto:**

| Campo | Qué es |
|---|---|
| **Nombre** | Cómo sale en la app y en el reporte. **Escríbelo bien**: queda sellado así. No hace falta poner la organización en el nombre |
| **Puntos** | Lo que gana la persona |
| **Tope de participaciones** | Cuántas personas, como máximo, lo pueden completar. Pon un número realista: después de publicar, solo puede subir |
| **Veces por persona** | Normalmente 1 |
| **Disponible desde / Hasta** | Su horario. Sin horario: todo el evento |
| **Lugar** | Para los retos con QR: las pantallas de ese lugar muestran su QR |
| **Organización** | De quién es. Así sale en la app y en el reporte |
| **Solo para el grupo** | Solo lo ven y lo completan las personas de ese grupo |
| **Enlace y texto del botón** | Por ejemplo, el Instagram del sponsor para un reto *"Síguenos en redes"* |

**Modo del QR** (retos con QR):

| Modo | Cómo funciona | Para qué |
|---|---|---|
| **Por tiempo** (recomendado) | El QR cambia cada 15, 30 o 60 segundos. Mucha gente puede escanear el mismo mientras está vigente. Una foto del QR deja de servir enseguida | Charlas, todo un público |
| **De un solo uso** | Gana el primero que lo escanea; la pantalla muestra uno nuevo al instante | Un stand con fila, una demo uno a uno |
| **Bajo demanda** | La pantalla no muestra ningún QR hasta que el operador toca **Mostrar QR**. Vale para una persona y dura 60 segundos | Quien ganó una trivia en voz alta o terminó un taller |
| **Para los primeros en llegar** | El QR cambia como el *por tiempo* y deja de valer cuando entran los primeros de la tanda (de 1 a 1000) | *"Los primeros 10 de cada taller"* |

**Para los primeros en llegar:** una **tanda** nueva empieza cuando el operador toca **Generar otro** o reanuda la pantalla. No es lo mismo que el tope: el tope es el total del reto en todo el evento. Si el reto se usa una sola vez, alcanza con el tope. Si el lugar tiene varias pantallas, **cada una lleva su propia cuenta**: con 2 pantallas entran hasta el doble.

**Código para escribir** (en *Avanzado*, solo en el modo *por tiempo*): **Mostrar un código para escribir** agrega debajo del QR un código de 6 letras y números que cambia junto con él, para quien no puede usar la cámara. Viene apagado: un código se comparte por mensaje más fácil que una foto. Úsalo solo si hace falta.

> **Un reto nuevo con el evento ya publicado** tarda un momento en quedar registrado en Stellar. Mientras tanto no da puntos: la pantalla y la app dicen *"Este reto se está preparando"*, y el QR aparece solo cuando termina.

**Retos con foto**, además:
- **Qué foto pedir:** la instrucción que ve la persona.
- **Desde dónde:** *Cámara o galería* (por defecto) o *Solo la cámara*.
- **Quiénes revisan:** las personas del equipo que aprueban esas fotos. Tú y los coorganizadores siempre pueden.
- **Intentos:** cuántas veces puede reenviarla si se la rechazan (3 por defecto).
- **Autorización de uso:** *Opcional* (la persona elige si se puede usar en redes, y participa igual) o *Requerida* (solo participa quien autoriza). Úsala requerida solo en retos pensados para difusión.

#### Cuestionarios y encuestas

Elige **qué responde la persona**:

| Qué | Cómo da puntos | Para qué |
|---|---|---|
| **Palabra clave** | Al acertar la palabra | Que presten atención hasta el final de una charla |
| **Preguntas con respuesta correcta** | Al acertar el mínimo que pongas | Una trivia, o ver si se entendió |
| **Encuesta** | Al enviarla: no hay correctas | Saber qué piensa la gente |

**Primero se guarda el reto y después se escribe el contenido**, en *⋯ → Palabra clave* o *⋯ → Preguntas*. Sin contenido no se puede activar.

- **Palabra clave:** hasta 3 formas de escribirla (por ejemplo *"Colibrí"* y *"picaflor"*). No importan las mayúsculas, las tildes ni los signos. Solo tú y los coorganizadores la ven.
- **Preguntas:** hasta 20, con hasta 8 opciones cada una. Si pones *Preguntas por intento*, a cada persona le tocan algunas al azar.
- **Tiempo límite:** corre desde que la persona toca *Empezar*. Quien lo necesite toca **Necesito más tiempo** antes de empezar y tiene el doble. Tú ves cuántas personas lo pidieron, no quiénes.
- **Pausar el evento** anula lo que se estaba respondiendo, sin gastar el intento.

**¿Cómo sé que la persona estuvo ahí?** Una palabra clave se manda por WhatsApp en un segundo. En *Dónde se responde* puedes marcar:

| Opción | Qué hace | Ejemplo |
|---|---|---|
| **Pedir que escaneen el QR del lugar** | Antes de responder hay que escanear el QR de la pantalla. Ese QR no da puntos: abre el reto | Solo responde quien está en el salón |
| **Tiempo para responder después de escanear** | De 1 a 60 minutos (te proponemos 10), o sin límite. Sin límite, se puede escanear en el salón y responder desde casa | 10 minutos para una trivia de 5 preguntas |
| **La abre el operador** (solo palabra clave) | La palabra se puede escribir recién cuando el operador toca **Abrir**, por 5 minutos. Con el QR marcado, el QR también aparece recién ahí | El operador la abre cuando el orador la dice |

**Encuesta anónima.** Nadie del equipo ve quién respondió qué, tampoco tú. Mientras está abierta solo ves **cuántas respuestas van**. Los resultados aparecen al tocar **Cerrar encuesta y ver resultados**, al terminar su horario o al cerrar el evento.
- **Cerrarla es definitivo:** no se vuelve a abrir, ni cambiando el horario. Desactivar el reto no la cierra.
- Con menos de 5 respuestas, el panel no muestra a quién se le dieron los puntos.
- La app no pide nombres, pero alguien puede escribir el suyo en una respuesta de texto.

**Si una encuesta llega a su tope,** se puede seguir respondiendo sin sumar puntos; la app lo avisa antes. Si después subes el tope, los puntos se entregan solos, **por orden de respuesta**. La palabra clave y las preguntas sí se cierran al llegar al tope.

**Resultados** (*Retos → ⋯ → Resultados*): cuántas personas acertaron, la pregunta más fallada, el promedio y las barras de cada pregunta. **Sacar las apuradas** quita de los números a quien respondió muy rápido o siempre lo mismo; sus puntos no cambian. **Descargar Excel** trae cada respuesta y queda en la bitácora.

> Dar por cumplido un cuestionario a mano da los puntos, pero no cuenta como respuesta.

#### Conexiones entre asistentes

En la app aparece **Conectar** mientras haya un reto de conexión activo. Una persona muestra **Mi QR**, la otra lo escanea y la primera toca **Aceptar**. Las dos ven el nombre de pila y la inicial de la otra, nada más.

| Campo | Qué es |
|---|---|
| **Cuándo se ganan los puntos** | *Por cada conexión* (las dos ganan cada vez, hasta su meta) o *Al llegar a la meta* (una sola vez) |
| **Meta por persona** | Cuántas conexiones. Hasta 10 si se gana por cada una; hasta 50 si se gana al llegar |
| **Con quién vale** | Cualquier persona, entre dos grupos (por ejemplo *Estudiantes* y *Empresas*) o alguien que no sea de su grupo |

- **El tope cuenta entregas de puntos:** por cada conexión, una conexión usa **dos**, una por persona. El formulario te dice para cuántas alcanza.
- La solicitud vence a los 2 minutos. Con la misma persona se conecta una sola vez por reto.
- Quien ya llegó a su meta puede seguir aceptando, sin ganar más, para ayudar a otra persona.
- Con conexiones hechas ya no se cambia cómo se ganan los puntos.
- **Resultados** (*Retos → ⋯ → Conexiones*): cuántas hubo, cuántas personas participaron y cuántas llegaron a la meta. **Son solo totales:** quién se conectó con quién lo ven solo tú y los coorganizadores, y solo al revisar una alerta A17.
- **Anular el reto de una persona anula la conexión entera:** la otra también pierde esos puntos. El panel te avisa antes. Si *sacas* a alguien del evento, la otra persona conserva los suyos.

#### Retos con una persona invitada

La persona invitada abre **Perfil → Mi entrada** en su app y el asistente la escanea con **Escanear**, dentro de Pasitos. No hace falta crear un lugar ni una pantalla.

1. Carga a la persona en **Personas** y vincula su entrada.
2. En su menú ⋯ toca **Crear un reto con esta persona**, o elige el tipo **Persona** en un reto nuevo. Quien no tiene entrada sale apagado: *"Falta vincular su entrada"*.
3. Elige de 1 a 20 personas y **cuántas dan puntos**, hasta 10. Con 5 mentores y *3*, se ganan los puntos por cada uno de los tres primeros.

- **Cada persona cuenta una vez** por asistente.
- **No valen** una captura (el QR cambia cada 30 segundos), la tarjeta impresa ni la entrada propia.
- Si la persona está en varios retos, la app pregunta para cuál es.
- **Si no puede mostrar su entrada** (sin batería o sin internet), usa un reto **Otorgado**.
- En *Personas* ves cuántas la escanearon, sin nombres.
- Al desvincular su entrada o borrar su ficha, el panel te avisa en qué retos está. No se puede borrar si el reto quedaría sin las personas que pide.

#### Rutas

Una ruta da puntos extra a quien completa varios retos. Nadie escanea nada para ella: los puntos llegan solos, unos segundos después del último reto. Elige una regla:

| Regla | Cuándo se cumple | Ejemplo |
|---|---|---|
| **Estos retos** | Con los retos que eliges, de 2 a 30. Todos, o los que indiques en *Alcanza con completar* (ahí puedes marcar algunos como ★ obligatorios) | *"Visita 4 de los 6 stands; el de Marca Uno es obligatorio"* |
| **Todos los retos** | Con todos los de la organización, los lugares o los tipos que elijas. Los que agregues después entran solos | *"Todos los retos de Marca Uno"* |
| **Cualquier reto** | Con la cantidad que indiques, sin importar cuáles | *"5 retos cualesquiera"* |

- La frase del formulario es la misma que verá la gente. Debajo salen los avisos: por ejemplo, si un reto ya entregó todos sus cupos. **Una ruta que nadie puede completar no se guarda.**
- Con *Todos los retos*, carga los demás retos **antes** de activarla: quien la complete con los que hay hoy, la conserva.
- Al **activar** la ruta se activan también sus retos inactivos; te decimos cuáles.
- Un reto que está en una ruta no se borra: primero quítalo de la ruta.
- Si cambias la ruta con el evento en marcha, quien ya la ganó la conserva, y quien ahora la cumple la recibe.

**En orden** (solo con *Estos retos* y todos): hay que hacerlos como están en la lista. Si alguien se adelanta, la app le pregunta si prefiere **los puntos de ese reto y perder la ruta**, o **seguir la ruta**. Tiene 2 minutos para decidir y, mientras tanto, no gasta nada. El orden no se cambia cuando ya hay gente que empezó.

**Búsqueda del tesoro, con retos ocultos.** A una ruta le agregas retos de dos formas:

1. **Agregar un reto que ya existe:** sigue a la vista de todos, como hasta ahora.
2. **Crear un reto para esta ruta:** cargas uno nuevo sin perder lo que llevas de la ruta, y ahí puedes marcar **Ocultar hasta que lo descubran**.

Un reto oculto sale en la ruta como *Reto oculto*. Si la ruta es **en orden**, cada persona lo ve cuando le toca: usa la descripción de un reto como pista del siguiente. Si no es en orden, aparece cuando lo encuentra. Mientras tanto no sale en la app ni en la página pública. Un reto **con foto** solo se puede ocultar en una ruta en orden, porque la foto se manda desde el reto.

> El QR de un reto oculto se ve en su pantalla como cualquier otro: ponla donde quieras que lo busquen.

> ⚠️ **Antes de publicar**, revisa los nombres y los topes. Lo que se publica queda registrado en Stellar.

### Paso 5 · Catálogo de premios

Menú **Preparar → Catálogo → Nuevo premio**.

| Campo | Qué es |
|---|---|
| **Nombre, descripción, imagen** | Lo que ve la gente en la app y la mesa |
| **Puntos** | El precio. **Puede ser 0** (*Gratis*): por ejemplo, un souvenir VIP que solo se retira |
| **Stock total** | Cuántos hay. La app avisa *"Quedan pocos"* y la mesa, *Pocos* o *Agotado* |
| **Máximo por persona** | Vacío: sin máximo |
| **Cuándo se puede canjear** | Desde / hasta. Sin horario: todo el evento |
| **Organización** | De quién es. Así sale en la app, en la mesa y en su reporte |
| **Qué pide para canjearlo** | *No pide nada*, *Haber cumplido un reto de su organización* o *Haber cumplido estos retos* (hay que cumplirlos todos) |
| **Pide el carnet al entregar** | La mesa ve un aviso para pedir el carnet antes de entregar |
| **Solo para el grupo** | Solo lo ven y lo canjean las personas de ese grupo |

### Paso 6 · Pantallas y mesas

Menú **Preparar → Pantallas** y **Preparar → Mesas**. Las tablets no usan la cuenta de nadie: se conectan una vez.

**Conectar una pantalla** (la que muestra el QR de los retos):
1. **Pantallas** → nueva pantalla. Ponle un **nombre** (*Tablet Sala A*), elige su **lugar** y define un **PIN de 4 números**. El PIN abre los controles en la propia tablet: anótalo y dáselo al operador de stand, porque **no se vuelve a mostrar**.
2. Toca **Generar la conexión**. Aparece:
   - un **QR** para escanear con la cámara de la tablet (vence en 2 minutos), o
   - **un enlace** que vale 24 horas y sirve una vez, para abrirlo en la tablet.
3. La tablet queda conectada y muestra sola el reto que toca en su lugar según la agenda.

**Varias pantallas en un mismo lugar.** Si un stand tiene varias pantallas y varios retos a la vez, **se reparten los retos solas**: la pantalla de número más bajo muestra el primero de la agenda, la siguiente el segundo, y así. Si hay más pantallas que retos, se vuelve a empezar. Si el operador fija un reto en una pantalla, las demás del lugar no lo muestran. Un reto agotado **no se mueve** de su pantalla: el operador decide si la cambia.

**Pestañas.** El operador de stand puede abrir, desde la pantalla, **otro reto en otra pestaña** del mismo navegador (*Cambiar reto → Otra pestaña*). Cada pestaña es una pantalla más del lugar, con su número y su llave, y se registra en Stellar como cualquier otra. En *Pantallas* aparece como *pestaña de «…»*. Hay un máximo de **5 pestañas abiertas por pantalla**. Se cierran en *Mis pantallas* con **Cerrar** y se desconectan solas al cerrar el evento. Las cerradas no se borran (tienen QR y escaneos): se ocultan; **Ver cerradas** las muestra.

**Conectar una mesa de canje:** igual, desde **Mesas**. Si no tienes ninguna, en el *Catálogo* aparece **Crear una mesa**.

**Desconectar:** si se pierde o se rompe una tablet, desconéctala con un motivo. Deja de funcionar al instante.

**Consejos para las tablets:**
- Usa **Chrome o Safari**, nunca el navegador interno de otra app.
- Toca la pantalla una vez al conectar para que quede en pantalla completa; la pantalla no se apaga sola.
- Necesitan internet. La pantalla de sala sigue mostrando el QR si se corta un rato; **la mesa no cobra sin conexión**.

### Paso 7 · Equipo

Menú **Preparar → Equipo → Invitar**.

1. Escribe el **nombre**, el **correo** y elige el **rol**.
2. Según el rol:
   - **Operador de stand:** elige **sus pantallas**.
   - **Operador de mesa:** elige **sus mesas**.
   - **Registrador:** puedes darle su propio **tope de registros en la puerta**.
3. La persona recibe un correo con un enlace que **vence en 7 días**. Al abrirlo define su contraseña (o entra con la suya, si ya tenía cuenta) y queda **Activa**.

| Rol | Para quién | Su guía |
|---|---|---|
| **Coorganizador** | Tu mano derecha: casi todos tus permisos | [02](02-coorganizador.md) |
| **Registrador** | Quien atiende la puerta, desde su celular | [03](03-registrador.md) |
| **Operador de mesa** | Quien entrega los premios | [04](04-operador-de-mesa.md) |
| **Operador de stand** | Quien maneja las pantallas de un stand, por ejemplo alguien de un sponsor | [05](05-operador-de-stand.md) |
| **Financiador** | Quien solo mira el reporte | — |

También puedes marcar a alguien con **Verifica carnets** para que verifique carnets en el stand.

**Casos:**
- **La invitación es para ese correo exacto.** Si la persona entra con otro correo, no la ve: invítala al correcto.
- **Al quitar a alguien**, sus sesiones se cierran al instante.
- Puedes reenviar la invitación o cambiar el rol cuando quieras.

### Paso 8 · Personas: invitados, QR de registro y grupos

Hay tres formas de que la gente entre al evento. Puedes combinarlas.

#### A. Lista de invitados (si tienes inscripción previa)

Menú **Preparar → Invitados**.
- **Agregar invitado:** nombre, y opcionalmente correo, celular y código externo (el de tu sistema de entradas).
- **Importar CSV:** el sistema te muestra una vista previa con los válidos, los inválidos y los duplicados antes de guardar.
- **Enviar invitaciones:** cada persona recibe su **enlace personal** por correo. Al abrirlo en el celular, el celular queda vinculado y llega a la puerta solo a mostrar su entrada.
  - Eliges a quiénes: márcalos uno por uno, búscalos, o usa **Seleccionar todos**, **Seleccionar los primeros…** (los que todavía entran en tu plan) y **Deseleccionar todos**. Arriba de la lista ves cuántos llevas, por ejemplo *"150 de 200 seleccionados"*.
  - ⚠️ Hay un tope de **80 correos por día**. El panel te dice cuántos días tardará el envío: **envíalas con anticipación**.
  - Tu plan dice cuántos correos entran por evento, y **los reenvíos también cuentan**. Si eliges más de los que quedan, el botón de enviar se deshabilita y te dice cuántos quitar. Si tu plan no incluye correos, los botones de enviar no aparecen: usa los enlaces o las tarjetas, que no tienen límite.
- **Descargar enlaces** o **Imprimir tarjetas**, para repartirlos por WhatsApp o en papel.
- **Ver enlace** de una persona: queda en la bitácora, porque el enlace es personal.
- Filtros por estado, grupo y **origen** (lista, importados, puerta, autorregistro).

#### B. QR de registro (si no hay lista)

Menú **Preparar → QR de registro → Nuevo QR**. Con estos QR la gente crea su cuenta del evento en segundos: escanea, escribe su nombre (y, si lo pides, su correo y su carnet) y entra.

| | **Rotativo** (recomendado) | **Fijo** |
|---|---|---|
| Qué es | Cambia cada 30 segundos | Siempre el mismo. Se **descarga en PNG** para imprimir |
| Quién lo muestra | Una persona del equipo, desde su celular (*Puerta → Activar cuentas*), o una tablet | Un afiche, una mesa, el roll-up del stand |
| Una foto del QR | Vence en 30 segundos | Sirve hasta que lo invalides |

Opciones de cada QR:
- **Nombre** (obligatorio): *Entrada principal*, *Stand Pasitos*, *Luis*. Cada cuenta guarda de qué QR salió.
- **Grupo:** quien entra por ese QR queda en el grupo. Es la forma de armar el grupo VIP sin lista: un QR *VIP* que muestra solo alguien del equipo.
- **Quedan presentes:** si se marcan presentes al instante o tienen que pasar por la puerta.
- **Tope de cuentas** y **vigencia** (desde / hasta).

Acciones: **Ver cuentas**, **Invalidar** (con motivo, **no se puede deshacer**), **Crear otro igual** y **Descargar en PNG**.

> ⚠️ **Un QR fijo se puede fotografiar y compartir.** Cualquiera que reciba la foto puede crear una cuenta sin estar en el evento, y una persona puede crear varias. Si usas QR fijos: bienvenida en 0, un tope, y si ves registros raros, invalídalo.

#### C. Registro en la puerta

Si lo activaste en *Reglas y puerta*, los registradores registran a quien llega sin estar inscrito. Ver la [guía del registrador](03-registrador.md).

#### Grupos

En **Configuración → Grupos**: crea el grupo con nombre y color, y agrega personas pegando sus códigos de asistente (`A-0231, A-0232`), o deja que entren por un QR de registro del grupo. Los grupos sirven para **retos y premios exclusivos**; la persona ve su etiqueta (por ejemplo *VIP*) en *Mi entrada*.

### Paso 9 · Publicar

En el **Resumen** aparece la lista **Para publicar**. Cada punto pendiente lleva a la pantalla que lo resuelve:

- Revisa las fechas del evento.
- Crea al menos un reto.
- Cada reto con QR tiene una pantalla en su lugar.
- Si hay premios, hay al menos una mesa de canje.
- El horario de cada reto queda dentro del evento.
- El evento entra en tu plan: la fecha, la duración y lo que cargaste.

Cuando dice **Listo para publicar**, toca **Publicar**. La confirmación te dice cuántos eventos te quedan: **una vez publicado no se puede cancelar ni recuperar el lugar**. El evento y sus retos se registran en Stellar (*Registrando el evento en Stellar…* → *Registrado en Stellar ✓*).

**Cambiar las fechas después de publicar:** dentro del mismo mes de tu plan, no gasta nada. Si el inicio pasa a otro mes, libera el lugar del anterior y usa el del nuevo; si ese mes está lleno, no se puede. Terminar antes siempre se puede. Con el evento ya abierto, el inicio no se mueve más de 2 horas después de cuando lo abriste.

## 5. El día del evento

### Antes de abrir (30–60 minutos)

- [ ] Todas las tablets encendidas, conectadas y con carga (o enchufadas).
- [ ] Las pantallas muestran *En espera* o el QR del reto que toca.
- [ ] La mesa muestra el catálogo.
- [ ] Los registradores entraron al panel en su celular y abrieron **Puerta**.
- [ ] Haz una prueba: escanea un QR con un celular de prueba y canjea algo de 0 puntos.

### Durante el evento

**Resumen:** los contadores en vivo (invitados y presentes, retos activos, pantallas conectadas, mesas de canje).

**Mis pantallas:** las pantallas **agrupadas por lugar** (en el orden del mapa; al final, *Sin lugar*), cada una con el reto que muestra y sus pestañas debajo. Cada lugar avisa, sin bloquear nada:
- *«Seguir redes sociales» no está en ninguna pantalla*: un reto en horario que nadie muestra.
- *2 pantallas muestran «Selfie en el stand»*: puede ser a propósito; solo informa.

Desde ahí cambias el reto de cada pantalla (los agotados no se pueden elegir), la pausas, generas otro QR o **cierras** una pestaña.

**Abrir, pausar y reanudar:** desde el *Resumen*. **Pausar** detiene todo: nadie gana ni canjea hasta que reanudes. Úsalo si algo sale mal.

**Alertas** (menú *En vivo → Alertas*): señales de posible trampa. **Solo avisan, nadie queda bloqueado.** Revísalas, anota qué revisaste y ciérralas. Cada alerta muestra un código (`A5`) y una frase con lo que pasó.

**Los botones de cada alerta**

| Botón | Qué hace |
|---|---|
| **Ver persona** | Abre la persona en *Puerta*. No cambia la alerta |
| **Era trampa** | Cierra la alerta como trampa confirmada. Si la alerta es sobre una persona, abre sus retos para anular los que correspondan y, si hace falta, sacarla del evento |
| **Falsa alarma** | Cierra la alerta sin hacer nada más. Pide una nota |
| **Descartar todas** | Cierra como falsa alarma todas las que ves en la lista (con el filtro de tipo que elegiste), salvo los avisos *No fui yo*, que se atienden de a uno. Las que lleguen después siguen apareciendo |

Ninguna alerta bloquea a nadie por sí sola: solo **Era trampa** lleva a corregir algo, y siempre lo decide una persona del equipo. El filtro de estado separa las alertas *Por revisar*, las cerradas como *Era trampa / atendidas* y las *Falsas alarmas*.

**Cuando era trampa.** En una alerta sobre una persona, **Era trampa** abre un panel con su saldo, los **retos que cumplió** (los de la alerta llevan el chip *En la alerta*) y sus **canjes**:

1. Toca **Anular** en cada reto que no ganó. El motivo viene escrito (*"Alerta A5 del 10/12 15:32"*); puedes cambiarlo. La persona pierde esos puntos, **no puede volver a hacer el reto** y el cupo del reto queda libre para otra persona (el tope sube en 1; en el reporte de operación lo ves como *Anulados*).
   Si con ese reto ganó una ruta que sin él no cumpliría, el diálogo lo dice y ofrece **Anular también la ruta**. Viene sin marcar: si no la marcas, conserva la ruta y sus puntos.
2. Si ya gastó los puntos, el aviso te lo dice antes de confirmar: se descuenta **hasta dejar su saldo en 0** y ves sus canjes. Si corresponde, toca el comprobante para anular ese canje en **Ajustes** (el premio vuelve al stock y los puntos al saldo). Lo que faltó descontar no se cobra solo después: si amerita, haz un ajuste.
3. Si hizo trampa a propósito, toca **Sacar del evento** (ver abajo).
4. Toca **Cerrar la alerta como «Era trampa»**. La nota viene con el resumen (*"Se anularon 2 retos (50 pts)."*). Puedes cerrarla sin anular nada.

En la app, la persona ve ese reto como *Anulado*. El motivo con la alerta solo se ve en el panel.

**Sacar a una persona del evento.** Desde *Era trampa* o desde su ficha en **Puerta** (solo tú y los coorganizadores), toca **Sacar del evento** y escribe el motivo (desde una alerta viene escrito):

- **No podrá ganar puntos, enviar fotos ni canjear, ni entrar por la puerta.** Su app sigue abierta: ve su historial y su saldo, con la franja *"Ya no participas en este evento."* Si intenta escanear, la app se lo dice.
- La casilla **Anular también sus retos** viene **sin marcar**. Si la marcas, se anulan todos sus retos como en el paso 1: los cupos quedan libres y, si ya gastó los puntos, su saldo queda en 0 (el diálogo te muestra sus canjes).
- Si tenía un cobro pendiente en una mesa, se cancela y el premio vuelve al stock. Los canjes ya entregados no se tocan: si corresponde, anúlalos en **Ajustes**.
- En la puerta, si alguien la busca, ve el chip **Sacada del evento** y el motivo. No se le puede generar un acceso nuevo.
- **Si vuelve a registrarse** (en la puerta o con un QR de registro) con el mismo correo, teléfono o carnet, el registro pasa, pero te llega una alerta **A12** de prioridad alta. Desde esa alerta, **Era trampa** abre la cuenta nueva, donde también puedes sacarla.
- **Volver a admitir:** en su ficha de *Puerta*, con motivo. Vuelve al estado que tenía y puede participar otra vez, pero **los retos anulados no se devuelven** (si corresponde, haz un ajuste). Si ya se registró de nuevo con su correo, primero saca o corrige la cuenta nueva.
- En la lista de invitados, el filtro **Sacadas** las muestra. En el reporte siguen contando como presentes; sus retos anulados ya no suman. El reporte de operación dice cuántas personas se sacaron.

La ficha de *Puerta* tiene la sección **Lo que se hizo**: los retos anulados, cuándo la sacaron o la volvieron a admitir (quién y por qué) y las alertas sobre ella y cómo se cerraron, también las A12 de cuentas nuevas que coinciden con ella.

*Quitar de la lista* (en *Invitados*) es otra cosa: es para la lista de invitados, no pide motivo y no genera A12.

En una alerta sin persona (A3, A6), **Era trampa** solo pide la nota.

**Qué significa cada código**

| Código | Qué detecta | Cuándo suele ser falsa alarma | Qué hacer |
|---|---|---|---|
| A1 | Dos personas usan el mismo celular | Familias o parejas que comparten celular | Pregunta en la puerta; si es una persona con dos cuentas, *Era trampa* |
| A2 | Un celular intentó abrir otra inscripción | Alguien que ayudó a otra persona a entrar | Revisa si esa persona sumó puntos de las dos cuentas |
| A3 | Un registrador registró o vinculó más de 15 personas en 10 minutos | Una fila grande en la puerta | Revisa si las personas existen (están presentes, tienen nombres reales) |
| A4 | Muchas revinculaciones del mismo registrador o de la misma persona | Celulares sin batería, gente que borra el navegador | Pregunta al registrador los motivos |
| A5 | Una persona escaneó 3 veces en 10 segundos en al menos 2 lugares distintos | Casi nunca: entre stands pegados se tarda más | Mira los lugares y los segundos en la frase; puede circular una foto del QR o alguien escanea por otros |
| A6 | Muchos QR vencidos en una pantalla después de cada cambio | Mala señal en ese lugar | Puede circular una foto del QR: acércate a la pantalla |
| A7 | Un celular anulado sigue intentando entrar | La persona no sabe que le dieron un acceso nuevo | Si insiste, revisa quién tiene ese celular |
| A8 | El celular parece automatizado (un robot) | Navegadores raros o con extensiones | Revisa sus puntos y escaneos |
| A9 | Varias cuentas con el mismo celular desde el mismo QR de registro | Alguien que registró a su familia | Revisa si esas cuentas suman puntos |
| A10 | Intentaron verificar un carnet que ya está verificado en otra cuenta | Un error al escribir el carnet | Compara las dos cuentas en *Puerta* |
| A11 | Dos personas mandaron la misma foto (o casi) en un reto | Fotos grupales en el mismo stand | Mira las dos fotos |
| A12 | Alguien se registró de nuevo con el correo, el teléfono o el carnet de una persona que sacaste del evento (prioridad alta). La frase dice qué coincide, nunca el dato | Dos personas de la misma familia con el mismo teléfono | Compara las dos cuentas en *Puerta*; si es la misma persona, *Era trampa* → *Sacar del evento* |
| A17 | A una persona le llegaron 5 solicitudes de conexión, o se le aceptaron 5, en un segundo; o se conectaron dos cuentas con celulares idénticos | Dos personas con el mismo modelo de celular | En *Era trampa* ves con quién se conectó y puedes anular cada conexión |
| No fui yo | La persona no reconoce un dispositivo, un intento o un canje | — | Atiéndela en la puerta |

También llegan aquí los avisos **"No fui yo"** que un registrador pasó a un coorganizador.

**Ajustes** (menú *En vivo → Ajustes*): para corregir lo que salió mal. Todo pide un motivo y queda en el libro y en la bitácora.

| Tipo de ajuste | Cuándo |
|---|---|
| **Ajustar puntos** | Sumar o restar puntos a una persona (*Falló el QR*, *Compensación*, *Corrección*). Positivo suma, negativo resta, con el tope por ajuste |
| **Dar por cumplido un reto** | A alguien que lo hizo pero no pudo escanear, o en los retos *Otorgados*. Puedes pegar hasta 200 códigos de asistente a la vez. Respeta el tope del reto y el check-in. **Una ruta queda cumplida sin puntos** y pide el motivo; si le corresponden, dáselos después en *Ajustar puntos*. Si alguien perdería una ruta en orden, no se le da hasta que confirmes que prefiere los puntos |
| **Canjear un premio** | A mano, para quien no puede escanear el QR de la mesa (por ejemplo, se le apagó el celular) |
| **Anular un canje** | Con el comprobante (`C-4821`) o el código de asistente. Devuelve los puntos y el stock |

> No puedes ajustarte puntos a ti mismo, aunque también participes.

**Fotos por revisar** (menú *En vivo*): una foto a la vez, con **Aprobar** o **Rechazar** con un motivo (*No corresponde al reto*, *No se ve bien*, *Repetida*, *Inapropiada*, *Otro*). Atajos de teclado: `A` aprueba, `R` rechaza. En **Fotos** ves todas, con filtros.

Al **deshacer** una foto aprobada, si la persona ganó una ruta gracias a ella, también puedes marcar **Anular también la ruta**.

**Progreso de una ruta** (*Retos → ⋯ de la ruta → Progreso*): cuánta gente la completó, cuánta lleva 1, 2, 3… retos y cuál visitan menos. Sirve para mandar gente a ese stand mientras el evento sigue.

**Abrir la palabra clave** (*Mis pantallas*): si el reto la abre el operador, ahí están **Abrir por 5 minutos**, **Dar 5 minutos más** y **Cerrar**.

**Puerta:** también puedes atenderla tú, y además deshacer un check-in (resta los puntos de bienvenida). Ver la [guía del registrador](03-registrador.md).

**Bitácora** (menú *Cerrar*): todo lo que hizo el equipo, con quién, cuándo y sobre qué. Búscala por persona. Nadie la puede editar ni borrar.

## 6. Cerrar el evento

Menú **Cerrar → Cerrar el evento**. Solo tú lo ves.

1. **Revisa los nombres.** Antes de cerrar, el panel revisa los nombres de los retos y premios y te muestra *Así van a salir en el reporte*. Si sugiere organizaciones, puedes tocar **Asignar las organizaciones sugeridas**, o **Corregir** cada uno. Si todo está bien, dice *Todo en orden*. (Puedes cerrar igual, pero lo que se cierra queda sellado tal cual.)
2. Elige:
   - **Cerrar ahora:** escribe `CERRAR` para confirmar.
   - **Programar el cierre:** elige fecha y hora (Bolivia). Puedes **Quitar** la programación antes de que llegue.
3. **Al cerrar:**
   - nadie gana ni canjea más puntos;
   - primero se entregan los puntos de las **rutas** ya completadas; después, los puntos sin usar **vencen**;
   - las **fotos sin revisar** ya no dan puntos: la pantalla te avisa cuántas quedan. Revísalas antes;
   - se registra el cierre en Stellar y después se genera el reporte.

> ⚠️ **El cierre no se puede deshacer.** Avisa a los asistentes un rato antes para que canjeen sus puntos.

## 7. El reporte

Menú **Cerrar → Reporte** (aparece con el evento cerrado).

### El reporte simple y el completo

Lo que ves depende del plan con que publicaste el evento.

| | Reporte simple (todos los planes) | Reporte completo |
|---|---|---|
| **Asistencia** | Invitados, presentes, cómo entraron y cuántos siguieron hasta el final | También actividad por hora, por tramos y retención detallada |
| **Participación** | Por reto y por organización, puntos, premios y fotos | También el embudo, los lugares con su mapa, los grupos, los cuestionarios y las conexiones |
| **Descargas** | PDF y comprobación en Stellar | También el CSV |
| **Reportes por sponsor** | No | Página, PDF y enlace de cada uno |

- **¿Hasta el final?** cuenta a quienes hicieron un reto o un canje durante o después de la última actividad de tu agenda. Es un mínimo: quien se quedó sin usar la app no se ve. Sin agenda, o con menos de 30 personas, no aparece.
- Los resultados de un cuestionario los ves siempre en la pantalla de su reto, con cualquier plan.
- **Tus datos se guardan completos.** Por eso un evento se puede desbloquear después de cerrado, sin perder nada.

**Desbloquear un evento** (solo el dueño, con el evento cerrado). En la parte bloqueada del reporte:

- **Usar mi cortesía:** el reporte completo y los reportes por sponsor de ese evento se abren en el momento. **No se devuelve**, así que elige bien en cuál usarla.
- **Pedirlo a Pasitos:** envía un pedido y te respondemos a tu correo. Cuenta para tus 3 mensajes cada 24 horas.

Casi siempre queda abierto sin límite de tiempo. Si tiene una fecha, el panel la muestra y te avisamos por correo unos días antes. Después vuelves al reporte simple y **los enlaces de tus sponsors dejan de abrir**; no se borra nada.

**Comparar eventos** solo admite los que tienen ese módulo. La lista te dice cuáles no.

### Qué trae y qué puedes hacer

**Qué muestra completo:** asistencia (presentes de la lista, registros en la puerta, cómo entraron), participación por reto, por lugar y por sponsor (o *por organización*, con su relación, si no todas son sponsors), premios, puntos (ganados, canjeados, ajustados a mano y vencidos al cierre), los resultados de los cuestionarios y las encuestas y los totales de las conexiones (solo en el panel; menos de 5 no se muestran con número), fotos y grupos, personas activas por hora, y el enlace al contrato en Stellar.

**Qué puedes hacer:**
- **Ver un tramo:** filtrar por un rango de horas.
- **Descargar:** **PDF** (siempre del evento completo) o **CSV** (de lo que estás viendo).
- **Compartir** (solo tú): genera un **enlace público** que muestra **solo totales**, sin nombres ni datos de las personas. **Tú eliges qué se ve:** viene marcado solo el reporte simple, y puedes sumar la actividad por hora, el embudo, los lugares o los grupos. Lo cambias cuando quieras, con el mismo enlace. Puedes dejar de compartir o cambiar el enlace.
- **Regenerar:** vuelve a armar el reporte desde los datos guardados.
- Invitar a un **financiador** desde *Equipo*: ve el reporte en el panel, sin poder cambiar nada.

**Los cuestionarios en el reporte** son solo totales: nunca lo que escribió la gente. No salen en un tramo ni en eventos de menos de 30 personas. Los ves en el panel, y cada organización ve **solo los de sus retos** en su propio reporte; ahí, los que tuvieron menos de 5 respuestas no muestran resultados. **No salen en el enlace público del evento, ni en su PDF, ni en su CSV:** así ninguna ve los de otra. Para llevarte los números, descarga el Excel desde los resultados de cada reto.

**Comprobar en Stellar:** en *Reporte verificable*, cualquiera con el enlace público (también el de cada organización) toca **Comprobar en Stellar**. Su navegador lee el cierre directo de la red y dice **cuántos números comparó**, con una tabla: qué dice el reporte, qué dice Stellar y si son iguales. Son las participaciones de cada reto y, en el reporte del evento, también los puntos. En el panel lo haces igual.

- **Reto 7:** al lado de cada nombre está el número con el que ese reto figura en Stellar.
- **Coincide, con anuladas:** Stellar cuenta todas las participaciones y el reporte descuenta las que anulaste. La fila lo explica.
- **Stellar no respondió:** no dice nada malo del reporte. Toca **Reintentar**.
- **No es igual:** esa fila va primero, en rojo. Escríbenos.
- **¿Qué no está en esta tabla?** Las personas distintas, las fotos y los premios, por ejemplo. En los primeros eventos piloto, eso lo registró solo Pasitos.
- **Compruébalo tú mismo, fuera de Pasitos:** tres pasos para encontrar los mismos números en stellar.expert, con un reto de ese reporte de ejemplo. Está también en [pasitos.com.bo/como-comprobar](https://pasitos.com.bo/como-comprobar).
- **Detalles técnicos:** la huella, el contrato y los sellos del evento, con su explicación. Se sella cada pocos minutos, no por persona ni por punto.

El botón aparece cuando el cierre ya está en Stellar. El **PDF** también dice cómo comprobarlo: con el enlace público compartido, lleva el QR.

**La revisión completa:** si los datos sellados del evento están publicados, sigue sola después de los totales. Descarga los movimientos **sin nombres** y comprueba que son los que se sellaron, que los QR los firmaron las pantallas del evento, que se respetaron los límites y que los números del reporte salen de ahí. Tarda unos segundos y se puede **Detener**.

- **¿Alguien cambió, agregó o borró participaciones después?** *No, nada cambió* es la buena respuesta.
- **Todo coincide:** nadie agregó, borró ni cambió una participación después de su sello.
- **Menos de 30 personas:** también sale en verde, sin el detalle. Con tan poca gente, un horario alcanzaría para reconocer a alguien.
- **Verificación incompleta:** la red no respondió por una parte. Toca **Revisar de nuevo**.
- **Sin QR:** las participaciones dadas a mano, con foto, clave o código están selladas, pero no llevan la firma de una pantalla. No es un error.

**Dos preguntas más,** en los eventos que cierran con el reporte sellado (los primeros eventos piloto no las tienen):

- **¿Estos retos eran de esta marca?** El nombre, la marca, el tipo y el lugar de cada reto se sellan al publicar. Si corriges uno durante el evento, se sella de nuevo y la verificación dice **a qué hora y cuántas participaciones tenía**. Por eso conviene revisar los nombres antes de publicar.
- **¿El reporte es el mismo del cierre?** El reporte que compartes se sella **completo** al cerrar, y el de cada organización también. Si después se corrige, dice *Este reporte se corrigió después del cierre*, qué cambió, y deja ver los datos sellados. No se sellan los logos ni las fotos con autorización, porque pueden cambiar.

**Qué responderle a un sponsor**

| Si pregunta | Respuesta |
|---|---|
| ¿Qué prueba? | Que los números no cambiaron después de guardarse, cada pocos minutos durante el evento |
| ¿Qué no prueba? | Lo que pasó antes de cada sello, ni que las fotos o los invitados se contaron bien: solo que no cambiaron |
| ¿Qué es la huella? | Un código que resume todos los movimientos del evento. Si uno cambiara, el código sería otro. El botón la compara solo |
| ¿Cómo lo miro sin su página? | Con *Compruébalo tú mismo*, dentro del reporte. Para comprobar todo, con el programa abierto [pasitos-verificar](../../tools/pasitos-verificar/README.md) |

## 8. Sorteos: la lista de quienes cumplieron un reto o canjearon un premio

Para sortear un premio, descarga en Excel la lista de quienes pueden participar, con su **nombre, correo, carnet completo y celular**. Se puede en cualquier momento, también con el evento cerrado. Lo pueden hacer tú y tu coorganizador.

**Dos formas de armar un sorteo:**

| Sorteo | Cómo se arma | Desde dónde se descarga |
|---|---|---|
| **Por cumplir un reto** (*"entre quienes visitaron el stand de Marca Uno"*) | No hace falta nada más: entra todo el que cumplió el reto | **Retos** → ⋯ del reto → **Descargar lista para sorteo** |
| **Con inscripción** (*"cambia 50 puntos por un boleto"*) | Crea un premio *Boleto al sorteo*. Si quieres que además hayan cumplido un reto, elígelo en la sección *Para canjearlo* | **Catálogo** → ⋯ del premio → **Descargar lista para sorteo** |

**Al descargar eliges cómo armar la lista:**
- **Una fila por persona:** cada persona aparece una vez, con cuántas veces cumplió el reto (o cuántas unidades canjeó).
- **Una fila por cada vez:** cada vez es un boleto. Quien cumplió el reto 3 veces, o canjeó 3 boletos, aparece 3 veces, con un **N.º** para sortear por número.

**Qué trae el archivo:**
- **Desde un reto:** la hoja *Cumplieron*.
- **Desde un premio:** la hoja *Canjearon* (solo canjes confirmados). Si el premio pide un reto, también la hoja *Cumplen el requisito*: quienes lo cumplen **lo hayan canjeado o no**, con la columna *Canjeó el premio* (Sí / No). Sirve si el sorteo es entre quienes cumplieron el reto, aunque no hayan pasado por la mesa.
- **Acerca de:** el evento, qué lista es, cuándo y quién la descargó, y los criterios.
- **Nunca entran** los retos anulados (*Era trampa*) ni las personas sacadas del evento.

**La columna *Estado del carnet*** explica por qué un carnet está vacío: `No lo registró` o `Verificado, número borrado` (30 días después del cierre el número se borra). Si dice `Sin verificar`, el carnet lo escribió la persona y nadie lo comparó con su documento: pídeselo al entregar el premio.

> ⚠️ **El archivo tiene datos personales.** Úsalo solo para ese sorteo, no lo compartas (tampoco con el sponsor) y bórralo al terminar. Cada descarga queda en la bitácora. Los permisos que pida la ley para hacer el sorteo son responsabilidad tuya (Términos §4).

## 9. Datos personales: lo que debes saber

- **El nombre y el correo** de los asistentes se conservan como historial del evento.
- **Los datos técnicos del celular** (para detectar trampas) se borran solos **30 días después del cierre**.
- **El carnet** se borra a los 30 días; solo queda que fue verificado. Ver un carnet completo queda en la bitácora.
- **Las fotos de los retos** se conservan después del cierre; solo las rechazadas como inapropiadas se borran a los 7 días. Cada asistente ve las suyas en *Perfil → Mis fotos*.
- **Las respuestas de cuestionarios y encuestas** se conservan. Si una persona pide borrar las suyas, que escriba a Pasitos: los totales y sus puntos no cambian.
- **Las conexiones entre asistentes** también se conservan. Si una persona pide borrarlas, dejan de verse para las dos; los totales y los puntos no cambian.
- **A qué mentor o speaker escaneó cada persona** se conserva para no dar los puntos dos veces. También se borra si lo pide.
- **Las fichas de Personas son públicas.** Cárgalas solo con su permiso, y bórralas o corrígelas si te lo piden.
- **Descargar la lista de invitados** o una **lista para sorteo** queda en la bitácora. La lista para sorteo es lo único que trae el carnet completo.
- Nunca compartas listas de personas por canales informales.

### Qué puede hacer Pasitos en tu evento

- **Verlo, para ayudarte.** Alguien de Pasitos puede abrir tu panel en modo lectura durante 8 horas, y tiene que escribir el motivo. Ve los correos y celulares de tus invitados ocultos, y no puede descargar sus datos.
- **Pausarlo o cerrarlo**, solo ante un problema grave y con un motivo. Te llega un correo en el momento. Si lo pausó, tú o un coorganizador pueden reanudarlo; un cierre no se deshace.
- **Descargar las fotos autorizadas para redes:** solo las de quienes dieron su permiso.
- **No puede** cambiar tus datos, retos o premios, publicar ni mover puntos.

**Dónde se ve:** en **Bitácora** queda cada vez que Pasitos abrió, pausó o cerró tu evento, con el nombre de la persona y el motivo.

## 10. Preguntas frecuentes

**No puedo agregar otra pantalla o mesa.**
Llegaste al límite de tu plan. Las pantallas y mesas no se borran, pero **se reutilizan**: cámbiale el nombre y el lugar a una que no uses y conéctala en otra tablet. O pide ampliar desde *Mi plan*.

**Un asistente dice que escaneó y no le dio puntos.**
Revisa si tiene check-in y si el reto no estaba agotado o fuera de horario. Si de verdad falló, usa *Ajustes → Dar por cumplido un reto*.

**Alguien dice que no puede responder un cuestionario.**
La app le dice por qué: le falta escanear el QR del lugar, se le acabó el tiempo desde que escaneó (que escanee de nuevo), la palabra todavía no está abierta o ya usó sus intentos.

**Un asistente cambió de celular o borró el navegador.**
Sus puntos están a salvo en el servidor. Que vaya a la puerta: el registrador le genera un acceso nuevo.

**Se entregó un premio equivocado o se cobró dos veces.**
La mesa no puede anular. Hazlo tú en *Ajustes → Anular un canje*, con el comprobante.

**Un registrador llegó al tope de registros en la puerta.**
Súbelo en *Configuración → Reglas y puerta* o en la ficha del registrador en *Equipo*. El cambio queda en la bitácora.

**Me equivoqué en el tope de un reto ya publicado.**
Si es bajo, súbelo. Si es alto, no se puede bajar: desactiva el reto y crea otro.

**Dos pantallas de un stand muestran el mismo reto.**
Si ninguna tiene un reto fijado, se reparten solas. Si alguien fijó el mismo reto en las dos, cambia una desde *Mis pantallas* (o elige *Según la agenda*).

**Un stand tiene una sola tablet y tres retos.**
El operador cambia de reto con el botón **Cambiar reto** de la pantalla, o abre cada reto en su propia **pestaña** y pasa de una a otra. Si quieres que no le pida el PIN cada vez, desmarca *Pedir el PIN para cambiar de reto en las pantallas* en *Configuración → Reglas y puerta*.

**Una tablet se perdió.**
Desconéctala desde *Pantallas* o *Mesas* con un motivo. Conecta otra con un QR nuevo.

**Algo raro está pasando y necesito tiempo.**
**Pausa** el evento desde el *Resumen*. Los puntos de todos quedan a salvo.
