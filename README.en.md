<p align="center">
  <img src="assets/brand/pasitos-logo.png" alt="Pasitos logo" width="320">
</p>

<h1 align="center">Pasitos</h1>

<p align="center">
  <strong>Every step counts.</strong><br>
  Points that keep people involved at your event, and attendance reports sealed on Stellar.
</p>

<p align="center">
  <a href="README.md">Español</a> · <strong>English</strong>
</p>

---

## What is Pasitos?

Pasitos ("little steps" in Spanish) is a **mobile web app** that turns taking part in an event into **points**. Attendees earn points by going to talks, visiting booths and meeting people, and redeem them for coffee, snacks or merch.

When the event ends, the organizer gets a **report sealed on Stellar** to show sponsors and funders what their support achieved.

The app and most of the documentation are in Spanish, because our first users are communities in Bolivia.

- **Live site:** https://pasitos.com.bo
- **Network:** Stellar testnet
- **To run it:** go to [How to run](#how-to-run)

## Who it is for

| Who | What they use | What they get |
|---|---|---|
| **Attendees** | Their phone, with nothing to install | A reason to take part, and rewards they earn |
| **Organizers** | A web panel | Live attendance and a report ready for sponsors |
| **Sponsors and funders** | A web report | Numbers, not just photos |
| **Booths and redemption desks** | A phone or tablet | QR codes, and charging points in seconds |

## How it works

1. **Join.** Attendees open an invitation link or scan a QR code. They don't need a wallet.
2. **Take part.** They complete challenges: scan a QR code at a booth, answer a quiz, finish a route or meet someone new.
3. **Redeem.** They exchange points for rewards.
4. **Report.** The organizer closes the event and shares a report.

Points only work inside the event. They can't be transferred, they expire when the event closes and they never turn into money.

## How it uses Stellar

Each event has its own **Soroban contract** ([source](contracts/evento/src/lib.rs)). Every few minutes, a worker groups the new point records into a batch and seals its Merkle root in the contract.

The contract:

- accepts batches only in order, each one chained to the previous one;
- rejects any batch that exceeds a challenge's cap;
- stores the public keys of the screens that show the QR codes;
- stores the final totals when the event closes;
- has no upgrade function, so its rules can't change during an event.

**What this proves:** sealed records can't be changed without detection. **What it does not prove:** that every record was honest when it was created. Signed QR codes, check-in and caps are there to make cheating harder.

No names or emails go on-chain, only fingerprints and totals.

---

## How to run

Choose the option that fits the time you have:

| Option | What you see | You need |
|---|---|---|
| **A. Contract tests** | The contract's rules | Rust |
| **B. Stellar demo** | Sample activity sealed on testnet and checked | Node.js, pnpm and Docker |
| **C. Full app** | Every app running on your computer | The same as B |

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
node -e "const fs=require('fs'),{Keypair}=require('@stellar/stellar-sdk');const o=Keypair.random(),a=Keypair.random();fs.mkdirSync('.stellar',{recursive:true});fs.writeFileSync('.stellar/operator.key',o.secret());fs.appendFileSync('.env',['','LLAVE_CIFRADO_DATOS='+require('crypto').randomBytes(32).toString('base64'),'DEMO_DUENOS=judge@example.com','SEGUNDO_FACTOR_ORGANIZACIONES=apagado','STELLAR_RED=testnet','STELLAR_RPC_URL=https://soroban-testnet.stellar.org','STELLAR_WASM_HASH=a19525a85de6ae78a39c5c765e13d1bf77d23f15c7d69f528375bb24cbc68451','STELLAR_OPERADOR_LLAVE_ARCHIVO=.stellar/operator.key','STELLAR_ADMIN_DIRECCION='+a.publicKey(),''].join('\n'));fetch('https://friendbot.stellar.org/?addr='+o.publicKey()).then(r=>console.log('Friendbot:',r.status))"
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

### If something fails

- **`No responde http://127.0.0.1:3000`:** the API is still starting. Wait a few seconds and reload.
- **A port is already in use:** the project uses 3000, 4000, 8080, 55432, 1025 and 8025.
- **Friendbot does not return 200:** testnet may be busy. Restore `.env` with `cp .env.example .env` and run step 2 again.

---

## Tests

| Command | What it checks |
|---|---|
| `cargo test` (in `contracts/`) | The Soroban contract, including property tests |
| `pnpm exec nx test firmas` | Signatures, Merkle roots and inclusion proofs |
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
├── db/           Database schema and migrations
└── ui/           Design system
contracts/evento/ Rust · Soroban contract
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
- **Stronger evidence:** sealed batches now include the signature of the screen that issued each QR code. Earlier batches left it out by mistake.
- **A clearer product:** a live summary for organizers, a tablet layout and a new landing page.

See [all the changes](https://github.com/DAVV422/pasitos/compare/34603ab...main).

## Current limits

- It runs on testnet only. The worker refuses to start on mainnet.
- A shared report can be checked from the browser with one button. Events closed before the current contract prove their check-ins, challenges and points, but not the full report.
- `stellar:verificar` needs access to the event's database. Without it, anyone can check a shared report with `pnpm pasitos-verificar <report link>`, once its sealed data is published.
- The new challenge types have automated tests, but have not been used at a live event yet.

## Documentation

The full documentation is in Spanish, in [docs/](docs/README.md). The most useful pages to review the project are [Ledger and anchoring](docs/04-tecnico/07-libro-y-anclaje.md) and [Architecture](docs/04-tecnico/01-arquitectura.md).

## License

[Apache 2.0](LICENSE)
