<p align="center">
  <img src="assets/brand/pasitos-logo.png" alt="Pasitos logo" width="320">
</p>

<h1 align="center">Pasitos</h1>

<p align="center">
  <strong>Every step counts.</strong><br>
  Points that keep people involved at your event, and reports anyone can check on Stellar.
</p>

<p align="center">
  <a href="README.md">Español</a> · <strong>English</strong>
</p>

---

## What is Pasitos?

Pasitos ("little steps" in Spanish) is a **mobile web app** that turns taking part in an event into **points**. Attendees earn points by going to talks, visiting booths and meeting people, and redeem them for coffee, snacks or merch.

When the event ends, the organizer gets a **report sealed on Stellar** to show sponsors and funders what their support achieved.

The app and most of the technical documentation are in Spanish, because our first users are communities in Bolivia.

- **Live site:** https://pasitos.com.bo
- **Network:** Stellar testnet
- **Status:** used at three real events in Bolivia between November 21 and December 12, 2026

**Contents:** [The problem](#the-problem) · [Who it is for](#who-it-is-for) · [How it works](#how-it-works) · [Challenges](#types-of-challenge) · [How it uses Stellar](#how-it-uses-stellar) · [How to run](#how-to-run) · [User guides](#user-guides) · [Tests](#tests) · [Project structure](#project-structure) · [Built during the hackathon](#built-during-stellar-hacks-full-orbit) · [Current limits](#current-limits)

## The problem

- **People leave early.** After lunch the rooms empty out, and the closing talks have only a handful of people.
- **Merch goes to the wrong people.** It goes to whoever reaches the table first, not to those who took part the most.
- **Sponsors have to trust the report.** The organizer sends photos and numbers that nobody outside can check.

## Who it is for

| Who | What they use | What they get |
|---|---|---|
| **Attendees** | Their phone, with nothing to install | A reason to take part, and rewards they earn |
| **Organizers** | A web panel | Live attendance and a report ready for sponsors |
| **Sponsors and funders** | A web report | Numbers they can check themselves, not just photos |
| **Booths and redemption desks** | A phone or tablet | QR codes, and charging points in seconds |

## How it works

1. **Join.** Attendees open an invitation link or scan a QR code. They don't need a wallet.
2. **Take part.** They complete challenges: scan a QR code at a booth, answer a quiz, finish a route or meet someone new.
3. **Redeem.** They exchange points for rewards.
4. **Check.** The organizer closes the event and shares a report. Anyone with the link can press **Comprobar en Stellar** (check on Stellar).

Points only work inside the event. They can't be transferred, they expire when the event closes and they never turn into money.

### Types of challenge

| Challenge | How it is completed |
|---|---|
| **QR code** | Scan the code on a booth or room screen. It can change every few seconds, work only once, appear only when staff show it, or stop after the first people arrive |
| **Photo** | Send a photo, which the team reviews |
| **Quiz, keyword or survey** | Answer in the app. It can require scanning the room's code first |
| **Connection** | Two attendees scan and accept each other |
| **Person** | Find a specific speaker or mentor and scan their pass |
| **Route** | Complete a set of other challenges, in any order or in a fixed one. Some can stay hidden, like a treasure hunt |
| **Awarded** | The team grants it by hand |

## How it uses Stellar

Points are recorded in an append-only ledger in PostgreSQL, so attendees get them right away. Stellar keeps the evidence that nobody rewrote that ledger later.

```mermaid
flowchart LR
    A["Attendee scans<br/>a signed QR code"] --> L["Append-only ledger<br/>(PostgreSQL)"]
    L -->|"every few minutes:<br/>one Merkle root"| C["Event contract<br/>(Soroban)"]
    L -->|"at closing: totals and<br/>report fingerprint"| C
    C --> V["Sponsor's browser<br/>checks the report"]
    L -->|"sealed records,<br/>without names"| V
```

Each event has its own **Soroban contract** ([source](contracts/evento/src/lib.rs)):

| Function | What it does |
|---|---|
| `__constructor`, `add_retos`, `raise_tope` | Register the challenges and their caps. A cap can go up, never down |
| `add_pantallas` | Registers the public keys of the screens that sign the QR codes |
| `set_ficha` | Seals what each challenge is and which organization it belongs to |
| `anchor` | Seals a batch of records. Rejects it if it is out of order, breaks the chain or exceeds a cap |
| `close` | Stores the final totals and the fingerprint of the reports. Rejects participation totals that don't match the sealed batches |

The contract has no upgrade function, so its rules can't change during an event.

### What the report check does

The **Comprobar en Stellar** button runs in the visitor's browser and reads the contract directly from the network. It answers:

1. Is the contract closed, and is its code one we published?
2. Do the records give the sealed fingerprints, with every batch in order up to the last one?
3. Is each batch the one Stellar received in its transaction?
4. Were the QR codes signed by the event's own screens?
5. Were the challenge caps and per-person limits respected?
6. Do the report's numbers come from those records?
7. Are the challenges, and the whole report, the same ones sealed at closing?

The open program [`pasitos-verificar`](tools/pasitos-verificar/README.md) runs the same checks from your computer, without using our page.

**What this proves:** sealed records can't be changed without detection. **What it does not prove:** that every record was honest when it was created. Signed QR codes, check-in and caps are there to make cheating harder.

**Privacy:** no names or emails go on-chain, only fingerprints and totals. For events with fewer than 30 people, only totals and fingerprints are published, because a timestamp could be enough to recognize someone.

---

## How to run

Choose the option that fits the time you have:

| Option | What you see | You need |
|---|---|---|
| **A. Contract tests** | The contract's rules | Rust |
| **B. Stellar demo** | Sample activity sealed on testnet and checked | Node.js, pnpm and Docker |
| **C. Full app** | Every app running on your computer | The same as B |
| **D. Check a report, then tamper with it** | The verify button, and an altered number being caught | B and C first |

**Versions:** Node.js 24.15 or later, pnpm 10, Docker running and stable Rust (only for option A). You don't need the Stellar CLI.

### A. Contract tests

```bash
cd contracts
cargo test
```

### B. Stellar demo

**1. Install and create your settings** (from the root of the repository):

```bash
pnpm install
cp .env.example .env
```

**2. Create a testnet account.** This command creates a throwaway account, funds it with Friendbot and adds the demo settings to `.env`. It works in Bash and PowerShell. Run it only once.

```bash
node -e "const fs=require('fs'),{Keypair}=require('@stellar/stellar-sdk');const o=Keypair.random(),a=Keypair.random();fs.mkdirSync('.stellar',{recursive:true});fs.writeFileSync('.stellar/operator.key',o.secret());fs.appendFileSync('.env',['','LLAVE_CIFRADO_DATOS='+require('crypto').randomBytes(32).toString('base64'),'DEMO_DUENOS=judge@example.com','SEGUNDO_FACTOR_ORGANIZACIONES=apagado','STELLAR_RED=testnet','STELLAR_RPC_URL=https://soroban-testnet.stellar.org','STELLAR_WASM_HASH=16dc55bc0ab848bf63cadc851b2cc76f15a78249845578db87c67b012418a7de','STELLAR_OPERADOR_LLAVE_ARCHIVO=.stellar/operator.key','STELLAR_ADMIN_DIRECCION='+a.publicKey(),'LOTES_PUBLICOS=si',''].join('\n'));fetch('https://friendbot.stellar.org/?addr='+o.publicKey()).then(r=>console.log('Friendbot:',r.status))"
```

It should print `Friendbot: 200`. The key is saved in `.stellar/`, which Git ignores.

**3. Start the database and create sample activity:**

```bash
pnpm db:levantar
pnpm db:migrar
pnpm semilla:movimientos
```

The last command simulates 50 attendees and prints the event's name, such as `prueba-anclaje-20261228152946-9cad58`. Some claims are rejected on purpose, because they go over a limit.

**4. Deploy, seal and check.** Replace `EVENT` with that name:

```bash
pnpm stellar:trabajo deploy-contrato --evento EVENT --directo
pnpm stellar:trabajo anchor-lote --evento EVENT --directo
pnpm stellar:verificar --evento EVENT
```

- The first command prints the contract ID. You can look it up on [stellar.expert](https://stellar.expert/explorer/testnet).
- The last one recomputes every fingerprint from the records and compares it with the contract. `Todo coincide` means "everything matches".

### C. Full app

Complete steps 1 to 3 of option B first. Then load the demo organization and build the apps, which can take about 5 minutes:

```bash
pnpm semilla produccion-demo
pnpm exec nx run-many -t build -p api trabajador sitio app admin sala mesa plataforma
```

Start each service in its own terminal, from the root of the repository:

```bash
node --env-file=.env dist/apps/api/main.js          # API
node --env-file=.env dist/apps/trabajador/main.js   # worker: emails and Stellar
node dist/apps/sitio/server/server.mjs              # public site
pnpm local                                          # everything together on port 8080
```

Wait until the API prints `API escuchando`, then:

1. **Ask for a password.** Open http://localhost:8080/admin/, choose **Olvidé mi contraseña** (forgot password) and enter `judge@example.com`.
2. **Open the email.** It arrives in about a minute at http://localhost:8025, a local inbox. No email leaves your computer.
3. **Sign in** with your new password and open the event **Demo · En vivo**.
4. **Add a challenge** in **Retos** → **Nuevo reto**, and turn it on with **Activar ahora**. New challenges start turned off.
5. **Publish the event** with **Publicar**. The worker deploys its contract on testnet, usually in under a minute.
6. **Open the event** with **Abrir ahora**. If it says the event isn't on Stellar yet, wait a moment and try again.

| Address | App |
|---|---|
| http://localhost:8080 | Public site |
| http://localhost:8080/app/ | Attendee app |
| http://localhost:8080/admin/ | Organizer panel |
| http://localhost:8080/sala/ | Room or booth screen, with the QR code |
| http://localhost:8080/mesa/ | Redemption desk |

To stop the database, run `pnpm db:bajar`.

### D. Check a report, then tamper with it

This uses the 50-person sample event from option B, whose name starts with **Prueba de anclaje**, and the four services from option C.

1. **Close the event.** In the panel, open it, go to **Cerrar** → **Cerrar el evento**, type `CERRAR` and confirm. The worker seals the last batch, the totals and the report on testnet in about a minute.
2. **Share the report.** Go to **Cerrar** → **Reporte** and choose **Crear el enlace público** (create the public link). Confirm with **Compartir** (share).
3. **Check it in the browser.** Open the link and press **Comprobar en Stellar**. Your browser compares every number with the contract.
4. **Check it without our page.** Replace `LINK` with the report's link:

```bash
pnpm pasitos-verificar LINK --guardar tmp/copia
```

5. **Change a number.** This adds one fake participation to the saved copy, then checks it again:

```bash
node -e "const fs=require('fs'),f='tmp/copia/lote-001.json',j=JSON.parse(fs.readFileSync(f));j.conteos[0][1]++;fs.writeFileSync(f,JSON.stringify(j))"
pnpm pasitos-verificar --carpeta tmp/copia
```

The result changes from `Los totales y los sellos coinciden con Stellar` (totals and seals match) to `NO COINCIDE` (does not match), and names the altered batch and challenge.

Step 5 of the check shows `–` because the sample attendees never went through the door, so the event has fewer than 30 check-ins and the detail stays private. That is expected.

If it says the sealed data is not published yet, wait a moment: the worker is still closing the contract.

### If something fails

- **`No responde http://127.0.0.1:3000`:** the API is still starting. Wait a few seconds and reload.
- **A port is already in use:** the project uses 3000, 4000, 8080, 55432, 1025 and 8025.
- **Friendbot does not return 200:** testnet may be busy. Restore `.env` with `cp .env.example .env` and run step 2 again.

---

## User guides

Step-by-step guides for everyone who works at an event. Button names appear in Spanish, as in the app, with their translation.

| Guide | For |
|---|---|
| [Start here](docs/manual-uso/en/README.md) | Which guide you need, permissions and key terms |
| [Organizer](docs/manual-uso/en/01-organizer.md) | Setting up, publishing, running and closing an event |
| [Co-organizer](docs/manual-uso/en/02-co-organizer.md) | Helping the owner and solving problems on the day |
| [Door staff](docs/manual-uso/en/03-door-staff.md) | Check-in, linking phones and on-site registration |
| [Redemption desk](docs/manual-uso/en/04-redemption-desk.md) | Charging points and handing out rewards |
| [Booth operator](docs/manual-uso/en/05-booth-operator.md) | Running a booth or room screen |

They are also available [in Spanish](docs/manual-uso/README.md).

---

## Tests

| Command | What it checks |
|---|---|
| `cargo test` (in `contracts/`) | The Soroban contract, including property tests |
| `pnpm exec nx test firmas` | Signatures, Merkle roots and inclusion proofs |
| `pnpm exec nx test verificacion` | The report check |
| `pnpm test` | All unit and integration tests. Needs Docker |
| `pnpm e2e` | Full flows in the browser with Playwright. Needs the build and the database |

## Project structure

```
apps/
├── app/          Angular · attendee app
├── sala/         Angular · room and booth screens
├── mesa/         Angular · redemption desk
├── admin/        Angular · organizer panel
├── plataforma/   Angular · Pasitos admin console
├── sitio/        Angular SSR · public site and reports
├── api/          NestJS + Fastify · API
└── trabajador/   NestJS · background jobs, including sealing on Stellar
libs/
├── dominio/      Business rules and shared types
├── libro/        Append-only points ledger
├── firmas/       Signatures, QR codes and Merkle trees
├── stellar/      Stellar RPC client
├── verificacion/ Report check, in the browser and Node.js
├── db/           Database schema and migrations
├── ui/           Design system
├── panel/        Shared parts of the admin apps
├── web-core/     Shared code of the web apps
├── correos/      Email templates and delivery
├── imagenes/     Image processing
└── testing/      Test helpers
contracts/evento/ Rust · Soroban contract
tools/            Report checker, local server and build tools
e2e/              Playwright · end-to-end tests
docs/             Documentation and user guides
```

Business concepts are named in Spanish in the code. The most common ones:

| Spanish | English |
|---|---|
| `evento` | event |
| `reto` | challenge |
| `canje` | redemption |
| `asistente` | attendee |
| `movimiento` | point record |
| `lote` | batch |
| `huella` | fingerprint (hash) |
| `sala` / `mesa` | room / redemption desk |

## Built during Stellar Hacks: Full Orbit

Pasitos existed before the hackathon. Work from before December 14, 2026 ends at commit [`34603ab`](https://github.com/DAVV422/pasitos/commit/34603ab). Since then we have added:

- **New challenges:** routes, keywords, quizzes, surveys and connections between attendees.
- **New QR modes:** on demand, for the first people to arrive, and a short code to type.
- **Guests and organizations:** speakers, mentors and judges, and partners that are not sponsors.
- **Reports anyone can check:** the **Comprobar en Stellar** button and the open `pasitos-verificar` program.
- **A new contract version:** it also seals what each challenge is and the full report, and rejects closing totals that don't match the sealed batches.
- **Stronger evidence:** sealed batches now include the signature of the screen that issued each QR code. Earlier batches left it out by mistake.
- **A clearer product:** a live summary for organizers, a tablet layout and a new landing page.
- **Plans and subscriptions:** limits for each plan, usage shown to the organizer, extras, renewal notices and payments recorded by hand.
- **Community plan requests:** an [online application](https://pasitos.com.bo/comunidad) for non-profit communities.
- **A clearer report check:** it says how many numbers it compared, and [explains how to find them without our page](https://pasitos.com.bo/como-comprobar).
- **Reports by section:** the organizer chooses what the public link shows.
- **Read-only support:** the Pasitos team can view a client's event, or pause or close it with a stated reason, but can't change its data or points.

See [all the changes](https://github.com/DAVV422/pasitos/compare/34603ab...main).

## Plans

| Plan | For | What it includes |
|---|---|---|
| **Comunidad** | Approved non-profit communities | **Free.** One event a month of up to 24 hours and 300 attendees, with a simple report that can be checked on Stellar. One event can be unlocked with the full report |
| **Programa** | Ecosystems, foundations and companies that fund events | Paid. One event a month of up to 5 days and 500 attendees, with the full report, a report for each sponsor and comparison between events |

Limits can be adjusted for each client. Going over the attendee limit never stops anyone at the door.

## Current limits

- It runs on testnet only. The worker refuses to start on mainnet.
- On the live site, the button compares a report's totals with Stellar. The record-by-record check is built, but stays off there until we finish a legal review of publishing the sealed data. You can see it working with [option D](#d-check-a-report-then-tamper-with-it).
- The events held before the hackathon used the first contract version. It seals their check-ins, challenges and points, but not the full report.
- The new challenge types and the new contract version have automated tests, but have not been used at a live event yet.
- Plan payments are recorded by hand. There is no online payment yet.

## What comes next

The pilot stage is over: Pasitos ran at three real events in Bolivia between November 21 and December 12, 2026. The next step is **official events on a paid plan**.

- We are already talking with event organizers.
- We want to be considered for the events and fairs held in the pavilions of Expocruz, the fairgrounds in Santa Cruz. Two of our three events, Expo Fitness and CriptoConferencia, took place there.

## Documentation

The [user guides](#user-guides) are in English. The rest of the documentation is in Spanish, in [docs/](docs/README.md). The most useful pages to review the project are [Ledger and anchoring](docs/04-tecnico/07-libro-y-anclaje.md) and [Architecture](docs/04-tecnico/01-arquitectura.md).

## License

[Apache 2.0](LICENSE)
