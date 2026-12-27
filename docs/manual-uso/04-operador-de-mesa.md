# Manual del operador de mesa

> **Para quién:** quien atiende una **mesa de canje** y entrega los premios, con el rol **Operador de mesa**.
> **Dónde trabajas:** la app de la **mesa de canje** (`/mesa`), en una tablet o un celular.
> **Volver al índice:** [Manuales de uso](README.md)

## 1. Tu rol

En la mesa, la gente cambia sus puntos por premios. Tú:

- armas el pedido de cada persona en la tablet;
- generas el **QR de cobro**;
- y **entregas el premio solo cuando tu pantalla dice "Confirmado ✓"** con el mismo comprobante que el celular de la persona.

Es como un **pago con QR del banco**: tú generas el cobro, la persona lo escanea y lo confirma en su celular.

**No puedes** anular un canje, devolver puntos ni dar puntos. Si algo sale mal, llamas a un coorganizador.

## 2. Antes de empezar

### La tablet de la mesa

La mesa **no usa tu cuenta**: es un dispositivo que se conecta una sola vez y queda asignado a esa mesa.

1. El organizador te da **un QR** (vence en 2 minutos) o **un enlace** (vale 24 horas y sirve una vez).
2. Ábrelo en la tablet, **en Chrome o Safari**. Si ves *"Ábrelo en Chrome o Safari"*, copia el enlace y pégalo ahí.
3. La pantalla dice **Mesa de canje · Conectada**. Toca **Empezar a cobrar**.

Desde ese momento la tablet queda lista. Si se cierra el navegador, al volver a abrir `/mesa` sigue conectada.

**Si ves *"Esta pantalla se desconectó. Pide que la conecten de nuevo"*:** el organizador la desconectó o se perdió la conexión con el evento. Pide un enlace nuevo.

### Tu cuenta en el panel

También te llega una invitación al **panel** (`/admin`). Con ella puedes consultar el **Catálogo** con el stock, la agenda y el mapa del evento. Es útil para preparar la mesa, pero **el cobro se hace siempre en la tablet**.

### Checklist antes de abrir

- [ ] La tablet conectada, con **carga** o enchufada, y con **internet**. **La mesa no cobra sin conexión.**
- [ ] El catálogo aparece en la pantalla de *Nuevo canje*.
- [ ] Los premios físicos ordenados y contados.
- [ ] Una prueba: un canje de un premio de 0 puntos o con un celular de prueba.
- [ ] El brillo de la tablet alto.

## 3. Cobrar un canje, paso a paso

### Paso 1 · Armar el pedido

En **Nuevo canje** ves el catálogo en una grilla grande. Cada premio muestra:

| Lo que ves | Qué significa |
|---|---|
| **120 pts** / **Gratis** | Su precio. *Gratis* es un premio de 0 puntos: igual se cobra con QR |
| **Quedan 8** · **Pocos** | Stock disponible |
| **Agotado** | No queda. No se puede agregar |
| **Solo VIP** | Solo lo puede canjear quien está en ese grupo |
| Una etiqueta con un reto | La persona tiene que haber cumplido ese reto para canjearlo |
| Un horario | Todavía no se puede canjear, o ya no |

1. Toca la foto o el nombre del premio, o el **+**, para sumar uno. El **−** quita.
2. Abajo ves el **Total** en puntos. **Limpiar** vacía el pedido.
3. Toca **Cobrar**.

### Paso 2 · Que la persona escanee el QR de cobro

1. La tablet muestra un **QR de cobro**, el detalle del pedido, el total y una **cuenta regresiva de 2 minutos**.
2. Pídele a la persona que lo **escanee con Pasitos** (el botón *Escanear* de su app).
3. En su celular ve **qué se lleva, cuánto cuesta, en qué mesa y cuánto le queda**, y toca **Confirmar canje**.

Mientras el QR está activo, **el stock queda reservado** para esa persona.

### Paso 3 · Confirmado: entregar

1. Tu pantalla cambia a **Confirmado ✓** con el **comprobante en grande** (por ejemplo `C-4821`), el nombre y el código de la persona, y lo que se lleva.
2. **Pídele que te muestre su celular**: tiene que decir **el mismo comprobante**.
3. **Solo entonces, entrega el premio.**
4. Toca **Siguiente** (o espera 10 segundos) y la pantalla vuelve a *Nuevo canje*.

> ⚠️ **Regla de oro: entrega solo si tu propia pantalla dice "Confirmado ✓"** y el comprobante coincide. Una captura de pantalla vieja del celular no sirve para llevarse otro premio.

**Si tu pantalla dice "Pide el carnet":** el premio exige mostrar el carnet. Te muestra el número que escribió la persona y si ya está verificado. Compáralo con su carnet físico antes de entregar.

**Premios de un grupo:** el comprobante dice, por ejemplo, *"Souvenir VIP · 0 puntos · VIP ✓"*.

## 4. Cuando algo no sale como esperabas

| Lo que pasa | Qué ves | Qué haces |
|---|---|---|
| La persona no tiene puntos suficientes | En su celular, el botón está desactivado: *"Te faltan 30 pts"* | **Cancela** el cobro y arma otro pedido que le alcance |
| Le falta cumplir un reto que pide el premio | *"No se pudo confirmar: a la persona le falta cumplir un reto"* | El cobro sigue abierto: cuando lo cumpla, que vuelva a escanear. Si no, **Cancela** |
| Ya canjeó el máximo por persona de ese premio | Su celular le dice cuántos puede canjear | Cancela y quita ese premio |
| Pasaron los 2 minutos | **El cobro venció**, no se descontó nada | Toca **Nuevo canje** y vuelve a cobrar |
| La persona se arrepiente | — | Toca **Cancelar**. El stock se libera y no se descuenta nada |
| El QR ya lo pagó otra persona | En el celular: *"Este cobro ya fue pagado"* | Cada cobro sirve una sola vez. Genera uno nuevo para esta persona |
| Se recargó la página de la tablet durante un cobro | *"El QR solo se ve donde se generó…"* | **Cancela** y cobra de nuevo |
| Sin internet | *"Sin conexión: no se puede cobrar"* | Espera a que vuelva la conexión. **No entregues nada sin "Confirmado ✓"** |
| La persona tocó *Confirmar* dos veces | — | Se cobra una sola vez. No pasa nada |
| La persona no tiene celular o se le apagó | — | Llama a un coorganizador: puede hacer el canje a mano desde el panel |

### Errores que tú no puedes corregir

Si **entregaste otro producto**, **se cobró dos veces** o la persona **no reconoce un canje**:

1. Anota el **comprobante** (`C-…`) de tu **Historial**.
2. Llama a un **coorganizador**. Solo él o el dueño pueden **anular un canje**: devuelve los puntos y el stock.

## 5. Historial de la mesa

Toca **Historial** en *Nuevo canje*. Ves los **Canjes de hoy**, cada uno con:
- su **comprobante** y su estado (*Confirmado*, *Pendiente* o *Cancelado*);
- la hora, el nombre y el código de la persona;
- lo que se llevó y el total en puntos.

Sirve para **resolver reclamos** (*"¿Ya retiré mi polera?"*) y, al final del día, para **contar lo entregado contra lo que queda** en la mesa.

## 6. Avisos durante el evento

- **Stock bajo:** aparece un aviso amarillo arriba de *Nuevo canje* cuando a un premio le queda poco. El organizador también lo ve en su panel.
- **Evento pausado:** nadie puede canjear hasta que el organizador lo reanude. Explícale a la gente que sus puntos están a salvo.
- **Cierre del evento:** a la hora del cierre ya no se puede canjear y los puntos sin usar vencen. Avisa a la gente que canjee antes.

## 7. Buenas prácticas

- **No dejes la tablet sola**: con ella se generan cobros.
- Ten la mesa ordenada para encontrar rápido lo que pide cada persona.
- Mantén la tablet **enchufada**: la pantalla no se apaga sola mientras la app está abierta.
- No saques fotos de la pantalla con nombres de personas.
- Si ves algo raro (alguien que insiste con capturas, una persona que canjea para otras), avisa al coorganizador.
