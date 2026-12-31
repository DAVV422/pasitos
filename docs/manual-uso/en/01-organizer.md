# Organizer guide

> **Who it is for:** the person who owns the event in Pasitos (the owner of the organization).
> **Where you work:** the **organizer panel** (`/admin`), on a computer.
> **Back to the index:** [User guides](README.md) · **En español:** [Manual del organizador](../01-organizador.md)

**Contents:** [1. Your role](#1-your-role) · [2. Signing in](#2-signing-in-to-the-panel) · [3. The event's life cycle](#3-the-events-life-cycle) · [4. Preparing the event](#4-preparing-the-event-step-by-step) · [5. The day of the event](#5-the-day-of-the-event) · [6. Closing](#6-closing-the-event) · [7. The report](#7-the-report) · [8. Raffles](#8-raffles) · [9. Personal data](#9-personal-data-what-you-should-know) · [10. Questions](#10-frequently-asked-questions)

## 1. Your role

You set up the event and are responsible for it. You can do **everything** in your event, and some things **only you** can do:

- **Close the event.**
- **Share the report with a public link.**
- Appoint or remove **co-organizers**.
- **Create events**, **delete a draft** and see **your plan**.

Your team helps with the rest: co-organizers, door staff, desk operators and booth operators.

## 2. Signing in to the panel

1. Open `/admin/entrar` and enter your **email and password**.
2. If the platform asks for it, set up the **second factor**: a passkey (fingerprint or Face ID) or a code app. With it, someone who knows your password still can't get in.
3. You arrive at **Mis eventos** (my events).

**Your account** (`/admin/cuenta`): change your password, manage the second factor, and see and close open sessions.

**If you forgot your password:** use the recovery option on the sign-in screen (`/admin/recuperar`). You receive a link that is valid for 30 minutes and works once. Changing the password closes your other sessions.

**Keep in mind:** the panel asks you to sign in again after 12 hours without use. After many wrong passwords in a row, the account is locked for 15 minutes.

## 3. The event's life cycle

```
Borrador ──Publicar──▶ Publicado ──start time (or «Abrir ahora»)──▶ En curso ──Cerrar──▶ Cerrado
 (draft)    (publish)  (published)                (open now)        (running)  (close)   (closed)
                                                                     │  ▲
                                                               Pausar / Reanudar
                                                               (pause / resume)
```

| State | What attendees see | What you can change |
|---|---|---|
| **Borrador** (draft) | Nothing | Everything |
| **Publicado** (published) | The information, agenda and challenges, without points yet. The door can already check people in | Everything, with the rules below |
| **En curso** (running) | Everything. Points are earned and redeemed | Everything, with the rules below |
| **Pausado** (paused) | *"Pausamos un momento. Tus puntos están seguros"* (paused for a moment; your points are safe). No points are earned or redeemed | The settings |
| **Cerrado** (closed) | Their final balance, history and summary, read-only for 30 days | Nothing. You can only consult and share the report |

**The event opens by itself** at its start time. To open it earlier, use **Abrir ahora** in *Resumen* (summary). It works **from 2 hours before** the start, and that preparation time doesn't count towards the event's length. A test event can be opened at any time.

**Rules once it is published:**
- Publishing registers the event and its challenges on Stellar.
- **The cap of an activated challenge can only go up**, never down. If you set it too high, deactivate the challenge. One you never activated can be fully edited or deleted.
- **A challenge that people have completed can't be deleted, only deactivated.**
- If you change a challenge's points or a reward's price, the change applies **only from then on**.
- **It can't be cancelled, and you don't get the slot in your plan back.** If the event won't happen, close it.

### Your plan

**Mis eventos → Mi plan** (my events → my plan) shows what your subscription includes, how much you have used and when it ends. Only the owner sees it.

- **Events:** each one is taken from your plan **when you publish it**, from the subscription month in which it **starts**. That month runs from the day your plan began, not from the 1st. A draft uses nothing.
- **Your subscription must cover the start date.** If it ends earlier, renew it to publish. It is enough for the renewal to be set up.
- **Per event:** the maximum length, and how many team members, screens, desks, challenges and email invitations are included. Each screen shows your count, such as *"18 de 20 pantallas"* (18 of 20 screens). When you reach the limit, the button is disabled and tells you what to do.
- **You can always replace a broken tablet**, even at the limit.
- **Attendees: nobody is ever stopped at the door.** We let you know at 80% and at 100%. If you go over, people keep coming in and Pasitos talks to you afterwards.

**Hablar con Pasitos** (talk to Pasitos) sends a message to renew, raise a limit, ask for an extra event or anything else. We reply by email. You can send up to 3 every 24 hours.

- **Courtesy unlocks:** how many your plan includes, if any. You use them from the report of a closed event, which shows how many you have left ([§7](#the-simple-and-the-full-report)).
- **Precio y pagos** (price and payments): what you agreed with Pasitos, what you have paid and what is left. Pasitos records the payments, and a late payment doesn't switch anything off by itself. Your team can't see this.

**Before your subscription ends** we let you know by email, usually 7, 3 and 1 day before, and with a notice in the panel. Once it is renewed, you get a confirmation.

**If your subscription ends, is suspended or is cancelled:**

| Your event is | What happens |
|---|---|
| A **draft** | You can keep editing it. You can't create another one or publish it |
| **Published**, not started | **It can't start**, either by hand or at its time. Its page and tickets stay visible. When you renew it opens by itself, if it is already time and it hasn't ended yet |
| **Open** or **paused** | **It carries on as normal**: the door, the points and the redemptions don't change, and you can pause and resume it. You just can't make it longer |
| **Closed** | Its reports and links keep working |

We never tell your attendees anything about your subscription.

## 4. Preparing the event, step by step

We recommend this order. Each step has its screen in the event's side menu, which is organized by moment:

| Menu group | What it has |
|---|---|
| *(top, no group)* | **Resumen** (summary) |
| **Preparar** (prepare) | Configuración (settings), Equipo (team), Invitados (attendees), QR de registro (sign-up QR), Lugares (places), Mapa (map), Agenda, Personas (guests), Organizaciones (organizations), Preguntas (questions), Retos (challenges), Catálogo (rewards), Pantallas (screens) and Mesas (desks) |
| **En vivo** (live) | Puerta (door), Alertas (alerts), Fotos por revisar (photos to review), Dar un reto (grant a challenge), Verificar carnet (verify ID), Mis pantallas (my screens) and Ajustes (adjustments) |
| **Cerrar** (close) | Cerrar el evento (close the event), Reporte (report, once closed), Fotos (photos) and Bitácora (activity log) |

The menu opens the group that matches the event's state.

### Step 1 · Create the event

1. In **Mis eventos**, tap **Crear evento** (create event).
2. Enter the name and the start and end dates (the maximum length depends on your plan, up to 7 days). The form tells you which month of your plan it will be taken from.
3. It is created as a **draft**. Nobody can see it yet, and it doesn't use up your plan.

**If the button is disabled**, the text next to it says why: you have no active plan, or you already have as many drafts as it allows.

**The event's name** can have up to 90 characters. It appears in full on the registration QR poster and in the PDFs: if it's long, it takes two or three lines in smaller letters. A short one is easier to read from a distance.

**Deleting a draft:** at the bottom of **Configuración → Datos** (settings → details). You have to type the event's name, and **it can't be recovered**: its challenges, screens, team, attendees and images are deleted. If you already sent invitations, it tells you how many people received one, because their links will stop working. A published event can't be deleted, only closed.

> 💡 **To rehearse**, ask Pasitos for a **test** event: it works the same but is kept apart from real ones.

### Step 2 · Settings

**Preparar → Configuración**. It has several tabs:

| Tab | What you enter |
|---|---|
| **Datos** (details) | Name, description, dates, **name of the points** (such as *steps* or *stars*), the organization's contact and the **wifi** (only attendees see it; it is never public) |
| **Imágenes** (images) | Logo, cover and floor plan |
| **Ubicación** (location) | Name and address of the venue, with the Google Maps search |
| **Visibilidad** (visibility) | Who can see the event: **Privado** (private, the default), **Solo con enlace** (anyone with the link, hidden from search engines) or **Público** (listed in the site's *Eventos* section). Also which **sections** the public sees |
| **Reglas y puerta** (rules and door) | The rules for points and the door (see below) |
| **Grupos** (groups) | Groups such as *VIP*, *Press* or *Speakers*, each with a color (see [step 8](#step-8--attendees-list-sign-up-qr-codes-and-groups)) |

**Reglas y puerta** is the most important tab:

| Option | What it is for | Recommendation |
|---|---|---|
| **Puntos de bienvenida** (welcome points) | Added when the person goes through the door (0 to 1000) | 0 if you will use fixed, printed sign-up QR codes |
| **Tope de puntos por persona** (points cap per person) | The most one person can earn. Empty: no cap | Optional |
| **Tope por ajuste manual** (manual adjustment cap) | The most that one adjustment can add or subtract | Something like 100 |
| **Registro en la puerta** (on-site registration) | Lets door staff register people who aren't on the list | On |
| **Tope de registros del evento** and **tope por registrador** (registration caps) | How many people can be registered at the door, in total or per staff member. Empty: no limit | Use it if you worry about fake attendees |
| **Pedir el carnet al registrarse** (ask for the ID number) | Asks for the ID number (optional for the person) at sign-up and at the door | Only if you will verify IDs |
| **Puntos por verificar** (verification points) | What a person earns when the team verifies their physical ID | For example, 30 |
| **Pedir el correo al registrarse** (ask for email) | Required, optional or not asked, at sign-up and at the door. People on your list use the email on their invitation | Optional. With an email, people registered at the door receive a message with their code |
| **Pedir el celular al registrarse** (ask for phone number) | To contact people on WhatsApp | Optional |
| **Pedir el PIN para cambiar de reto en las pantallas** (ask for the PIN to change challenges) | If ticked, changing the challenge on a screen, or opening another in a new tab, asks for the screen's PIN. *Pausar* and *Generar otro* always ask for it. If you untick it, the panel warns you that anyone who touches the screen can change the challenge. You can change this during the event; open screens update without reloading | Ticked (the default). Untick it at busy fairs, where booth staff change challenges often and have no time for the PIN |

### Step 3 · Content for attendees

Also under **Preparar**. It is what people see in the app.

| Screen | What you enter |
|---|---|
| **Lugares** (places) | Rooms, booths, the redemption desk, restrooms, exits. **Create them first**: challenges, screens and the map depend on them |
| **Mapa** (map) | **Upload the floor plan** and mark each place. If two booths are next to each other, the map warns you (*Muy cerca*, very close) so you can mark them precisely |
| **Agenda** | Activities, with their time, place, speaker and organization |
| **Personas** (guests) | Speakers, mentors and judges, with their photo, roles and activities. Explained [below](#guests) |
| **Organizaciones** (organizations) | Sponsors, partners and supporters: logo, description, link and what they are. Explained [below](#organizations) |
| **Preguntas** (questions) | Frequently asked questions |

#### Organizations

In **Preparar → Organizaciones** you add sponsors and everyone else who supports the event.

- **What it is for the event:** Sponsor, Financiador (funder), Coorganizador (co-organizer), Aliado (partner), Apoyo (supporter), Comunidad (community), Medio (media) or Proveedor (supplier). The app and the public page group them by that name. If they are all sponsors, only *Sponsors* appears.
- **Etiqueta** (label, optional): a detail such as *"Gold sponsor"*. Whoever provides the venue goes as *Apoyo* with the label *"Event venue"*.
- **The arrows** set the order within each group.
- **It doesn't give access to the panel.** *Financiador* and *Coorganizador* are only titles here. To let someone into the panel, invite them from *Equipo*.
- **Any of them can have** challenges, rewards, a booth and their own report.

#### Guests

In **Preparar → Personas** you add each speaker, mentor or judge once. **It doesn't give them access to the panel**: it is information about the event.

- **Roles:** the same person can have several (speaker, mentor and judge) and appears in each group in the app. *Cómo se muestra* (how it is shown) makes the role more specific, such as *"Innovation judge"*.
- **On the agenda:** mark their activities. Their name replaces the *Expositor* (speaker) field and links to their profile. If you don't add guests, the agenda looks as usual.
- **Permission:** before saving, you confirm that the person agrees to appear. Who confirmed it and when is recorded. If you change the photo, you confirm again.
- **Public page:** the *Personas* section starts **off**. Turn it on in *Configuración*, with the other public sections.

**Their pass.** So they can use the app and be scanned, open their ⋯ menu and tap **Vincular o crear su entrada** (link or create their pass). You can find them in the attendee list or create their entry there. **Creating it doesn't send anything:** invitations are sent from *Invitados*. You can also tap **Ver su QR de acceso** (see their access QR) so they can scan it with their phone; seeing it is recorded in the activity log. If you remove them from the event, the panel warns you that their pass no longer works.

### Step 4 · Challenges

**Preparar → Retos → Nuevo reto** (new challenge). A challenge is what people do to earn points.

**Types of challenge:**

| Type | How it is completed | Example |
|---|---|---|
| **Con QR** (QR code) | The person scans the QR code on the screen of the challenge's place | Attending a talk, visiting a booth |
| **Con foto** (photo) | The person takes or uploads a photo, and someone on the team approves it | *"A photo with the booth's mascot"* |
| **Otorgado** (awarded) | The team marks it as done by hand | *"Submitted their project"*, a trivia winner |
| **Cuestionario** (quiz) | The person types a keyword, answers questions or fills in a survey in the app | *"What was the talk's word?"*, trivia, *"What did you think of the event?"* |
| **Conexión** (connection) | Two people connect: one scans the QR code the other shows in the app, and the other accepts | *"Meet 5 people"*, *"Students with companies"* |
| **Persona** (person) | The person finds a mentor or speaker and scans the pass open in their app | *"Meet Ana, the speaker"*, *"Talk to 3 mentors"* |
| **Ruta** (route) | It completes itself when the person finishes other challenges | *"Visit all 6 booths and earn 100 extra points"* |

**Every new challenge starts inactive.** Attendees don't see it, and you can correct everything, even its cap after the event is published. When it is ready, tap **Activar ahora** (activate now) in the notice shown after saving, or **Activar** in its ⋯ menu. To show it as soon as you save, tick **Activo** first. *Resumen* tells you if any challenges are still inactive, but doesn't stop you from publishing.

**Details of each challenge:**

| Field | What it is |
|---|---|
| **Nombre** (name) | How it appears in the app and the report. **Write it carefully**: it is sealed that way. You don't need to include the organization's name |
| **Puntos** (points) | What the person earns |
| **Tope de participaciones** (participation cap) | How many times it can be completed in total. Choose a realistic number: after publishing, it can only go up |
| **Veces por persona** (times per person) | Normally 1 |
| **Disponible desde / Hasta** (available from / to) | Its schedule. Empty: the whole event |
| **Lugar** (place) | For QR challenges: the screens of that place show its QR code |
| **Organización** (organization) | Whose it is. It appears in the app and the report |
| **Solo para el grupo** (group only) | Only people in that group see it and can complete it |
| **Enlace y texto del botón** (link and button text) | For example, the sponsor's Instagram for a *"Follow us"* challenge |

**QR mode** (QR challenges):

| Mode | How it works | What it is for |
|---|---|---|
| **Por tiempo** (timed, recommended) | The QR code changes every 15, 30 or 60 seconds. Many people can scan the same one while it is valid. A photo of it soon stops working | Talks, a whole audience |
| **De un solo uso** (single use) | The first person to scan it wins; the screen shows a new one right away | A booth with a line, one-to-one demos |
| **Bajo demanda** (on demand) | The screen shows no QR code until the operator taps **Mostrar QR** (show QR). It is for one person and lasts 60 seconds | Someone who answered a trivia question out loud or finished a workshop |
| **Para los primeros en llegar** (first to arrive) | The QR code changes as in the timed mode, and stops working when the first people of the round are in (from 1 to 1000) | *"The first 10 at each workshop"* |

**First to arrive:** a new **round** starts when the operator taps **Generar otro** (generate another) or resumes the screen. It isn't the same as the cap, which is the challenge's total for the whole event. If the challenge is used only once, the cap is enough. If the place has several screens, **each one keeps its own count**: with 2 screens, up to twice as many people get in.

**Typed code** (under *Avanzado*, advanced; timed mode only): **Mostrar un código para escribir** (show a code to type) adds a 6-character code below the QR code, which changes with it. It is for people who can't use the camera. It is off by default, because a code is easier to share by message than a photo. Use it only if you need it.

> **A new challenge in an event that is already published** takes a moment to be registered on Stellar. Until then it gives no points: the screen and the app say *"Este reto se está preparando"* (this challenge is being prepared), and the QR code appears by itself when it is ready.

**Photo challenges** also have:
- **Qué foto pedir** (which photo to ask for): the instruction people see.
- **Desde dónde** (from where): *Cámara o galería* (camera or gallery, the default) or *Solo la cámara* (camera only).
- **Quiénes revisan** (who reviews): the team members who approve those photos. You and the co-organizers always can.
- **Intentos** (attempts): how many times they can resend it if it is rejected (3 by default).
- **Autorización de uso** (permission to use it): *Opcional* (the person chooses whether it can be used on social media, and takes part either way) or *Requerida* (only people who agree can take part). Use *Requerida* only for challenges meant for promotion.

#### Quizzes and surveys

Choose **what the person answers**:

| What | How it gives points | What it is for |
|---|---|---|
| **Palabra clave** (keyword) | When they get the word right | Keeping attention until the end of a talk |
| **Preguntas con respuesta correcta** (questions with a correct answer) | When they reach the minimum you set | Trivia, or checking what was understood |
| **Encuesta** (survey) | When they send it: there are no correct answers | Finding out what people think |

**Save the challenge first and then write its content**, in *⋯ → Palabra clave* or *⋯ → Preguntas*. It can't be activated without content.

- **Keyword:** up to 3 accepted spellings. Capitals, accents and punctuation don't matter. Only you and the co-organizers can see it.
- **Questions:** up to 20, with up to 8 options each. If you set *Preguntas por intento* (questions per attempt), each person gets a random selection.
- **Time limit:** starts when the person taps *Empezar* (start). Anyone who needs it can tap **Necesito más tiempo** (I need more time) first and gets twice as long. You see how many people asked for it, not who.
- **Pausing the event** cancels answers in progress, without using up the attempt.

**How do I know the person was there?** A keyword can be sent over WhatsApp in a second. Under *Dónde se responde* (where it is answered) you can choose:

| Option | What it does | Example |
|---|---|---|
| **Pedir que escaneen el QR del lugar** (require scanning the place's QR code) | They must scan the screen's QR code before answering. That code gives no points; it opens the challenge | Only people in the room can answer |
| **Tiempo para responder después de escanear** (time to answer after scanning) | From 1 to 60 minutes (we suggest 10), or no limit. Without a limit, people can scan in the room and answer from home | 10 minutes for a 5-question trivia |
| **La abre el operador** (opened by the operator; keyword only) | The word can be entered only after the operator taps **Abrir** (open), for 5 minutes. If scanning is required, the QR code also appears then | The operator opens it when the speaker says it |

**Anonymous survey.** Nobody on the team sees who answered what, not even you. While it is open you only see **how many answers there are**. Results appear when you tap **Cerrar encuesta y ver resultados** (close survey and see results), when its schedule ends or when the event closes.
- **Closing it is final:** it can't be opened again, even by changing the schedule. Deactivating the challenge doesn't close it.
- With fewer than 5 answers, the panel doesn't show who received the points.
- The app doesn't ask for names, but someone could write their own in a text answer.

**If a survey reaches its cap,** people can still answer without earning points; the app tells them beforehand. If you raise the cap later, the points are given automatically, **in the order people answered**. Keywords and questions do close when they reach the cap.

**Results** (*Retos → ⋯ → Resultados*): how many people got it right, the question most people missed, the average and the bars for each question. **Sacar las apuradas** (leave out rushed answers) removes from the numbers anyone who answered very fast or always chose the same option; their points don't change. **Descargar Excel** includes every answer and is recorded in the activity log.

> Marking a quiz as done by hand gives the points but doesn't count as an answer.

#### Connections between attendees

The app shows **Conectar** (connect) while a connection challenge is active. One person shows **Mi QR** (my QR), the other scans it, and the first taps **Aceptar** (accept). Each sees only the other's first name and initial.

| Field | What it is |
|---|---|
| **Cuándo se ganan los puntos** (when points are earned) | *Por cada conexión* (both earn each time, up to their goal) or *Al llegar a la meta* (once, when they reach it) |
| **Meta por persona** (goal per person) | How many connections. Up to 10 if points are earned for each one; up to 50 if earned at the goal |
| **Con quién vale** (who counts) | Anyone, two groups with each other (such as *Students* and *Companies*) or someone from outside their group |

- **The cap counts how many times points are given:** when earned per connection, each connection uses **two**, one per person. The form tells you how many connections it covers.
- A request expires after 2 minutes. Two people can connect once per challenge.
- People who reached their goal can keep accepting, without earning more, to help others.
- Once there are connections, you can't change how points are earned.
- **Results** (*Retos → ⋯ → Conexiones*): how many there were, how many people took part and how many reached the goal. **They are only totals.** Only you and the co-organizers can see who connected with whom, and only when reviewing an A17 alert.
- **Cancelling one person's challenge cancels the whole connection:** the other person loses those points too. The panel warns you first. If you *remove* someone from the event, the other person keeps theirs.

#### Challenges with a guest

The guest opens **Perfil → Mi entrada** (profile → my pass) in their app, and the attendee scans it with **Escanear** (scan) inside Pasitos. You don't need to create a place or a screen.

1. Add the person in **Personas** and link their pass.
2. In their ⋯ menu, tap **Crear un reto con esta persona** (create a challenge with this person), or choose the **Persona** type in a new challenge. People without a pass appear greyed out: *"Falta vincular su entrada"* (their pass isn't linked).
3. Choose from 1 to 20 people and **how many give points**, up to 10. With 5 mentors and *3*, people earn points for each of the first three.

- **Each guest counts once** per attendee.
- **These don't work:** a screenshot (the QR code changes every 30 seconds), the printed card or your own pass.
- If the guest is in several challenges, the app asks which one it is for.
- **If they can't show their pass** (no battery or internet), use an **Otorgado** (awarded) challenge.
- In *Personas* you see how many people scanned them, without names.
- If you unlink their pass or delete their profile, the panel tells you which challenges they are in. You can't delete it if a challenge would be left without the people it requires.

#### Routes

A route gives extra points to people who complete several challenges. Nobody scans anything for it: the points arrive by themselves, a few seconds after the last challenge. Choose a rule:

| Rule | When it is completed | Example |
|---|---|---|
| **Estos retos** (these challenges) | With the challenges you choose, from 2 to 30. All of them, or as many as you set in *Alcanza con completar* (completing this many is enough), where you can mark some as ★ required | *"Visit 4 of the 6 booths; Marca Uno's is required"* |
| **Todos los retos** (all challenges) | With all those of the organization, places or types you choose. Challenges you add later are included automatically | *"All of Marca Uno's challenges"* |
| **Cualquier reto** (any challenge) | With the number you set, whichever they are | *"Any 5 challenges"* |

- The sentence in the form is the one people will see. Warnings appear below it, for example if a challenge already reached its cap. **A route nobody can complete can't be saved.**
- With *Todos los retos*, add the other challenges **before** activating it: anyone who completes it with today's challenges keeps it.
- **Activating** the route also activates its inactive challenges, and we tell you which ones.
- A challenge in a route can't be deleted until you take it out of the route.
- If you change the route during the event, people who already earned it keep it, and people who now meet it receive it.

**In order** (only with *Estos retos*, and all of them): they must be done as listed. If someone skips ahead, the app asks whether they prefer **that challenge's points and to lose the route**, or to **keep following the route**. They have 2 minutes to decide and use nothing up in the meantime. The order can't change once people have started.

**Treasure hunt, with hidden challenges.** You can add challenges to a route in two ways:

1. **Agregar un reto que ya existe** (add an existing challenge): it stays visible to everyone.
2. **Crear un reto para esta ruta** (create a challenge for this route): you create a new one without losing your work on the route, and can tick **Ocultar hasta que lo descubran** (hide until discovered).

A hidden challenge appears in the route as *Reto oculto* (hidden challenge). If the route is **in order**, each person sees it when its turn comes: use one challenge's description as a clue to the next. Otherwise, it appears when they find it. Until then, it isn't shown in the app or on the public page. A **photo** challenge can only be hidden in an ordered route, because the photo is sent from the challenge.

> A hidden challenge's QR code looks like any other on its screen. Put the screen where you want people to search.

> ⚠️ **Before publishing**, check the names and caps. What you publish is registered on Stellar.

### Step 5 · Reward catalog

**Preparar → Catálogo → Nuevo premio** (new reward).

| Field | What it is |
|---|---|
| **Nombre, descripción, imagen** (name, description, image) | What people see in the app and at the desk |
| **Puntos** (points) | The price. **It can be 0** (*Gratis*, free): for example, a VIP souvenir that is only picked up |
| **Stock total** | How many there are. The app says *"Quedan pocos"* (few left), and the desk *Pocos* or *Agotado* (sold out) |
| **Máximo por persona** (maximum per person) | Empty: no maximum |
| **Cuándo se puede canjear** (when it can be redeemed) | From / to. Empty: the whole event |
| **Organización** (organization) | Whose it is. It appears in the app, at the desk and in their report |
| **Qué pide para canjearlo** (what it requires) | *No pide nada* (nothing), *Haber cumplido un reto de su organización* (one of that organization's challenges) or *Haber cumplido estos retos* (all of these challenges) |
| **Pide el carnet al entregar** (ask for ID) | The desk is told to ask for the ID card before handing it over |
| **Solo para el grupo** (group only) | Only people in that group see it and can redeem it |

### Step 6 · Screens and desks

**Preparar → Pantallas** and **Preparar → Mesas**. Tablets don't use anyone's account: they are connected once.

**Connecting a screen** (the one that shows challenge QR codes):
1. **Pantallas** → new screen. Give it a **name** (*Room A tablet*), choose its **place** and set a **4-digit PIN**. The PIN opens the controls on the tablet: write it down and give it to the booth operator, because **it isn't shown again**.
2. Tap **Generar la conexión** (generate the connection). You get:
   - a **QR code** to scan with the tablet's camera (it expires in 2 minutes), or
   - **a link** valid for 24 hours, which works once, to open on the tablet.
3. The tablet is connected and shows the challenge scheduled for its place by itself.

**Several screens in one place.** If a booth has several screens and several challenges at once, **they share out the challenges by themselves**: the lowest-numbered screen shows the first one on the agenda, the next shows the second, and so on. If there are more screens than challenges, they start again. If the operator pins a challenge on a screen, the others in that place don't show it. A sold-out challenge **doesn't move** from its screen: the operator decides whether to change it.

**Tabs.** From the screen, the booth operator can open **another challenge in another tab** of the same browser (*Cambiar reto → Otra pestaña*). Each tab is one more screen of the place, with its own number and key, and is registered on Stellar like any other. In *Pantallas* it appears as *pestaña de «…»* (tab of…). There can be up to **5 open tabs per screen**. They are closed in *Mis pantallas* with **Cerrar**, and disconnect when the event closes. Closed tabs aren't deleted, because they have QR codes and scans; they are hidden, and **Ver cerradas** (see closed) shows them.

**Connecting a redemption desk:** the same, from **Mesas**. If you have none, the *Catálogo* shows **Crear una mesa** (create a desk).

**Disconnecting:** if a tablet is lost or breaks, disconnect it with a reason. It stops working immediately.

**Tips for tablets:**
- Use **Chrome or Safari**, never another app's built-in browser.
- Tap the screen once after connecting to make it full screen. It won't turn off by itself.
- They need internet. A room screen keeps showing the QR code through a short outage; **the desk can't charge without a connection**.

### Step 7 · Team

**Preparar → Equipo → Invitar** (invite).

1. Enter the **name** and **email**, and choose the **role**.
2. Depending on the role:
   - **Operador de stand** (booth operator): choose **their screens**.
   - **Operador de mesa** (desk operator): choose **their desks**.
   - **Registrador** (door staff): you can give them their own **cap on on-site registrations**.
3. They receive an email with a link that **expires in 7 days**. When they open it, they set a password (or sign in, if they already had an account) and become **Activa** (active).

| Role | Who it is for | Their guide |
|---|---|---|
| **Coorganizador** (co-organizer) | Your right hand, with almost all your permissions | [02](02-co-organizer.md) |
| **Registrador** (door staff) | Works the door, on their phone | [03](03-door-staff.md) |
| **Operador de mesa** (desk operator) | Hands out the rewards | [04](04-redemption-desk.md) |
| **Operador de stand** (booth operator) | Runs a booth's screens, for example someone from a sponsor | [05](05-booth-operator.md) |
| **Financiador** (funder) | Only looks at the report | — |

You can also tick **Verifica carnets** (verifies IDs) for someone who will verify ID cards at a booth.

**Good to know:**
- **The invitation is for that exact email address.** If they sign in with another one, they won't see it. Invite the right address.
- **When you remove someone**, their sessions close immediately.
- You can resend the invitation or change the role at any time.

### Step 8 · Attendees: list, sign-up QR codes and groups

There are three ways for people to join the event. You can combine them.

#### A. Attendee list (if you have registration in advance)

**Preparar → Invitados**.
- **Agregar invitado** (add attendee): name and, optionally, email, phone and external code (from your ticketing system).
- **Importar CSV** (import CSV): you see a preview with valid, invalid and duplicate rows before saving.
- **Enviar invitaciones** (send invitations): each person receives their **personal link** by email. Opening it links their phone, so at the door they only need to show their pass.
  - You choose who gets one: tick people one by one, search for them, or use **Seleccionar todos** (select all), **Seleccionar los primeros…** (select the first ones: as many as your plan still allows) and **Deseleccionar todos** (clear all). A counter shows how many you have picked, for example *"150 de 200 seleccionados"* (150 of 200 selected).
  - ⚠️ The limit is **80 emails a day**. The panel tells you how many days it will take, so **send them early**.
  - Your plan sets how many emails each event includes, and **resending counts too**. If you pick more than you have left, the send button is disabled and you are told how many to remove. If your plan includes no emails, the send buttons don't appear: use the links or the cards, which have no limit.
- **Descargar enlaces** (download links) or **Imprimir tarjetas** (print cards), to share them on WhatsApp or on paper.
- **Ver enlace** (see link) for one person is recorded in the activity log, because the link is personal.
- Filters by status, group and **origin** (list, imported, door, self sign-up).

#### B. Sign-up QR codes (if there is no list)

**Preparar → QR de registro → Nuevo QR**. People use these to create their event account in seconds: they scan, enter their name (and email and ID number, if you ask) and are in.

| | **Rotativo** (rotating, recommended) | **Fijo** (fixed) |
|---|---|---|
| What it is | Changes every 30 seconds | Always the same. **Download it as a PNG** to print |
| Who shows it | Someone on the team, on their phone (*Puerta → Activar cuentas*), or a tablet | A poster, a table, a booth banner |
| A photo of it | Expires in 30 seconds | Works until you cancel it |

Options for each QR code:
- **Nombre** (name, required): *Main entrance*, *Pasitos booth*, *Luis*. Each account records which code it came from.
- **Grupo** (group): people who join with that code are added to the group. It lets you build a VIP group without a list, with a *VIP* code that only someone on the team shows.
- **Quedan presentes** (marked as present): whether they are checked in right away or must go through the door.
- **Tope de cuentas** (account cap) and **vigencia** (valid from / to).

Actions: **Ver cuentas** (see accounts), **Invalidar** (cancel, with a reason; **it can't be undone**), **Crear otro igual** (create another like it) and **Descargar en PNG**.

> ⚠️ **A fixed QR code can be photographed and shared.** Anyone who receives the photo can create an account without being at the event, and one person can create several. If you use fixed codes, set the welcome points to 0, set a cap and cancel the code if you see odd registrations.

#### C. On-site registration

If you turned it on in *Reglas y puerta*, door staff register people who arrive without being on the list. See the [door staff guide](03-door-staff.md).

#### Groups

In **Configuración → Grupos**, create a group with a name and color. Add people by pasting their attendee codes (`A-0231, A-0232`), or let them join through the group's sign-up QR code. Groups are used for **exclusive challenges and rewards**, and people see their tag (such as *VIP*) in *Mi entrada*.

### Step 9 · Publish

**Resumen** shows the **Para publicar** (to publish) list. Each pending item takes you to the screen that solves it:

- Check the event's dates.
- Create at least one challenge.
- Every QR challenge has a screen at its place.
- If there are rewards, there is at least one redemption desk.
- Every challenge's schedule falls within the event.
- The event fits your plan: its date, its length and what you added.

When it says **Listo para publicar** (ready to publish), tap **Publicar**. The confirmation tells you how many events you have left: **once published, it can't be cancelled and you don't get the slot back**. The event and its challenges are registered on Stellar (*Registrando el evento en Stellar…* → *Registrado en Stellar ✓*).

**Changing the dates after publishing:** within the same month of your plan, it costs nothing. If the start moves to another month, the old month is freed and the new one is used; if that month is full, it can't be moved there. You can always end earlier. Once the event is open, the start can't move more than 2 hours after you opened it.

## 5. The day of the event

### Before opening (30–60 minutes)

- [ ] All tablets are on, connected and charged (or plugged in).
- [ ] Screens show *En espera* (waiting) or the current challenge's QR code.
- [ ] The desk shows the catalog.
- [ ] Door staff signed in on their phones and opened **Puerta**.
- [ ] Do a test: scan a QR code with a test phone and redeem a 0-point reward.

### During the event

**Resumen** (summary): live counts of attendees and people present, active challenges, connected screens and redemption desks.

**Mis pantallas** (my screens): screens **grouped by place** (in map order; *Sin lugar*, no place, goes last), each with the challenge it shows and its tabs below. Each place gives warnings, without blocking anything:
- a challenge that is scheduled now **isn't on any screen**;
- **two screens show the same challenge**, which may be on purpose.

From there you can change a screen's challenge (sold-out ones can't be chosen), pause it, generate another QR code or **close** a tab.

**Opening, pausing and resuming:** from *Resumen*. **Pausar** stops everything: nobody earns or redeems until you resume. Use it if something goes wrong.

### Alerts

**En vivo → Alertas** shows signs of possible cheating. **They only warn you; nobody is blocked.** Review them, note what you checked and close them. Each alert shows a code (such as `A5`) and a sentence describing what happened.

**The buttons on each alert**

| Button | What it does |
|---|---|
| **Ver persona** (see person) | Opens the person in *Puerta*. The alert doesn't change |
| **Era trampa** (it was cheating) | Closes the alert as confirmed cheating. If it is about a person, it opens their challenges so you can cancel the ones that apply and, if needed, remove them from the event |
| **Falsa alarma** (false alarm) | Closes the alert without doing anything else. Asks for a note |
| **Descartar todas** (dismiss all) | Closes as false alarms every alert in the list (with the type filter you chose), except *No fui yo* reports, which are handled one by one. Later alerts still appear |

No alert blocks anyone by itself: only **Era trampa** leads to a correction, and someone on the team always decides. The status filter separates alerts *Por revisar* (to review), those closed as cheating or handled, and *Falsas alarmas*.

**When it was cheating.** On an alert about a person, **Era trampa** opens a panel with their balance, the **challenges they completed** (those in the alert are tagged *En la alerta*) and their **redemptions**:

1. Tap **Anular** (cancel) on each challenge they didn't earn. The reason is already written, and you can change it. The person loses those points and **can't do the challenge again**, and their slot is freed for someone else (the cap goes up by 1; the operations report shows it under *Anulados*).
   If that challenge earned them a route they would no longer meet, the dialog says so and offers **Anular también la ruta** (also cancel the route). It starts unticked: if you leave it, they keep the route and its points.
2. If they already spent the points, you are told before confirming: their balance is reduced **down to 0**, and you see their redemptions. If appropriate, tap the receipt to cancel that redemption in **Ajustes** (the reward returns to stock and the points to the balance). Whatever couldn't be deducted isn't charged later by itself; make an adjustment if needed.
3. If they cheated on purpose, tap **Sacar del evento** (remove from the event; see below).
4. Tap **Cerrar la alerta como «Era trampa»**. The note already contains a summary. You can close it without cancelling anything.

In the app, the person sees that challenge as *Anulado* (cancelled). The reason and the alert are only visible in the panel.

**Removing someone from the event.** From *Era trampa*, or from their entry in **Puerta** (only you and the co-organizers), tap **Sacar del evento** and write the reason:

- **They can't earn points, send photos, redeem or go through the door.** Their app stays open: they see their history and balance, with the notice *"Ya no participas en este evento."* If they try to scan, the app tells them.
- **Anular también sus retos** (also cancel their challenges) starts **unticked**. If you tick it, all their challenges are cancelled as in step 1.
- A pending charge at a desk is cancelled and the reward returns to stock. Rewards already handed over aren't affected; if appropriate, cancel them in **Ajustes**.
- If someone looks them up at the door, they see **Sacada del evento** (removed) and the reason. They can't be given a new access.
- **If they sign up again** with the same email, phone or ID number, the registration goes through, but you receive a high-priority **A12** alert. From it, **Era trampa** opens the new account, where you can remove them too.
- **Volver a admitir** (readmit): in their entry in *Puerta*, with a reason. They return to their previous status and can take part again, but **cancelled challenges aren't restored** (make an adjustment if appropriate). If they already signed up again with their email, remove or correct the new account first.
- In the attendee list, the **Sacadas** filter shows them. In the report they still count as present, but their cancelled challenges don't. The operations report says how many people were removed.

The person's entry in *Puerta* has a **Lo que se hizo** (what was done) section: cancelled challenges, when they were removed or readmitted (by whom and why), and the alerts about them and how they were closed.

*Quitar de la lista* (remove from the list), in *Invitados*, is different: it is for the attendee list, doesn't ask for a reason and doesn't create an A12 alert.

On an alert that isn't about a person (A3, A6), **Era trampa** only asks for the note.

**What each code means**

| Code | What it detects | When it is usually a false alarm | What to do |
|---|---|---|---|
| A1 | Two people use the same phone | Families or couples sharing a phone | Ask at the door. If it is one person with two accounts, *Era trampa* |
| A2 | A phone tried to open another registration | Someone who helped another person get in | Check whether that person earned points on both accounts |
| A3 | One staff member registered or linked more than 15 people in 10 minutes | A long line at the door | Check that the people exist (they are present and have real names) |
| A4 | Many relinks by the same staff member or for the same person | Dead batteries, people clearing their browser | Ask the staff member for the reasons |
| A5 | Someone scanned 3 times in 10 seconds in at least 2 different places | Almost never: even booths right next to each other take longer | Look at the places and seconds in the message. A photo of the QR code may be going around, or someone is scanning for others |
| A6 | Many expired QR codes on one screen after each change | A bad signal at that place | A photo of the QR code may be going around: go to the screen |
| A7 | A cancelled phone keeps trying to get in | The person doesn't know they were given a new access | If it continues, find out who has that phone |
| A8 | The phone looks automated (a bot) | Unusual browsers or browsers with extensions | Check its points and scans |
| A9 | Several accounts on the same phone from the same sign-up QR code | Someone who registered their family | Check whether those accounts earn points |
| A10 | Someone tried to verify an ID already verified on another account | A typing mistake | Compare both accounts in *Puerta* |
| A11 | Two people sent the same photo, or almost, for a challenge | Group photos at the same booth | Look at both photos |
| A12 | Someone signed up again with the email, phone or ID of a person you removed (high priority). The message says what matches, never the data itself | Two relatives with the same phone number | Compare both accounts in *Puerta*. If it is the same person, *Era trampa* → *Sacar del evento* |
| A17 | A person received 5 connection requests, or had 5 accepted, in one second; or two accounts with identical phones connected | Two people with the same phone model | In *Era trampa* you see who they connected with and can cancel each connection |
| No fui yo (it wasn't me) | The person doesn't recognize a device, an attempt or a redemption | — | Handle it at the door |

**"No fui yo"** reports that door staff passed to a co-organizer also arrive here.

### Corrections and other tools

**Ajustes** (adjustments, *En vivo → Ajustes*): to correct what went wrong. Everything asks for a reason and is recorded in the ledger and the activity log.

| Type of adjustment | When |
|---|---|
| **Ajustar puntos** (adjust points) | Add or subtract points for a person (*Falló el QR*, *Compensación*, *Corrección*). Positive adds, negative subtracts, up to the cap per adjustment |
| **Dar por cumplido un reto** (mark a challenge as done) | For someone who did it but couldn't scan, or for *Otorgado* challenges. You can paste up to 200 attendee codes at once. It respects the challenge's cap and check-in. **A route is marked as done without points** and asks for the reason; if they deserve them, give them later in *Ajustar puntos*. If someone would lose an ordered route, it isn't granted until you confirm they prefer the points |
| **Canjear un premio** (redeem a reward) | By hand, for someone who can't scan the desk's QR code (for example, their phone died) |
| **Anular un canje** (cancel a redemption) | With the receipt (`C-4821`) or the attendee code. Returns the points and the stock |

> You can't adjust your own points, even if you also take part.

**Fotos por revisar** (photos to review, under *En vivo*): one photo at a time, with **Aprobar** (approve) or **Rechazar** (reject) and a reason: doesn't match the challenge, can't be seen well, repeated, inappropriate or other. Keyboard shortcuts: `A` approves, `R` rejects. **Fotos** shows them all, with filters.

When you **undo** an approved photo, if it earned the person a route, you can also tick **Anular también la ruta**.

**A route's progress** (*Retos → ⋯ on the route → Progreso*): how many people completed it, how many have 1, 2, 3… challenges and which one is visited least. Use it to send people to that booth while the event is running.

**Opening the keyword** (*Mis pantallas*): if the operator opens it, you will find **Abrir por 5 minutos** (open for 5 minutes), **Dar 5 minutos más** (5 more minutes) and **Cerrar** there.

**Puerta** (door): you can work it too, and also undo a check-in (which subtracts the welcome points). See the [door staff guide](03-door-staff.md).

**Bitácora** (activity log, under *Cerrar*): everything the team did, with who, when and on what. You can search it by person. Nobody can edit or delete it.

## 6. Closing the event

**Cerrar → Cerrar el evento**. Only you can see it.

1. **Check the names.** Before closing, the panel reviews the names of challenges and rewards and shows *Así van a salir en el reporte* (this is how they will appear in the report). If it suggests organizations, you can tap **Asignar las organizaciones sugeridas** (assign the suggested ones) or **Corregir** (correct) on each. If everything is fine, it says *Todo en orden*. You can close anyway, but whatever you close is sealed as it is.
2. Choose:
   - **Cerrar ahora** (close now): type `CERRAR` to confirm.
   - **Programar el cierre** (schedule it): choose a date and time (Bolivia). You can remove it (**Quitar**) before it arrives.
3. **When it closes:**
   - nobody earns or redeems more points;
   - points for **routes** already completed are given first; then unused points **expire**;
   - **photos not reviewed** no longer give points. The screen tells you how many are left, so review them first;
   - the closing is registered on Stellar, and then the report is generated.

> ⚠️ **Closing can't be undone.** Tell attendees a while before so they can redeem their points.

## 7. The report

**Cerrar → Reporte** (appears once the event is closed).

### The simple and the full report

What you see depends on the plan you published the event with.

| | Simple report (every plan) | Full report |
|---|---|---|
| **Attendance** | Guests, people present, how they joined and how many stayed until the end | Also activity per hour, by period, and detailed retention |
| **Participation** | By challenge and organization, points, rewards and photos | Also the funnel, places with their map, groups, quizzes and connections |
| **Downloads** | PDF and the check on Stellar | Also the CSV |
| **Sponsor reports** | No | A page, PDF and link for each one |

- **How many stayed until the end** counts people who completed a challenge or redeemed something during or after the last activity on your agenda. It is a minimum: someone who stayed without using the app isn't seen. Without an agenda, or with fewer than 30 people, it doesn't appear.
- You can always see a quiz's results on its challenge's screen, with any plan.
- **All your data is kept.** That is why you can unlock an event after closing it, without losing anything.

**Unlocking an event** (only the owner, once the event is closed). In the locked part of the report:

- **Usar mi cortesía** (use my courtesy unlock): the full report and the sponsor reports for that event open right away. **It isn't given back**, so choose the event carefully.
- **Pedirlo a Pasitos** (ask Pasitos): sends a request, and we reply by email. It counts towards your 3 messages every 24 hours.

It normally stays open with no time limit. If it has an end date, the panel shows it and we email you a few days before. After that you go back to the simple report and **your sponsors' links stop opening**; nothing is deleted.

**Comparing events** only works with events that include that module. The list tells you which ones don't.

### What it includes and what you can do

**What the full report shows:** attendance (people from the list, registrations at the door, how they joined), participation by challenge, place and sponsor (or *by organization*, with its relationship, if not all are sponsors), rewards, points (earned, redeemed, adjusted by hand and expired at closing), results of quizzes and surveys and connection totals (only in the panel; fewer than 5 aren't shown as a number), photos and groups, active people per hour, and the link to the contract on Stellar.

**What you can do:**
- **Ver un tramo** (see a period): filter by a range of hours.
- **Descargar** (download): **PDF** (always the whole event) or **CSV** (what you are looking at).
- **Compartir** (share; only you): creates a **public link** that shows **only totals**, without people's names or data. **You choose what it shows:** only the simple report is selected at first, and you can add activity per hour, the funnel, places or groups. You can change it at any time and keep the same link. You can stop sharing or change the link.
- **Regenerar** (regenerate): rebuilds the report from the saved data.
- Invite a **Financiador** (funder) from *Equipo*: they see the report in the panel and can't change anything.

**Quizzes in the report** are only totals, never what people wrote. They don't appear when you filter by period or in events with fewer than 30 people. You see them in the panel, and each organization sees **only those of its own challenges** in its own report, where quizzes with fewer than 5 answers show no results. **They don't appear in the event's public link, PDF or CSV**, so no organization sees another's. To take the numbers with you, download the Excel file from each challenge's results.

### Checking it on Stellar

Under *Reporte verificable* (verifiable report), anyone with the public link, including each organization's link, can press **Comprobar en Stellar** (check on Stellar). Their browser reads the closing directly from the network and says **how many numbers it compared**, with a table: what the report says, what Stellar says and whether they are the same. It covers each challenge's participations and, in the event's report, the points too. It works the same way in the panel.

- **Reto 7** (challenge 7): next to each name is the number that challenge has on Stellar.
- **Coincide, con anuladas** (matches, with cancellations): Stellar counts every participation, and the report subtracts those you cancelled. The row explains it.
- **Stellar no respondió** (Stellar didn't respond): this says nothing bad about the report. Tap **Reintentar** (try again).
- **No es igual** (not the same): that row comes first, in red. Write to us.
- **¿Qué no está en esta tabla?** (what isn't in this table?): different people, photos and prizes, for example. For the first pilot events, only Pasitos recorded those.
- **Compruébalo tú mismo, fuera de Pasitos** (check it yourself, outside Pasitos): three steps to find the same numbers on stellar.expert, using one of that report's challenges as the example. It is also at [pasitos.com.bo/como-comprobar](https://pasitos.com.bo/como-comprobar) (in Spanish).
- **Detalles técnicos** (technical details): the event's fingerprint, contract and seals, each explained. Seals are made every few minutes, not per person or per point.

The button appears once the closing is on Stellar. The **PDF** also says how to check it: if you share the public link, it includes the QR code.

**The full check:** if the event's sealed data is published, it continues by itself after the totals. It downloads the records **without names** and checks that they are the ones that were sealed, that the QR codes were signed by the event's screens, that limits were respected and that the report's numbers come from them. It takes a few seconds and can be stopped (**Detener**).

- **Did anyone change, add or delete participations afterwards?** *No, nada cambió* (no, nothing changed) is the good answer.
- **Todo coincide** (everything matches): nobody added, deleted or changed a participation after it was sealed.
- **Fewer than 30 people:** it is also green, without the details. With so few people, a time would be enough to recognize someone.
- **Verificación incompleta** (incomplete): the network didn't respond for one part. Tap **Revisar de nuevo** (check again).
- **Sin QR** (without a QR code): participations given by hand, or with a photo, keyword or typed code, are sealed but don't carry a screen's signature. It isn't an error.

**Two more questions,** for events that close with a sealed report (the first pilot events don't have them):

- **Were these challenges this brand's?** Each challenge's name, brand, type and place are sealed when you publish. If you correct one during the event, it is sealed again, and the check says **at what time and how many participations it had**. That is why it is worth checking the names before publishing.
- **Is it the same report as at closing?** The report you share is sealed **in full** at closing, and so is each organization's. If it is corrected later, the check says so, shows what changed and lets people see the sealed data. Logos and authorized photos aren't sealed, because they can change.

**What to tell a sponsor**

| If they ask | Answer |
|---|---|
| What does it prove? | That the numbers didn't change after being saved, every few minutes during the event |
| What doesn't it prove? | What happened before each seal, or that photos or attendees were counted correctly; only that they didn't change |
| What is the fingerprint (*huella*)? | A code that sums up every record of the event. If one changed, the code would be different. The button compares it for you |
| How can I check without your page? | With *Compruébalo tú mismo*, inside the report. To check everything, with the open program [pasitos-verificar](../../../tools/pasitos-verificar/README.md) (instructions in Spanish) |

## 8. Raffles

To raffle a prize, download an Excel list of the people who can take part, with their **name, email, full ID number and phone**. You can do it at any time, even after the event closes. You and your co-organizers can do it.

**Two ways to set up a raffle:**

| Raffle | How to set it up | Where to download it |
|---|---|---|
| **For completing a challenge** (*"among everyone who visited Marca Uno's booth"*) | Nothing else to do: everyone who completed it is in | **Retos** → the challenge's ⋯ → **Descargar lista para sorteo** (download raffle list) |
| **With tickets** (*"exchange 50 points for a ticket"*) | Create a *Raffle ticket* reward. If they must also have completed a challenge, choose it under *Para canjearlo* (to redeem it) | **Catálogo** → the reward's ⋯ → **Descargar lista para sorteo** |

**When downloading, choose how to build the list:**
- **Una fila por persona** (one row per person): each person appears once, with how many times they completed the challenge or how many units they redeemed.
- **Una fila por cada vez** (one row per time): each time is a ticket. Someone who completed the challenge 3 times, or redeemed 3 tickets, appears 3 times, with a **number** for the draw.

**What the file contains:**
- **From a challenge:** the *Cumplieron* (completed) sheet.
- **From a reward:** the *Canjearon* (redeemed) sheet, with confirmed redemptions only. If the reward requires a challenge, also *Cumplen el requisito* (meet the requirement): people who completed it, **whether or not they redeemed the reward**, with a *Canjeó el premio* (yes / no) column.
- **Acerca de** (about): the event, which list it is, when and by whom it was downloaded, and the criteria.
- Cancelled challenges and people removed from the event are **never included**.

**The *Estado del carnet* (ID status) column** explains why an ID number is empty: `No lo registró` (not provided) or `Verificado, número borrado` (verified, number deleted; numbers are deleted 30 days after closing). `Sin verificar` (not verified) means the person typed it and nobody compared it with their card: ask for the card when you hand over the prize.

> ⚠️ **The file contains personal data.** Use it only for that raffle, don't share it (not even with the sponsor) and delete it afterwards. Every download is recorded in the activity log. Any legal permits for the raffle are your responsibility (Terms, section 4).

## 9. Personal data: what you should know

- Attendees' **names and emails** are kept as the event's history.
- **Technical data about phones** (used to detect cheating) is deleted **30 days after closing**.
- **ID numbers** are deleted 30 days after closing; only the fact that they were verified remains. Seeing a full one is recorded in the activity log.
- **Challenge photos** are kept after closing; only those rejected as inappropriate are deleted after 7 days. Attendees see theirs in *Perfil → Mis fotos* (profile → my photos).
- **Quiz and survey answers** are kept. If someone wants theirs deleted, they should write to Pasitos; totals and points don't change.
- **Connections between attendees** are also kept. If someone asks for theirs to be deleted, neither person sees them anymore; totals and points don't change.
- **Which mentor or speaker each person scanned** is kept so points aren't given twice. It is also deleted on request.
- **Guest profiles are public.** Add them only with the person's permission, and correct or delete them if they ask.
- **Downloading the attendee list** or a **raffle list** is recorded in the activity log. Raffle lists are the only file with full ID numbers.
- Never share lists of people through informal channels.

### What Pasitos can do in your event

- **View it, to help you.** Someone from Pasitos can open your panel in read-only mode for 8 hours, and must write down the reason. Your attendees' emails and phone numbers are masked, and their data can't be downloaded.
- **Pause or close it**, only for a serious problem and with a reason. You get an email right away. If it was paused, you or a co-organizer can resume it; closing can't be undone.
- **Download the photos authorized for social media:** only those from people who gave permission.
- **It can't** change your details, challenges or rewards, publish, or move points.

**Where to see it:** *Bitácora* (activity log) records every time Pasitos opened, paused or closed your event, with the person's name and the reason.

## 10. Frequently asked questions

**I can't add another screen or desk.**
You reached your plan's limit. Screens and desks can't be deleted, but they **can be reused**: change the name and place of one you don't need and connect it on another tablet. Or ask for more from *Mi plan*.

**An attendee says they scanned and got no points.**
Check that they are checked in and that the challenge wasn't sold out or outside its schedule. If it really failed, use *Ajustes → Dar por cumplido un reto*.

**Someone says they can't answer a quiz.**
The app tells them why: they need to scan the place's QR code, their time after scanning ran out (they can scan again), the keyword isn't open yet or they used all their attempts.

**An attendee changed phones or cleared their browser.**
Their points are safe on the server. Send them to the door, where staff can give them a new access.

**The wrong reward was handed over, or someone was charged twice.**
The desk can't cancel it. Do it in *Ajustes → Anular un canje*, with the receipt.

**A staff member reached their on-site registration cap.**
Raise it in *Configuración → Reglas y puerta* or in their entry in *Equipo*. The change is recorded in the activity log.

**I set the wrong cap on a published challenge.**
If it is too low, raise it. If it is too high, it can't go down: deactivate the challenge and create another.

**Two screens at a booth show the same challenge.**
If neither has a pinned challenge, they share them out by themselves. If someone pinned the same one on both, change one in *Mis pantallas* or choose *Según la agenda* (follow the agenda).

**A booth has one tablet and three challenges.**
The operator can switch with the screen's **Cambiar reto** button, or open each challenge in its own **tab**. If you don't want it to ask for the PIN each time, untick *Pedir el PIN para cambiar de reto en las pantallas* in *Configuración → Reglas y puerta*.

**A tablet was lost.**
Disconnect it in *Pantallas* or *Mesas* with a reason. Connect another one with a new QR code.

**Something odd is happening and I need time.**
**Pause** the event from *Resumen*. Everyone's points stay safe.
