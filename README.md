<p align="center">
  <img src="assets/brand/pasitos-logo.png" alt="Logo de Pasitos" width="320">
</p>

<h1 align="center">Pasitos</h1>

<p align="center">
  <strong>Cada paso cuenta.</strong><br>
  Puntos por quedarse, reportes que se pueden comprobar.
</p>

<p align="center">
  <strong>Español</strong> · <a href="README.en.md">English</a>
</p>

<p align="center">
  <img alt="Estado" src="https://img.shields.io/badge/estado-pilotos%20completados-F59E0B">
  <img alt="Red" src="https://img.shields.io/badge/red-Stellar%20testnet-0B0F19">
  <img alt="Idioma" src="https://img.shields.io/badge/docs-espa%C3%B1ol-EA580C">
  <img alt="Licencia" src="https://img.shields.io/badge/licencia-Apache%202.0-blue">
</p>

---

## ¿Qué es Pasitos?

Pasitos es una **web para el celular** que convierte la participación en un evento en **puntos**. Los asistentes ganan puntos por ir a las charlas, quedarse hasta el cierre o visitar stands, y los canjean por café, meriendas o merch.

Al terminar, el organizador recibe un **reporte que cualquiera puede comprobar**, para mostrarles a sus sponsors y financiadores qué logró su apoyo.

> **En una frase:** a los asistentes les damos un motivo para quedarse y a los sponsors, pruebas de lo que lograron.

**Contenido:** [El problema](#el-problema) · [Cómo lo resuelve](#cómo-lo-resuelve-pasitos) · [Tipos de reto](#tipos-de-reto) · [Los flujos](#los-flujos-principales) · [Por qué Stellar](#por-qué-blockchain-y-por-qué-stellar) · [Manuales de uso](#manuales-de-uso) · [Documentación](#documentación) · [Desarrollo](#desarrollo) · [Límites actuales](#límites-actuales)

---

## El problema

Quien ha organizado un evento lo conoce bien:

| | Lo que pasa hoy |
|---|---|
| 🚪 **La gente se va temprano** | Después del almuerzo las salas se vacían y las charlas del cierre quedan con pocas personas. |
| 🎁 **El merch se reparte mal** | Se lo llevan los primeros que llegan a la mesa, no los que más participaron. |
| 📸 **El sponsor solo recibe fotos** | El organizador no puede demostrar qué logró el aporte del sponsor. Manda fotos y un informe que hay que creerle. |

Y del lado de quien pone el dinero (una empresa, una fundación, una universidad, un ecosistema como Stellar), la cuenta es simple: **aporta, pero no sabe qué consiguió**, y muchas veces tiene que reportarlo a su directorio o a sus donantes.

> **Quien financia un evento no puede comprobar qué logró su aporte, y quien lo organiza no tiene cómo demostrarlo, aunque haya hecho un buen trabajo.**

---

## Cómo lo resuelve Pasitos

<table>
<tr>
<td width="25%" align="center"><h3>1 · Entra</h3>El asistente abre el link de su invitación o escanea el QR del evento. <b>No instala nada.</b></td>
<td width="25%" align="center"><h3>2 · Participa</h3>Cumple <b>retos</b>: ir a una charla, visitar un stand, quedarse al cierre, responder la encuesta.</td>
<td width="25%" align="center"><h3>3 · Canjea</h3>Cambia sus puntos por café, meriendas o merch en la <b>mesa de canje</b> del evento.</td>
<td width="25%" align="center"><h3>4 · Comprueba</h3>El organizador comparte un <b>reporte público</b> que el sponsor puede verificar por sí mismo.</td>
</tr>
</table>

Hay tres reglas que no cambian nunca:

- ✅ **Los puntos solo valen dentro del evento.** No se pueden transferir a otras personas ni sacar del evento.
- ✅ **Los puntos vencen al cierre y nunca se convierten en dinero.** Así hay menos motivos para hacer trampa.
- ✅ **No hay datos personales en la blockchain.** Ahí solo queda una huella de los números.

### Tipos de reto

| Reto | Cómo se cumple |
|---|---|
| **Con QR** | Se escanea el código de la pantalla del stand o la sala. Puede cambiar cada pocos segundos, servir una sola vez, aparecer cuando el equipo lo muestra o valer para los primeros en llegar |
| **Con foto** | Se manda una foto y el equipo la revisa |
| **Cuestionario** | Se responde en la app: una palabra clave, preguntas o una encuesta. Puede pedir escanear antes el QR del lugar |
| **Conexión** | Dos asistentes se escanean y se aceptan |
| **Persona** | Se encuentra a una speaker o a un mentor y se escanea su entrada |
| **Ruta** | Se completan varios retos, en cualquier orden o en uno fijo. Algunos pueden estar ocultos, como en una búsqueda del tesoro |
| **Otorgado** | El equipo lo da a mano |

---

## ¿Quiénes lo usan?

| | Persona | Qué usa | Qué gana |
|---|---|---|---|
| 🙋 | **Asistente** | Su celular | Un motivo para participar y merch que se gana participando, no llegando primero |
| 🧑‍💼 | **Organizador** | Un panel en la computadora | Más gente hasta el cierre, asistencia en vivo y un reporte listo para los sponsors |
| 🏢 | **Sponsor o financiador** | Un reporte web | Datos que puede comprobar él mismo, no solo fotos |
| 🏪 | **Mesa de canje o stand** | Un celular o una tablet | Cobrar en puntos en segundos y saber cuánta gente pasó |

---

## Los flujos principales

### Ganar puntos con un QR

Cada sala o stand muestra en una tablet un **código QR que cambia cada pocos segundos**, o que sirve una sola vez. Por eso no sirve sacarle una foto y mandarla por WhatsApp.

```mermaid
sequenceDiagram
    actor A as Asistente
    participant S as Tablet de la sala
    participant P as Pasitos
    participant R as Red Stellar
    S->>S: Muestra un QR firmado que cambia solo
    A->>S: Escanea el QR con su celular
    A->>P: "Estuve en esta charla"
    P->>P: Verifica y lo anota en el libro del evento
    P-->>A: ¡+20 puntos! (en menos de 1 segundo)
    P-->>S: Asistencia +1
    P->>R: Cada 5 minutos, sella una huella del libro
    R-->>P: Sello registrado: si un número cambia, se nota
```

Algunos retos no necesitan QR: por ejemplo, la encuesta se responde dentro de la app.

### Canjear puntos

```mermaid
sequenceDiagram
    actor A as Asistente
    actor M as Mesa de canje
    participant P as Pasitos
    M->>P: Nuevo canje: café, 30 puntos
    P-->>M: Muestra un QR de cobro (como un pago con QR)
    A->>M: Escanea el QR
    A->>P: Confirma el canje
    P-->>A: Canje hecho, quedan 50 puntos · comprobante C-4821
    P-->>M: Canje confirmado · C-4821, entrega el café
```

### El evento de punta a punta

```mermaid
flowchart LR
    O1["🛠️ El organizador<br/>crea el evento,<br/>los retos y el catálogo"] --> E["🎟️ Día del evento<br/>los asistentes ganan<br/>y canjean puntos"]
    E --> C["🔒 Cierre<br/>los puntos vencen"]
    C --> R["📊 Reporte público<br/>sellado en Stellar"]
    R --> S["🏢 El sponsor<br/>lo comprueba<br/>por sí mismo"]
```

---

## ¿Por qué blockchain y por qué Stellar?

No usamos blockchain por moda: es lo que hace que el reporte sea creíble. Pasitos lleva un **libro de movimientos** y cada 5 minutos **sella en Stellar una huella** de lo nuevo, como un notario que pone su sello en cada página.

| | |
|---|---|
| 🔍 **Nadie puede cambiar los números sin que se note** | Si alguien cambiara un movimiento después, su huella dejaría de coincidir con la sellada en Stellar. El sponsor comprueba con un botón que su reporte es, completo, el mismo que se selló al cerrar. |
| 🔒 **La red hace cumplir los topes** | El contrato rechaza cualquier sello que entregue más premios de los previstos para un reto. |
| ⚡ **Rápido y casi gratis** | El asistente recibe sus puntos al instante, y sellar un evento completo cuesta unos centavos, sea de 50 o de 5 000 personas. |
| 🌱 **Onboarding a Stellar, cuando se pide** | Con el plan Programa, un ecosistema puede sumar un módulo para que los asistentes creen su wallet y hagan sus primeras transacciones (después de la v1). |

### Qué revisa *Comprobar en Stellar*

El botón corre en el navegador de quien mira el reporte y lee el contrato directo de la red. Revisa que:

1. el contrato esté cerrado y su código sea uno de los publicados;
2. los datos den las huellas selladas, con todos los sellos en orden;
3. cada sello sea el que recibió Stellar en su transacción;
4. los QR los hayan firmado las pantallas del evento;
5. se hayan respetado los topes y las veces por persona;
6. los números del reporte salgan de esos datos;
7. los retos y el reporte completo sean los que se sellaron al cerrar.

El programa abierto [`pasitos-verificar`](tools/pasitos-verificar/README.md) hace lo mismo desde tu computadora, sin usar nuestra página.

**Qué no prueba:** que cada dato fuera honesto antes de sellarse. Los QR firmados, el check-in y los topes están para dificultar la trampa.

¿Nunca usaste blockchain? Lee [Blockchain explicado fácil](docs/01-producto/04-blockchain-explicado-facil.md).

---

## Modelo de negocio

**Gratis para las comunidades → pagan los financiadores que necesitan reportar → las ferias pagan por uso.**

| Plan | Para quién | Qué incluye |
|---|---|---|
| **Comunidad** | Meetups, GDG y comunidades aprobadas | **Gratis.** 1 evento por mes, de hasta 24 horas y 300 asistentes. App, retos, puntos, canje y reporte simple verificable. Incluye un desbloqueo del reporte completo. Se pide [en el sitio](https://pasitos.com.bo/comunidad) |
| **Programa** | Ecosistemas, fundaciones y empresas que financian eventos | Pago. 1 evento por mes, de hasta 5 días y 500 asistentes. Reporte completo, reporte para cada sponsor y comparación entre eventos |
| **Feria** | Ferias y eventos con venta | Pagos en dólares digitales en los stands y reembolso del saldo que sobra (después de la v1) |

Los límites se pueden ajustar para cada cliente. **Nunca se frena a nadie en la puerta** por pasar el límite de asistentes. Por ahora los pagos se registran a mano: todavía no hay pago en línea.

---

## Estado del proyecto

| Etapa | Qué | Estado |
|---|---|---|
| Hackathon Stellar Elite Bolivia (octubre de 2026) | MVP en testnet, pitch y video de demo | ✅ Hecho |
| Primeros pilotos (21 de noviembre al 12 de diciembre de 2026) | Tres eventos reales en Bolivia: Expo Fitness, INJ3CTCON y CriptoConferencia | ✅ Hecho |
| Stellar Hacks: Full Orbit (14 de diciembre de 2026 al 1 de enero de 2027) | Retos nuevos, reporte que se comprueba con un botón, versión 2 del contrato, y planes y suscripciones. Todo lo hecho está [después del commit `34603ab`](https://github.com/DAVV422/pasitos/compare/34603ab...main) | ✅ Hecho |
| Próximos 3 meses | Primeros eventos oficiales con un plan pago. Ya conversamos con organizadores y buscamos entrar a los eventos y ferias de los pabellones de la Expocruz, donde ya funcionaron Expo Fitness y CriptoConferencia | 🔄 En curso |
| Próximos 6 meses | Más eventos y ferias con plan pago, y postulación al Stellar Community Fund | ⏳ Pendiente |

El camino completo está en el [Roadmap](docs/01-producto/06-roadmap.md).

### Límites actuales

- Funciona solo en la red de pruebas de Stellar (testnet).
- En el sitio publicado, el botón compara los **totales** del reporte. La revisión movimiento por movimiento ya está hecha, pero sigue apagada ahí hasta terminar la revisión legal de publicar los datos sellados. En tu computadora la puedes probar: [Comprobar un reporte](#comprobar-un-reporte).
- Los primeros pilotos usaron la versión 1 del contrato: selló los ingresos, los retos y los puntos, pero no el reporte completo.
- Los retos nuevos y la versión 2 del contrato tienen pruebas automáticas, pero todavía no se usaron en un evento real.

---

## Manuales de uso

Guías paso a paso para quienes trabajan en un evento. Cada una se puede leer sola.

| Guía | Para quién | En inglés |
|---|---|---|
| [Empieza aquí](docs/manual-uso/README.md) | Qué guía te toca, permisos y palabras clave | [Start here](docs/manual-uso/en/README.md) |
| [Organizador](docs/manual-uso/01-organizador.md) | Quien arma, publica, dirige y cierra el evento | [Organizer](docs/manual-uso/en/01-organizer.md) |
| [Coorganizador](docs/manual-uso/02-coorganizador.md) | Quien ayuda al dueño y resuelve problemas el día del evento | [Co-organizer](docs/manual-uso/en/02-co-organizer.md) |
| [Registrador](docs/manual-uso/03-registrador.md) | Quien atiende la puerta | [Door staff](docs/manual-uso/en/03-door-staff.md) |
| [Operador de mesa](docs/manual-uso/04-operador-de-mesa.md) | Quien cobra los puntos y entrega los premios | [Redemption desk](docs/manual-uso/en/04-redemption-desk.md) |
| [Operador de stand](docs/manual-uso/05-operador-de-stand.md) | Quien maneja la pantalla de un stand o una sala | [Booth operator](docs/manual-uso/en/05-booth-operator.md) |

---

## Diseño

- **Mockups:** [nivel 1](docs/06-diseno/mockups/nivel-1.html) (las 11 pantallas esenciales) y [nivel 2](docs/06-diseno/mockups/nivel-2.html) (estados, errores, gestión del evento y sitio público), en tema oscuro y claro. Para verlos, descarga los archivos y ábrelos en el navegador.
- **Pensado para todos:** botones grandes, una sola acción principal por pantalla, textos claros y pocas animaciones. En los eventos también hay personas mayores.
- **Reglas de diseño:** [Design system](docs/06-diseno/02-design-system.md) · [Inventario de vistas](docs/06-diseno/05-inventario-de-vistas.md) · [Marca](docs/06-diseno/01-marca.md)

---

## Documentación

La documentación está en español, en [docs/](docs/README.md). El README y los manuales de uso también están en inglés. Por dónde empezar:

| Si eres… | Empieza por |
|---|---|
| **Nuevo en el equipo** | [Visión](docs/01-producto/01-vision.md) → [Cómo funciona](docs/01-producto/02-como-funciona.md) → [Flujos de la v1](docs/01-producto/07-flujos-v1.md) → [Decisiones](docs/decisiones.md) |
| **Desarrollador** | [Flujos de la v1](docs/01-producto/07-flujos-v1.md) → [Arquitectura](docs/04-tecnico/01-arquitectura.md) → [Libro y anclaje](docs/04-tecnico/07-libro-y-anclaje.md) → [Reglas de desarrollo](docs/09-desarrollo/README.md) |
| **Diseñador** | [UX y pantallas](docs/06-diseno/03-ux-y-pantallas.md) → [Design system](docs/06-diseno/02-design-system.md) |

¿Una palabra que no conoces? Está en el [Glosario](docs/glosario.md).

### Estructura del repositorio

```
apps/
├── app/                 Angular · app del asistente (/app)
├── sala/                Angular · pantalla de sala o stand (/sala)
├── mesa/                Angular · mesa de canje (/mesa)
├── admin/               Angular · panel del organizador y Puerta (/admin)
├── plataforma/          Angular · consola de plataforma (/plataforma)
├── sitio/               Angular SSR · sitio público (/)
├── api/                 NestJS + Fastify · API (/api/v1)
└── trabajador/          NestJS · colas y tareas programadas
libs/
├── dominio/             Errores, tipos y esquemas compartidos
├── libro/               Libro de movimientos: solo se agregan filas
├── firmas/              Firmas, QR y Merkle
├── stellar/             Cliente de Stellar RPC
├── verificacion/        Comprobación de un reporte contra Stellar, en el navegador y en Node
├── db/                  Esquema, migraciones, RLS y semillas
├── ui/                  Design system (tokens y componentes px-…)
├── panel/               Piezas comunes del panel y la consola
├── web-core/            Interceptores y errores de las apps web
├── correos/             Plantillas y envío de correos
├── imagenes/            Procesamiento de imágenes
└── testing/             Utilidades de test
contracts/evento/        Rust · contrato Soroban
e2e/                     Playwright · pruebas de punta a punta
infra/                   Compose de desarrollo y arranque de PostgreSQL
tools/                   pasitos-verificar, servidor local y control de peso
assets/brand/            Logo y recursos de marca
docs/
├── 01-producto/         Visión, cómo funciona, casos de uso, roadmap
├── 04-tecnico/          Arquitectura, libro y anclaje, rendimiento, stack, costos
├── 05-seguridad-legal/  Términos y privacidad
├── 06-diseno/           Marca, design system, pantallas y mockups
├── manual-uso/          Manuales de uso por rol, en español e inglés
├── 09-desarrollo/       Reglas de desarrollo: nomenclatura, backend, frontend, errores del API
├── decisiones.md        Registro de decisiones
└── glosario.md          Términos explicados
```

---

## Desarrollo

### Requisitos

| Herramienta | Versión |
|---|---|
| Node.js | **24.15 o superior** (ver `.node-version`). Angular 22 no compila el sitio con versiones anteriores |
| pnpm | 10 |
| Docker | Para PostgreSQL y los tests de la base |
| Rust | Estable, para el contrato |
| Stellar CLI | 25.2 o superior, solo para compilar el contrato a WASM |

### Primeros pasos

```bash
pnpm install
git config core.hooksPath .githooks   # revisa secretos y el formato de los commits
cp .env.example .env                  # valores de desarrollo
pnpm db:levantar                      # PostgreSQL 17 en el puerto 55432
pnpm db:migrar                        # crea las tablas y el aislamiento por organización
pnpm semilla minima                   # organización y evento de prueba
pnpm semilla produccion-demo          # organización demo con sus dos eventos
```

### Preparar Stellar testnet y la cuenta demo

Se corre **una sola vez**, en Bash o en PowerShell. Crea una cuenta descartable de testnet, la fondea con Friendbot y agrega al `.env` lo que necesitan el API y el trabajador. No hace falta Stellar CLI.

```bash
node -e "const fs=require('fs'),{Keypair}=require('@stellar/stellar-sdk');const o=Keypair.random(),a=Keypair.random();fs.mkdirSync('.stellar',{recursive:true});fs.writeFileSync('.stellar/operator.key',o.secret());fs.appendFileSync('.env',['','LLAVE_CIFRADO_DATOS='+require('crypto').randomBytes(32).toString('base64'),'DEMO_DUENOS=judge@example.com','SEGUNDO_FACTOR_ORGANIZACIONES=apagado','STELLAR_RED=testnet','STELLAR_RPC_URL=https://soroban-testnet.stellar.org','STELLAR_WASM_HASH=16dc55bc0ab848bf63cadc851b2cc76f15a78249845578db87c67b012418a7de','STELLAR_OPERADOR_LLAVE_ARCHIVO=.stellar/operator.key','STELLAR_ADMIN_DIRECCION='+a.publicKey(),'LOTES_PUBLICOS=si',''].join('\n'));fetch('https://friendbot.stellar.org/?addr='+o.publicKey()).then(r=>console.log('Friendbot:',r.status))"
```

Tiene que decir `Friendbot: 200`. La llave queda en `.stellar/`, que Git ignora. Después, vuelve a correr `pnpm semilla produccion-demo` para que `judge@example.com` sea dueño de la organización demo.

### Levantar todo

Compila las apps (unos 5 minutos la primera vez):

```bash
pnpm exec nx run-many -t build -p api trabajador sitio app admin sala mesa plataforma
```

Arranca cada servicio en su propia terminal, desde la raíz. `pnpm local` solo une las rutas: **sin los otros tres, no funciona**.

```bash
node --env-file=.env dist/apps/api/main.js          # API
node --env-file=.env dist/apps/trabajador/main.js   # correos y Stellar
node dist/apps/sitio/server/server.mjs              # sitio público
pnpm local                                          # todo junto en http://localhost:8080
```

Cuando el API diga `API escuchando`:

1. Abre http://localhost:8080/admin/, toca **Olvidé mi contraseña** y escribe `judge@example.com`.
2. Abre el correo en http://localhost:8025 (llega en cerca de un minuto) y crea la contraseña.
3. Entra al evento **Demo · En vivo** y crea un reto en **Retos** → **Nuevo reto**. Actívalo con **Activar ahora**: los retos nacen desactivados.
4. Toca **Publicar**. El trabajador crea el contrato en testnet.
5. Toca **Abrir ahora**. Si dice que todavía no está en Stellar, espera un momento y prueba de nuevo.

### Probar el sellado sin levantar las apps

Con la base y la cuenta de testnet listas:

```bash
pnpm semilla:movimientos                                        # 50 asistentes de prueba; imprime el nombre del evento
pnpm stellar:trabajo deploy-contrato --evento EVENTO --directo  # crea el contrato
pnpm stellar:trabajo anchor-lote --evento EVENTO --directo      # sella los movimientos
pnpm stellar:verificar --evento EVENTO                          # recalcula y compara: "Todo coincide"
```

### Comprobar un reporte

Con el evento de prueba de la sección anterior y los servicios de [Levantar todo](#levantar-todo) andando:

1. En el panel, abre el evento **Prueba de anclaje…**, ve a **Cerrar** → **Cerrar el evento**, escribe `CERRAR` y confirma. El trabajador sella el cierre en testnet en cerca de un minuto.
2. En **Cerrar** → **Reporte**, toca **Crear el enlace público** y confirma con **Compartir**.
3. Abre el enlace y toca **Comprobar en Stellar**.
4. Compruébalo también sin la página, y guarda una copia de los datos:

```bash
pnpm pasitos-verificar ENLACE --guardar tmp/copia
```

5. Cambia un número de la copia y vuelve a comprobarla. Tiene que decir `NO COINCIDE`:

```bash
node -e "const fs=require('fs'),f='tmp/copia/lote-001.json',j=JSON.parse(fs.readFileSync(f));j.conteos[0][1]++;fs.writeFileSync(f,JSON.stringify(j))"
pnpm pasitos-verificar --carpeta tmp/copia
```

Si dice que los datos sellados todavía no están publicados, espera un momento: el trabajador está cerrando el contrato. El paso 5 de la comprobación sale con `–` porque los asistentes de prueba no pasaron por la puerta: el evento tiene menos de 30 check-ins, y con tan poca gente no se publica el detalle.

### Comandos

| Comando | Qué hace |
|---|---|
| `nx serve api` · `nx serve app` | Servidor de desarrollo de un proyecto |
| `pnpm local` | Une las rutas de producción en http://localhost:8080 (`/`, `/app/`, `/admin/`, `/api/v1/…`). Necesita el build y los servicios de [Levantar todo](#levantar-todo) |
| `cargo test` (en `contracts/`) | Pruebas del contrato |
| `pnpm pasitos-verificar <enlace>` | Comprueba un reporte compartido contra Stellar. No necesita `.env` ni base de datos |
| `pnpm test` | Tests unitarios y de integración (los de la base levantan PostgreSQL con Docker) |
| `pnpm e2e` | Pruebas de punta a punta con Playwright (Android, iPhone y escritorio) |
| `pnpm visual` | Compara las pantallas principales con sus capturas de referencia. Necesita Docker y el build de app, sala, mesa y admin |
| `pnpm visual:actualizar` | Cambia las capturas de referencia (`e2e/visual/referencias`) cuando el cambio es a propósito: revísalas antes de subirlas |
| `pnpm peso` | Peso comprimido de la carga inicial de cada app |
| `pnpm verificar` | Todo lo que revisa el CI, antes de abrir un PR |

Reglas para programar: [AGENTS.md](AGENTS.md) y [docs/09-desarrollo/](docs/09-desarrollo/README.md).

---

## Licencia

El código y la documentación de este repositorio se publican bajo la licencia [Apache 2.0](LICENSE).

---

<p align="center"><strong>Pasitos</strong> · Cada paso cuenta.</p>
