# Manuales de uso de Pasitos

**Español** · [English](en/README.md)

> **Para quién:** el equipo que trabaja en un evento con Pasitos. Cada rol tiene su propia guía, que se puede leer sola.
> **Última revisión:** 2026-12-31.

## Qué es Pasitos, en un minuto

Pasitos convierte la participación en un evento en **puntos**. La gente gana puntos al escanear los QR de las charlas y los stands, al mandar una foto, responder un cuestionario, conocer a otras personas o cumplir algo que el equipo le reconoce, y los cambia por **premios** en la mesa de canje.

Cada movimiento de puntos queda registrado y, cada pocos minutos, se guarda una huella en la red **Stellar**. Así, al final, el **reporte** del evento se puede verificar: nadie puede cambiar los números después sin que se note.

Los asistentes **no instalan nada ni crean contraseña**: su celular queda vinculado a su entrada y ese navegador es su llave.

## Elige tu guía

| Si en el evento eres… | Lo que haces | Tu guía |
|---|---|---|
| **Organizador** (dueño del evento) | Armas el evento, lo publicas, lo diriges el día y lo cierras | [01 · Organizador](01-organizador.md) |
| **Coorganizador** | Ayudas a armar y operar el evento con casi los mismos permisos que el dueño | [02 · Coorganizador](02-coorganizador.md) |
| **Registrador** | Atiendes la puerta: marcas la llegada, activas celulares y registras a quien llega sin estar inscrito | [03 · Registrador](03-registrador.md) |
| **Operador de mesa** | Cobras los canjes en la mesa y entregas los premios | [04 · Operador de mesa](04-operador-de-mesa.md) |
| **Operador de stand** | Manejas las pantallas con QR de tu stand o sala | [05 · Operador de stand](05-operador-de-stand.md) |

## Qué puede hacer cada rol

| Acción | Organizador | Coorg. | Registrador | Op. de mesa | Op. de stand |
|---|:-:|:-:|:-:|:-:|:-:|
| Configurar el evento, publicarlo, abrirlo y pausarlo | ✅ | ✅ | — | — | — |
| Crear retos, premios, agenda, mapa, lugares, personas invitadas y organizaciones | ✅ | ✅ | — | — | — |
| Invitar al equipo | ✅ | ✅ ¹ | — | — | — |
| Conectar pantallas y mesas | ✅ | ✅ | — | — | — |
| Cargar invitados y enviar invitaciones | ✅ | ✅ | — | — | — |
| Puerta: check-in, QR de asistente, registro en la puerta | ✅ | ✅ | ✅ | — | — |
| Verificar el carnet | ✅ | ✅ | ✅ | — | — |
| Ajustar puntos, dar un reto a mano, anular canjes | ✅ | ✅ | — | — | — |
| Anular retos de una persona, sacarla del evento y volver a admitirla | ✅ | ✅ | — | — | — |
| Revisar fotos de los retos | ✅ | ✅ | ² | ² | ² |
| Cobrar canjes en la mesa | ✅ | ✅ | — | ✅ ³ | — |
| Controlar pantallas (pausar, generar otro QR) | ✅ | ✅ | — | — | ✅ ³ |
| Ver la bitácora y las alertas | ✅ | ✅ | — | — | — |
| Descargar listas para sorteos | ✅ | ✅ | — | — | — |
| Ver el reporte y comprobarlo en Stellar | ✅ | ✅ | — | — | — |
| **Crear eventos y ver el plan** | ✅ | — | — | — | — |
| **Cerrar el evento** | ✅ | — | — | — | — |
| **Compartir el reporte con un enlace público** | ✅ | — | — | — | — |

¹ Un coorganizador no puede invitar ni quitar a otro coorganizador ni al dueño.
² Solo si el organizador te asignó como revisor de un reto con foto, y solo las fotos de ese reto.
³ Solo en las mesas o pantallas que te asignaron.

Hay un rol más, el **Financiador**: entra al panel solo para mirar el reporte. No necesita guía.

## Las aplicaciones

| Aplicación | Dirección | Quién la usa | En qué dispositivo |
|---|---|---|---|
| **Panel del organizador** | `/admin` | Todo el equipo, cada uno ve lo de su rol | Computadora; la *Puerta*, en el celular |
| **Mesa de canje** | `/mesa` | La tablet o el celular de la mesa | Tablet vertical o celular |
| **Pantalla de sala o stand** | `/sala` | La tablet o el monitor que muestra el QR | Tablet horizontal o monitor |
| **App del asistente** | `/app` | Los asistentes | Su celular |

Las tablets de la mesa y de las pantallas **no usan la cuenta de nadie**: se *conectan* una vez con un QR o un enlace que genera el organizador, y quedan asignadas a su mesa o a su lugar.

## Palabras que vas a ver

| Palabra | Qué es |
|---|---|
| **Reto** | Algo que da puntos: escanear un QR, mandar una foto, responder un cuestionario, conectarse con otra persona, completar una ruta o algo que el equipo reconoce a mano |
| **Tope** | Cuántos premios entrega un reto en total. Al llegar al tope, el reto se agota |
| **Premio** | Lo que se canjea con puntos en la mesa. Tiene stock y, a veces, un máximo por persona |
| **Check-in** | Marcar que la persona llegó. **Sin check-in, no gana puntos** |
| **Código de asistente** | Código corto de cada persona en el evento, por ejemplo `A-0231`. Sirve para buscarla |
| **Mi entrada** | El QR personal y el código del asistente. Está arriba en su **Perfil**, en la app |
| **QR de asistente** | QR de un solo uso que genera la puerta para vincular el celular de una persona |
| **QR de registro** | QR con el que la gente crea su propia cuenta del evento, sin estar en la lista |
| **Comprobante** | Código de un canje, por ejemplo `C-4821`. Se muestra igual en la mesa y en el celular |
| **Ruta** | Un reto que se cumple solo cuando la persona completa otros |
| **Organización** | Un sponsor, aliado o quien apoya el evento |
| **Grupo** | Un conjunto de personas, por ejemplo *VIP*, con retos o premios solo para ellas |
| **Bitácora** | El registro de todo lo que hace el equipo. Nadie la puede borrar ni editar |
| **Stellar** | La red pública donde queda la huella de los movimientos, para poder verificar el reporte |

## Reglas que valen para todos

- **Nadie puede darse puntos a sí mismo**, aunque también participe como asistente.
- **Todo lo que haces queda en la bitácora**, con tu nombre y la hora.
- **Los puntos los confirma siempre el servidor.** Si una pantalla dice una cosa y el celular otra, manda lo que dice el servidor (la pantalla de la mesa, el panel).
- **Cuida los datos de las personas:** no saques fotos de las pantallas con nombres, no pases listas por WhatsApp, no compartas los enlaces personales.
- **Con el evento cerrado, todo queda en solo lectura.** Ya no se ganan ni se canjean puntos.
