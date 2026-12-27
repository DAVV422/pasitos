# Manual del registrador

> **Para quién:** quien atiende la **puerta** del evento, con el rol **Registrador**.
> **Dónde trabajas:** la vista **Puerta** del panel (`/admin`), **desde tu celular**.
> **Volver al índice:** [Manuales de uso](README.md)

## 1. Tu rol

Eres la primera cara del evento. En la puerta:

- **marcas la llegada** (check-in) de cada persona: **sin check-in, nadie gana puntos**;
- **vinculas el celular** de quien todavía no entró a la app;
- **registras a quien llega sin estar inscrito**, si el organizador lo activó;
- **le das un acceso nuevo** a quien cambió de celular o perdió el acceso;
- atiendes los avisos **"No fui yo"**;
- y, si el evento lo usa, **verificas carnets** y **activas cuentas** con tu QR de registro.

**No puedes:** ajustar puntos, anular canjes, deshacer un check-in, ver la bitácora ni descargar la lista de invitados. Para eso, llama a un coorganizador.

## 2. Antes de empezar

1. Abre el correo de invitación al equipo y toca el enlace (vence en 7 días). Define tu contraseña.
2. **En tu celular**, entra a `/admin/entrar` con tu correo y contraseña. Usa **Chrome o Safari**.
3. Abre el evento y toca **Puerta** en el menú.
4. **Prueba la cámara**: toca *Escanear entrada* y acepta el permiso.

**El día del evento lleva:**
- el celular **con la batería llena** y un cargador o batería externa;
- buena señal o el wifi del evento;
- el brillo de la pantalla alto (la gente va a escanear QR desde tu celular).

## 3. La pantalla Puerta

```
┌────────────────────────────────────┐
│ Puerta              87 presentes de 140 │
│ [ Verificar carnet ]                │  ← si el evento verifica carnets
│ [ Activar cuentas con mi QR ]       │  ← si te asignaron un QR de registro
│ ⚠ Avisos «No fui yo»                │  ← solo si hay avisos abiertos
│ Te quedan 12 registros en la puerta │  ← si hay un tope
│                                     │
│ [ Escanear entrada ]  [ Buscar ]    │
│ [ + Registrar a alguien nuevo ]     │
└────────────────────────────────────┘
```

La meta es atender a cada persona en **unos 5 segundos** si ya trae su entrada. Después de marcar a alguien, la pantalla vuelve sola a empezar.

## 4. Los flujos

### Flujo 1 · La persona trae su entrada en el celular (el más rápido)

Para quien ya abrió su invitación antes del evento.

1. Pídele que abra **Perfil** en la app de Pasitos: arriba está **Mi entrada**, con su QR.
2. Toca **Escanear entrada** y apunta a su QR.
3. Se abre su **ficha**: **compara el nombre con la persona**.
4. Toca **Marcar presente**. Listo: ya puede ganar puntos.

Si la cámara no lee el QR, toca **Buscar por nombre**.

### Flujo 2 · Buscar a la persona

Para quien no encuentra su entrada, no tiene batería o es una persona mayor.

1. Toca **Buscar** y escribe **al menos 3 letras** del nombre, o su **código** (`A-0231`) o su correo.
2. Si hay dos personas con el mismo nombre, fíjate en el código y en el correo enmascarado (`va•••@gmail.com`).
3. Abre la ficha y toca **Marcar presente**.

**Si ya estaba presente**, la ficha dice *"Presente desde las 10:42 · lo marcó Luis"*. No se duplica.

### Flujo 3 · Vincular el celular (QR de asistente)

Para quien está en la lista pero **todavía no tiene Pasitos en su celular**.

1. Busca a la persona y abre su ficha.
2. Toca **Generar QR de asistente**.
3. Aparece un QR grande, con una **cuenta regresiva de 2 minutos**, y debajo un **enlace corto** de respaldo.
4. Pídele que lo escanee **con la cámara normal de su celular** (no hace falta descargar nada). Si su cámara no lee QR, que escriba el enlace corto en el navegador.
5. En su celular aparece *"Hola, [su nombre]"*; lee el aviso y toca **Entrar**.
6. Tu pantalla muestra **"Vinculado ✓"** con el modelo del celular y la hora. **El check-in queda hecho solo.**
7. **Compara:** su celular debe decir *«Hola, [su nombre]»*. Si dice otro nombre, alguien más escaneó el QR: genera uno nuevo (ver el flujo 5).
8. Toca **Listo**.

**Si el QR venció**, toca **Generar otro**. Cada QR sirve **una sola vez**.

> 💡 **Sube el brillo** de tu pantalla para que se lea mejor.

### Flujo 4 · Registrar a alguien que no está en la lista

Solo aparece si el organizador activó el registro en la puerta.

1. Toca **Registrar a alguien nuevo**.
2. Escribe **Nombre y apellido** (obligatorio). Si el evento los pide, también su **correo**, su **celular** y su **carnet**; los obligatorios no dicen *opcional*.
3. Antes de guardar, el sistema puede preguntarte *"¿Es alguna de estas personas?"*: si ya estaba en la lista, **elígela** en vez de crear otra.
4. Guarda. La persona queda **presente** al instante y queda anotado que **tú** la registraste.
5. Sigue con el **flujo 3** desde el paso 2 para vincular su celular.

Si dio su correo, le llega un aviso *"Te registraste en…"* con su código. No tiene que confirmar nada.

**Tope de registros:** si el organizador puso un tope, ves *"Te quedan N registros en la puerta"*. Al llegar a cero, aparece *"Llegaste al tope de registros en la puerta. Pide a un coorganizador que lo amplíe"*.

### Flujo 5 · Dar un acceso nuevo (revincular)

Para quien dice *"cambié de celular"*, *"borré el navegador"*, *"se me apagó el celular y uso el de mi hermana"* o *"mi entrada dice que se abrió en otro celular"*.

1. Busca a la persona. En su ficha ves el **Dispositivo actual**, el **Historial de vinculaciones** y, si el equipo hizo algo con ella (anular retos, sacarla del evento), la sección **Lo que se hizo**.
2. Toca **Generar acceso nuevo**.
3. Elige el motivo: **Cambió de celular**, **Borró los datos del navegador**, **Lo vinculó otra persona** u **Otro** (cuéntalo en pocas palabras).
4. Toca **Generar el QR** y sigue como en el flujo 3.
5. Al vincularse el celular nuevo, **el anterior deja de funcionar al instante**. **Sus puntos no cambian**: viven en el servidor, no en el celular.

> ⚠️ Cada revinculación queda registrada con tu nombre, y el asistente la ve en su historial. Haz este flujo **solo con la persona delante** y comparando su nombre.

**Si la sacaron del evento:** su ficha muestra el chip **Sacada del evento** y el motivo, y en lugar de *Generar acceso nuevo* dice *"Fue sacada del evento. Pide a un coorganizador que la vuelva a admitir."* Tampoco puedes marcarla presente. No discutas el motivo: llama a un coorganizador.

### Flujo 6 · Persona sin celular

1. Búscala o regístrala.
2. Toca **Marcar presente**.
3. Toca **Imprimir tarjeta**: es una tarjeta con su nombre y su código de asistente.

Con su código, el equipo le puede dar retos y canjes a mano.

### Flujo 7 · Avisos "No fui yo"

Cuando un asistente ve en su app algo que no reconoce (un dispositivo, un intento, un canje), toca **No fui yo** y le decimos que vaya a la puerta. Tú ves el aviso **arriba de todo**, en rojo:

*"Valeria Quispe · A-0231 · No reconoce un dispositivo · 10:45"*

1. Toca **Atender**. El aviso queda a tu nombre para que nadie más lo tome (los demás ven *"Lo está atendiendo…"*).
2. Cuando llegue la persona, **compara el nombre** y revisa con ella el historial de su ficha.
3. Elige:
   - **Revincular:** le das un acceso nuevo a su celular y el otro queda anulado (flujo 5).
   - **Descartar:** si la persona reconoce el cambio. Escribe una nota.
   - **Pasar a un coorganizador:** si **no reconoce un canje**. Tú no puedes anular canjes; el aviso queda como *Pasado a coorganizador*.

Si nadie atiende un aviso en 10 minutos, se marca **Esperando** y sube de prioridad para el organizador.

### Flujo 8 · Activar cuentas con tu QR (eventos sin lista)

Si el organizador te asignó un **QR de registro**, ves el botón **Activar cuentas con mi QR**.

1. Tócalo. Tu celular muestra un QR a pantalla completa que **cambia cada 30 segundos**.
2. La persona lo escanea con su cámara, escribe su nombre (y, si se pide, correo y carnet) y entra. Crea su cuenta en segundos, sin estar en la lista.
3. Tu pantalla dice *"Activaste 23 · te quedan 7"* y muestra las últimas cuentas.

Útil para recorrer el lugar y sumar gente. Si tienes más de un QR asignado, elige cuál mostrar. Toca **Salir** para volver a la Puerta.

**Si el QR dice que ya no está activo:** se invalidó, llegó a su tope o está fuera de horario. Avisa al organizador.

### Flujo 9 · Verificar un carnet

Solo si el evento verifica carnets. Toca **Verificar carnet**.

1. Pídele a la persona **Mi entrada** y escanéala, o búscala por nombre o código.
2. Ves su nombre y **el carnet que escribió**. **Compáralo con su carnet físico.**
3. Elige:
   - **✓ Coincide, verificar:** suma los puntos por verificar y bloquea el carnet para que no se cambie.
   - **Corregir y verificar:** si no lo escribió o lo escribió mal, corrígelo mirando el carnet físico. La corrección queda en la bitácora.
   - **No coincide:** si es otra persona. Escribe una nota. No se suman puntos.
4. En su celular aparece *"Carnet verificado ✓"* con los puntos. Toca **Siguiente persona**.

**Un carnet se verifica una sola vez en el evento.** Si ya se verificó en otra cuenta, el sistema te dice en cuál y no te deja verificar de nuevo.

El carnet completo **solo lo ves en esta pantalla**. Fuera de ella ves solo los últimos números.

## 5. Lo que la gente te va a preguntar

| Te dicen… | Qué haces |
|---|---|
| *"Escaneo y me dice que pase por la puerta"* | No tiene check-in. Márcalo presente (flujo 1 o 2) |
| *"Abrí la invitación y no me reconoce"* | Seguro la abrió dentro de Gmail, WhatsApp o Instagram. Genera un QR de asistente (flujo 3) y que lo abra en **Chrome o Safari** |
| *"Mi entrada dice que se abrió en otro celular"* | Revincula (flujo 5), con motivo |
| *"Se me apagó el celular"* | Sus puntos están a salvo. Revincula en otro celular o, si no tiene, imprime su tarjeta |
| *"Somos dos y tenemos un solo celular"* | Un navegador es una sola persona. La segunda usa otro navegador del celular, o su tarjeta impresa |
| *"No me dieron los puntos de un reto"* | No puedes ajustar puntos. Llama a un coorganizador |
| *"Me cobraron algo que no compré"* | Que toque **No fui yo** en su app y pasa el aviso a un coorganizador |
| *"Estaba en modo incógnito y cerré la pestaña"* | Revincula, en una ventana normal |
| *"Mi app dice «Ya no participas en este evento»"* | La sacó del evento el equipo. Su ficha muestra el motivo; si dice que es un error, llama a un coorganizador |

## 6. Buenas prácticas

- **Compara siempre el nombre con la persona** antes de marcarla, vincularla o revincularla.
- **No dejes tu celular desbloqueado** sin supervisión: con él se puede marcar presentes y vincular celulares.
- No saques capturas de las fichas ni compartas nombres o correos.
- Todo lo que haces queda **con tu nombre** en el registro del evento. Si un día registras o revinculas a muchas personas seguidas, el organizador recibe una alerta: es normal en una fila grande, pero ten presente que se revisa.
- Si hay mucha fila, propón **una fila aparte para quienes no están inscritos** (son los que más tardan).

**Tiempos de referencia por persona:**

| Caso | Tiempo |
|---|---|
| Trae su entrada en el celular | ~5 s |
| Hay que vincular su celular en la puerta | 20–30 s |
| No estaba inscrito: registro y vinculación | 40–60 s |
