# Manual del operador de stand

> **Para quién:** quien maneja las **pantallas con QR** de un stand o una sala, con el rol **Operador de stand**. Por ejemplo, alguien del equipo de un sponsor.
> **Dónde trabajas:** la **tablet o monitor** de tu stand (`/sala`) y, desde tu celular, **Mis pantallas** en el panel (`/admin`).
> **Volver al índice:** [Manuales de uso](README.md)

## 1. Tu rol

En tu stand o sala hay una **pantalla** (una tablet o un monitor) que muestra el **QR del reto** que toca. Las personas lo escanean con la app de Pasitos y ganan puntos.

Tú cuidas que esa pantalla funcione bien:

- que esté encendida, conectada y a la vista;
- **pausar** el QR si hace falta;
- **generar otro QR** al instante si sospechas que alguien le sacó una foto;
- **cambiar de reto** si tu lugar tiene más de uno a la vez;
- y revisar el **historial** de escaneos de tus pantallas.

Si el organizador te puso como responsable de un **reto otorgado** (uno sin QR, por ejemplo *"Hizo la demo en el stand"*), también lo **das tú** desde tu celular: ver [Dar un reto](#6-dar-un-reto).

**Solo ves y controlas las pantallas que el organizador te asignó, y das solo los retos a tu cargo.** No puedes crear retos, conectar pantallas, corregir puntos ni ver el resto del panel.

## 2. Antes de empezar

### Lo que te da el organizador

- La **pantalla ya conectada** a tu lugar, o un **QR / enlace de conexión** para conectarla tú (el QR vence en 2 minutos; el enlace, en 24 horas, y sirve una vez).
- El **PIN de 4 números** de los controles de la pantalla. **Guárdalo:** no se vuelve a mostrar.
- Una invitación por correo al **panel**, para usar *Mis pantallas* desde tu celular.

### Conectar la tablet (si te toca a ti)

1. Abre el QR o el enlace en la tablet, **en Chrome o Safari**.
2. La pantalla dice **Pantalla de sala · Conectada**.
3. **Toca la pantalla una vez** para que quede en pantalla completa.
4. Muestra sola el reto de tu lugar según la agenda.

### Entrar a Mis pantallas desde tu celular

1. Abre el correo de invitación al equipo y define tu contraseña (el enlace vence en 7 días).
2. En tu celular, entra a `/admin/entrar`, abre el evento y toca **Mis pantallas**.

### Checklist antes de abrir

- [ ] La tablet **enchufada** o con la batería llena. La pantalla no se apaga sola mientras la app está abierta.
- [ ] Ubicada donde la gente la vea y pueda acercarse: **el QR se lee hasta a unos 3 metros**.
- [ ] Muestra el QR del reto, o *En espera* con la hora del próximo.
- [ ] Probaste el **PIN** de los controles.
- [ ] Ves tu pantalla en **Mis pantallas** desde tu celular.

## 3. Qué muestra la pantalla

```
┌────────────────────────────────────────────────┐
│                                                │
│     Visita el stand Kodara · +20 pts           │
│                                                │
│              ███████████████                   │
│              ██   QR   ████                    │
│              ███████████████                   │
│                                                │
│     Reto 1 de 3                                │
│         cambia en 0:24        47 personas      │
│                      [ Cambiar reto (3) ] [🔒] │
└────────────────────────────────────────────────┘
```

- **En el centro:** el QR grande, el nombre del reto y sus puntos. Si tu lugar tiene 2 o más retos a la vez, debajo del nombre dice *Reto 1 de 3*.
- **Según el modo del reto:**
  - **Por tiempo:** una cuenta regresiva. El QR **cambia solo** cada 15, 30 o 60 segundos. Mucha gente puede escanear el mismo mientras está vigente.
  - **De un solo uso:** *"Un solo uso: cambia al escanearlo"*. Gana el primero que lo escanea y aparece uno nuevo al instante.
  - **Bajo demanda:** *"El equipo muestra el QR cuando te lo ganas"*. No hay QR hasta que tú tocas **Mostrar QR** (ver [Los controles](#4-los-controles)).
  - **Para los primeros en llegar:** *"Quedan 3 de 10"*. Al completarse dice *"¡Ya entraron los primeros 10!"*, sin QR. Para abrir otra tanda, toca **Generar otro**.
  - **Cuestionario que pide escanear:** *"Escanea para responder"*. Ese QR no da los puntos: abre el reto en el celular de la persona.
- **Debajo del QR**, si el organizador lo activó: *"¿No puedes escanear? Escribe 7K2 Q9M"*. Es para quien no puede usar la cámara: en su app toca **Escanear → Ingresar código**.
- **Abajo:** el contador en vivo de personas que lo completaron. Con cada una, el contador destella.
- **En una esquina:** el botón **Cambiar reto (3)** (solo si tu lugar tiene 2 o más retos) y un botón discreto con un candado, para abrir los controles.

**Estados que puede mostrar:**

| Estado | Qué significa | Qué haces |
|---|---|---|
| **En espera** | No hay un reto activo en este momento en tu lugar; muestra cuándo empieza el próximo | Nada. Cambia sola a la hora |
| **En pausa** | Tú o el organizador pausaron el QR | **Reanudar** cuando corresponda |
| **Presta atención. El QR aparece cuando se diga la palabra clave.** | El reto tiene una palabra clave que todavía no abriste | Ábrela cuando se diga (ver [Abrir la palabra clave](#abrir-la-palabra-clave)) |
| **¡Ya puedes escribir la palabra clave!** | Está abierta. La pantalla nunca muestra la palabra | Nada. Se cierra sola a los 5 minutos |
| **Se está preparando** | El organizador acaba de crear el reto y se está registrando en Stellar | Espera: el QR aparece solo |
| **Este reto ya entregó todos sus premios** | El reto llegó a su tope | Avisa al organizador si quiere subir el tope |
| **Pausamos un momento** | El organizador pausó todo el evento | Espera a que lo reanude |
| **El evento no está en curso** | Todavía no abrió o ya cerró | Nada |
| **Contador sin conexión. El QR sigue funcionando.** | Se cortó el internet de la tablet | El QR sigue sirviendo; el contador se pone al día al volver la conexión. Revisa el wifi |
| **Esta pantalla se desconectó** | El organizador la desconectó | Pide un enlace de conexión nuevo |

## 4. Los controles

Puedes usarlos **en la tablet**, con el PIN, o **desde tu celular**, en *Mis pantallas*.

| Control | Qué hace | Cuándo usarlo |
|---|---|---|
| **Mostrar QR** (solo en los retos *bajo demanda*) | Muestra un QR para **una persona**, por **60 segundos**. Tocarlo otra vez cambia el QR por uno nuevo | Alguien se lo ganó: respondió la trivia, terminó el taller |
| **Generar otro ahora** | Anula el QR actual **al instante** y muestra uno nuevo | Viste a alguien sacarle una foto al QR, o sospechas que circula por WhatsApp |
| **Pausar** | Oculta el QR y lo anula. La pantalla dice *En pausa* | La charla todavía no empezó, hay que despejar la fila, terminó la demo |
| **Reanudar** | Muestra un QR nuevo | Para volver a recibir escaneos |
| **Cambiar reto** | Elige qué reto muestra, si tu lugar tiene más de uno activo. *Según la agenda* vuelve al automático | Cuando la persona que tienes enfrente quiere hacer otro reto, o el orden real no coincide con la agenda |

> **Margen de gracia:** cuando el QR cambia solo, el anterior sigue valiendo 5 segundos más, para quien escaneó justo en el cambio. Cuando **tú** generas otro o pausas, **no hay margen**: el anterior deja de servir en el acto.

### Mostrar el QR a quien se lo ganó

1. En la tablet, toca el **candado**, escribe el **PIN** y toca **Mostrar QR**. También puedes tocarlo en *Mis pantallas*, desde tu celular, sin PIN.
2. Pide a la persona que lo escanee: tiene 60 segundos, y la pantalla los cuenta.
3. Cuando lo usa, o cuando se acaba el tiempo, la pantalla vuelve sola a la espera.

El PIN se pide siempre, porque cada QR entrega puntos. Si el reto llegó a su tope, el botón no se puede usar y te dice por qué. Pausar, generar otro o cambiar de reto anulan el QR que estabas mostrando. Si se acabó el tiempo, la app dice *"Se acabó el tiempo de este código. Pide que te muestren uno nuevo"*. A quien escanee uno anulado o reemplazado, la app le dice *"Este código fue cancelado. Pide que te muestren uno nuevo"*.

### Abrir la palabra clave

En algunas charlas la gente gana puntos al escribir en la app una palabra que dice el orador. Si el organizador lo configuró así, **tú abres ese momento**:

1. Entra a **Mis pantallas**, desde tu celular. Arriba de las pantallas de tu lugar sale el reto con su palabra clave.
2. Cuando el orador diga la palabra, toca **Abrir por 5 minutos**. La pantalla lo anuncia, y si el reto pide escanear, muestra el QR.
3. Si falta gente, toca **Dar 5 minutos más**. Para terminar antes, toca **Cerrar**. Si no haces nada, se cierra sola.

Tú no ves la palabra en el panel: la dice el orador.

### En la tablet

**Pausar y Generar otro** (siempre con el PIN):

1. Toca el **botón del candado** en la esquina.
2. Escribe el **PIN de los controles**.
3. Toca el control que necesites.
4. Toca **Cerrar**. Los controles se cierran solos a los **30 segundos** sin uso, para que nadie del público los toque.

**Cambiar reto** (en un toque):

1. Toca **Cambiar reto (3)**, abajo, al lado del candado.
2. Si el organizador dejó el PIN para cambiar de reto, escríbelo. Si lo quitó, la lista aparece directo.
3. Toca el reto que quieres mostrar. El QR nuevo aparece al instante. La lista dice cuál está *En esta pantalla*, cuál *En la pantalla 7* (otra pantalla de tu lugar; lo puedes elegir igual) y cuál está *Agotado* (no se elige).
4. **Según la agenda** vuelve al automático. La lista se cierra sola a los 30 segundos sin uso.

> **Varias pantallas en tu lugar:** si no fijas ningún reto, se reparten solas: cada una muestra uno distinto. Si fijas uno en una pantalla, las otras dejan de mostrarlo.

**Cuando un reto se agota** (llegó a su tope de participaciones):

- La pantalla deja de mostrar el QR y dice *«Reto agotado. Llegó a su límite de participación.»*. **No cambia sola**: se queda así hasta que tú decidas.
- El botón **Cambiar reto** se ve más grande. Tócalo para mostrar otro reto, o deja el aviso para que la gente sepa que ese reto ya terminó.
- En tu celular, el panel te avisa: *«Trivia Marca Uno» se agotó (Stand 4).*
- Si el organizador sube el tope, la pantalla vuelve sola al QR.

**Abrir otro reto en otra pestaña** (para tener cada reto en su pestaña y pasar de una a otra):

1. En **Cambiar reto**, toca **Otra pestaña** al lado del reto.
2. Si el organizador dejó el PIN para cambiar de reto, también te lo pide aquí.
3. Se abre una pestaña nueva del navegador, ya conectada, con el QR de ese reto. Cambia de pestaña para mostrar el que te piden.
4. Si el navegador dice que bloqueó la ventana emergente, la pantalla te muestra un enlace: tócalo, o permite las ventanas emergentes para la página.

Cada pestaña es una pantalla más de tu lugar: aparece debajo de tu pantalla en *Mis pantallas*. Puedes tener hasta **5 pestañas abiertas** por pantalla. **Cerrar la pestaña del navegador no la cierra en el sistema** (queda *sin contacto*): ciérrala en *Mis pantallas* con **Cerrar**. Al cerrar el evento se cierran todas solas.

> **No le des el PIN a nadie** fuera del equipo del stand. La pantalla está de cara al público.

### Desde tu celular (Mis pantallas)

Tus pantallas aparecen **agrupadas por lugar**, con sus pestañas debajo. Cada lugar dice cuántos retos tiene en horario y cuántas pantallas conectadas, y te avisa si un reto **no está en ninguna pantalla** o si **dos pantallas muestran el mismo** (puede ser a propósito).

Cada pantalla aparece con:
- su **número**, su **nombre** y su estado (*Mostrando QR*, *En pausa*, *Agotado*, *En espera*);
- el **reto** que muestra y cuántos premios entregó del tope (*"34 de 100"*); *Fijado* si alguien eligió el reto a mano;
- los botones **Generar otro**, **Pausar** / **Reanudar** y el selector para **Cambiar de reto** (los retos agotados no se pueden elegir);
- en las pestañas, **Cerrar** (pide confirmación). Las pestañas cerradas se ocultan; **Ver cerradas** las muestra.

Es la forma más cómoda de controlar la pantalla **sin acercarte** ni mostrar el PIN.

## 5. Historial de tu pantalla

En **Mis pantallas**, toca **Historial**:

- **Escaneos aceptados** y **rechazados, con el motivo**: *vencido*, *ya completado*, *ya usado*, *QR no válido*, *fuera de horario*, *sin check-in*, *agotado*, *tanda completa*. Entre los aceptados dice cuántos sumaron *con código* en vez de escanear.
- **Cada QR que mostró la pantalla:** desde y hasta qué hora, el reto, y cómo terminó (venció, se usó, lo pausaron, *invalidado por* alguien).

**Cómo leerlo:**
- **Muchos *sin check-in*:** gente que no pasó por la puerta. Indícales que vayan a la entrada.
- **Muchos *vencido* justo después de cada cambio:** señal de que alguien manda **fotos del QR**. Usa **Generar otro** más seguido o avisa al organizador.
- **Muchos *ya completado*:** gente que intenta escanear dos veces. Es normal en pequeña cantidad.

Tus controles (pausar, generar otro) quedan registrados con tu nombre.

## 6. Dar un reto

Algunos retos no tienen QR: los das tú cuando la persona cumplió (hizo la demo, respondió la trivia, se sacó la foto con el equipo). Solo ves los retos de los que el organizador te puso como responsable.

1. En tu celular, entra al panel, abre el evento y toca **Dar un reto** (en *En vivo*).
2. Si tienes más de un reto, elige cuál vas a dar. Con uno solo, entra directo.
3. Toca **Escanear Mi entrada** y apunta al QR que la persona muestra en su app (en **Perfil**, arriba). Si no puede mostrarlo, toca **Buscar** y escribe su nombre o su código (`A-0123`).
4. Revisa que el **nombre** sea el de la persona que tienes enfrente.
5. Si quieres, escribe una **nota** (por ejemplo, *"Hizo la demo completa"*). La ve el organizador en el historial.
6. Toca **Dar +20 puntos**. Verás *"Listo ✓"* con su saldo nuevo, y a la persona le llegan al instante en su app.
7. Toca **Siguiente persona**: la cámara se abre de nuevo.

**Si no se puede dar, la pantalla te dice por qué:**

| Mensaje | Qué haces |
|---|---|
| *Ya tiene este reto* | Nada: cada persona lo gana las veces que el reto permite, normalmente una |
| *Todavía no marcó su asistencia* | Que pase primero por la puerta y vuelva |
| *Este reto ya entregó todos sus cupos* | Avisa al organizador si quiere subir el tope |
| *Todavía no le toca este reto* | Está haciendo una ruta en orden y se adelantó. Pregúntale: **Prefiere los puntos** (gana estos y pierde la ruta) o **Prefiere seguir la ruta** (no se le da ahora) |
| *Llegó al máximo de puntos por persona* | Nada: el evento tiene un máximo por persona |
| *Su registro está cancelado* | Que hable con el organizador |
| *Este reto no está a tu cargo* | El organizador tiene que sumarte como responsable en Retos |
| *El evento no está en curso* | Solo se dan retos con el evento abierto (no pausado) |

Cada reto que das queda registrado con **tu nombre**, la hora y la nota. Si te equivocaste de persona, avisa a un coorganizador: lo puede corregir en *Ajustes*.

## 7. Lo que la gente te va a preguntar

| Te dicen… | Qué respondes |
|---|---|
| *"Me dice que pase por la puerta"* | Le falta el check-in. Que vaya a la entrada; después vuelve y escanea |
| *"Me dice que el código cambió"* | Escaneó justo en el cambio o una foto vieja. Que escanee de nuevo el QR de la pantalla |
| *"Me dice que ya completé este reto"* | Cada persona lo completa las veces que el reto permite, normalmente una |
| *"Me dice que este reto se habilita a las 17:00"* | El reto tiene horario. Que vuelva a esa hora |
| *"Me dice que el reto ya entregó todos sus premios"* | Llegó al tope. Avísale al organizador si quiere ampliarlo |
| *"Me dice que ya entraron los primeros"* | La tanda se completó. Si haces otra, que esté atento |
| *"Mi cámara no lee el QR"* | Que se acerque, limpie la cámara o suba el brillo de su celular. Si la pantalla muestra un código debajo del QR, que lo escriba en **Escanear → Ingresar código**. Si sigue sin funcionar, que hable con un coorganizador: puede darle el reto a mano |
| *"Escaneé y no me dio nada"* | Que revise su **Historial** en la app. Si de verdad falló, un coorganizador puede corregirlo |

**Escanear desde una foto que mandó otra persona no funciona:** el QR cambia y el sistema lo detecta. Si alguien lo intenta, no discutas: el sistema simplemente lo rechaza.

## 8. Buenas prácticas

- Mantén la tablet **enchufada** y a la vista, sin reflejos fuertes sobre la pantalla.
- **No dejes que el público toque la tablet.** Si necesitas cambiar algo, hazlo desde tu celular. Si el organizador quitó el PIN para cambiar de reto, cualquiera que toque **Cambiar reto** puede cambiarlo: no pierdas de vista la pantalla.
- Si ves a alguien **sacarle una foto al QR** para mandarla, toca **Generar otro**.
- Si la tablet se pierde o se rompe, **avisa enseguida al organizador** para que la desconecte.
- Antes de dar un reto, **mira el nombre** en tu celular: que sea la persona que tienes enfrente.
- Los retos **con QR** no se dan a mano desde tu celular: si alguien no pudo escanear por un problema real, lo resuelve un coorganizador.
