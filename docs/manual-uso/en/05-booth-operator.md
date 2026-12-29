# Booth operator guide

> **Who it is for:** the people who run the **QR screens** of a booth or room, with the **Operador de stand** role. For example, someone from a sponsor's team.
> **Where you work:** your booth's **tablet or monitor** (`/sala`) and, on your phone, **Mis pantallas** (my screens) in the panel (`/admin`).
> **Back to the index:** [User guides](README.md) · **En español:** [Manual del operador de stand](../05-operador-de-stand.md)

## 1. Your role

Your booth or room has a **screen** (a tablet or a monitor) that shows the **QR code of the current challenge**. People scan it with the Pasitos app and earn points.

You make sure the screen works well:

- it is on, connected and visible;
- you **pause** the QR code if needed;
- you **generate another QR code** right away if you suspect someone photographed it;
- you **change the challenge** if your place has more than one at a time;
- and you check your screens' scan **history**.

If the organizer put you in charge of an **awarded challenge** (one without a QR code, such as *"Did the booth demo"*), you also **grant it yourself** from your phone: see [Granting a challenge](#6-granting-a-challenge).

**You only see and control the screens assigned to you, and only grant the challenges you are in charge of.** You can't create challenges, connect screens, correct points or see the rest of the panel.

## 2. Before you start

### What the organizer gives you

- The **screen, already connected** to your place, or a **connection QR code or link** to connect it yourself (the QR code expires in 2 minutes; the link in 24 hours, and it works once).
- The **4-digit PIN** for the screen's controls. **Keep it:** it isn't shown again.
- An email invitation to the **panel**, so you can use *Mis pantallas* on your phone.

### Connecting the tablet (if it is up to you)

1. Open the QR code or link on the tablet, **in Chrome or Safari**.
2. The screen says **Pantalla de sala · Conectada** (room screen, connected).
3. **Tap the screen once** to make it full screen.
4. It shows your place's challenge by itself, following the agenda.

### Opening Mis pantallas on your phone

1. Open the team invitation email and set your password (the link expires in 7 days).
2. On your phone, go to `/admin/entrar`, open the event and tap **Mis pantallas**.

### Checklist before opening

- [ ] The tablet is **plugged in** or fully charged. The screen stays on while the app is open.
- [ ] It is where people can see it and get close: **the QR code can be read from up to about 3 meters**.
- [ ] It shows the challenge's QR code, or *En espera* (waiting) with the time of the next one.
- [ ] You tested the controls' **PIN**.
- [ ] You can see your screen in **Mis pantallas** on your phone.

## 3. What the screen shows

```
┌────────────────────────────────────────────────┐
│                                                │
│     Visita el stand Kodara · +20 pts           │  ← the challenge
│                                                │
│              ███████████████                   │
│              ██   QR   ████                    │
│              ███████████████                   │
│                                                │
│     Reto 1 de 3                                │  ← challenge 1 of 3
│         cambia en 0:24        47 personas      │  ← changes in 0:24 · 47 people
│                      [ Cambiar reto (3) ] [🔒] │  ← change challenge / controls
└────────────────────────────────────────────────┘
```

- **In the center:** the large QR code, the challenge's name and its points. If your place has 2 or more challenges at once, it says *Reto 1 de 3* below the name.
- **Depending on the challenge's mode:**
  - **Por tiempo** (timed): a countdown. The QR code **changes by itself** every 15, 30 or 60 seconds. Many people can scan the same one while it is valid.
  - **De un solo uso** (single use): the first person to scan it wins, and a new one appears right away.
  - **Bajo demanda** (on demand): no QR code until you tap **Mostrar QR** (show QR). See [The controls](#4-the-controls).
  - **Para los primeros en llegar** (first to arrive): *"Quedan 3 de 10"* (3 of 10 left). When it is full, it says the first 10 are already in and shows no QR code. To open another round, tap **Generar otro** (generate another).
  - **A quiz that requires scanning:** *"Escanea para responder"* (scan to answer). That QR code doesn't give points; it opens the challenge on the person's phone.
- **Below the QR code**, if the organizer turned it on: *"¿No puedes escanear? Escribe 7K2 Q9M"* (can't scan? type this code). People who can't use the camera tap **Escanear → Ingresar código** (scan → enter code) in their app.
- **At the bottom:** a live count of people who completed it. It flashes with each one.
- **In a corner:** the **Cambiar reto (3)** button (only if your place has 2 or more challenges) and a small padlock button that opens the controls.

**States it can show:**

| State | What it means | What you do |
|---|---|---|
| **En espera** (waiting) | No challenge is active at your place right now; it shows when the next one starts | Nothing. It changes by itself |
| **En pausa** (paused) | You or the organizer paused the QR code | **Reanudar** (resume) when it is time |
| **Presta atención. El QR aparece cuando se diga la palabra clave.** | The challenge has a keyword you haven't opened yet | Open it when it is said (see [Opening the keyword](#opening-the-keyword)) |
| **¡Ya puedes escribir la palabra clave!** | It is open. The screen never shows the word | Nothing. It closes by itself after 5 minutes |
| **Se está preparando** (being prepared) | The organizer just created the challenge, and it is being registered on Stellar | Wait: the QR code appears by itself |
| **Este reto ya entregó todos sus premios** | The challenge reached its cap | Tell the organizer, in case they want to raise it |
| **Pausamos un momento** | The organizer paused the whole event | Wait until they resume it |
| **El evento no está en curso** | It hasn't opened yet, or it has closed | Nothing |
| **Contador sin conexión. El QR sigue funcionando.** | The tablet lost its internet connection | The QR code still works, and the count catches up later. Check the wifi |
| **Esta pantalla se desconectó** | The organizer disconnected it | Ask for a new connection link |

## 4. The controls

You can use them **on the tablet**, with the PIN, or **on your phone**, in *Mis pantallas*.

| Control | What it does | When to use it |
|---|---|---|
| **Mostrar QR** (show QR; only for *on demand* challenges) | Shows a QR code for **one person**, for **60 seconds**. Tapping it again replaces it with a new one | Someone earned it: they answered the trivia or finished the workshop |
| **Generar otro ahora** (generate another now) | Cancels the current QR code **immediately** and shows a new one | You saw someone photograph the QR code, or suspect it is going around on WhatsApp |
| **Pausar** (pause) | Hides the QR code and cancels it | The talk hasn't started, you need to clear the line, or the demo ended |
| **Reanudar** (resume) | Shows a new QR code | To accept scans again |
| **Cambiar reto** (change challenge) | Chooses which challenge it shows, if your place has more than one active. *Según la agenda* (follow the agenda) returns to automatic | The person in front of you wants another challenge, or things aren't following the agenda |

> **Grace period:** when the QR code changes by itself, the previous one still works for 5 seconds, for anyone who scanned right at the change. When **you** generate another or pause, **there is no grace period**: the previous one stops working at once.

### Showing the QR code to someone who earned it

1. On the tablet, tap the **padlock**, enter the **PIN** and tap **Mostrar QR**. You can also tap it in *Mis pantallas* on your phone, without a PIN.
2. Ask the person to scan it. They have 60 seconds, counted on the screen.
3. When it is used or time runs out, the screen goes back to waiting.

The tablet always asks for the PIN, because each QR code gives points. If the challenge reached its cap, the button is off and tells you why. Pausing, generating another or changing the challenge cancels the QR code on display. Anyone who scans an expired or replaced code is told to ask for a new one.

### Opening the keyword

At some talks, people earn points by typing a word the speaker says. If the organizer set it up that way, **you open that moment**:

1. Open **Mis pantallas** on your phone. The challenge with its keyword appears above your place's screens.
2. When the speaker says the word, tap **Abrir por 5 minutos** (open for 5 minutes). The screen announces it and, if the challenge requires scanning, shows the QR code.
3. If people need more time, tap **Dar 5 minutos más** (5 more minutes). To finish early, tap **Cerrar** (close). Otherwise it closes by itself.

You don't see the word in the panel: the speaker says it.

### On the tablet

**Pausing and generating another** (always with the PIN):

1. Tap the **padlock button** in the corner.
2. Enter the **controls' PIN**.
3. Tap the control you need.
4. Tap **Cerrar**. The controls close by themselves after **30 seconds** without use, so nobody in the audience can touch them.

**Changing the challenge** (in one tap):

1. Tap **Cambiar reto (3)**, at the bottom, next to the padlock.
2. If the organizer kept the PIN for changing challenges, enter it. If they removed it, the list appears directly.
3. Tap the challenge you want to show. The new QR code appears right away. The list says which one is *En esta pantalla* (on this screen), which is *En la pantalla 7* (on another screen of your place; you can still choose it) and which is *Agotado* (sold out; can't be chosen).
4. **Según la agenda** returns to automatic. The list closes by itself after 30 seconds without use.

> **Several screens at your place:** if you don't pin a challenge, they share them out and each shows a different one. If you pin one on a screen, the others stop showing it.

**When a challenge sells out** (it reached its participation cap):

- The screen stops showing the QR code and says *«Reto agotado. Llegó a su límite de participación.»*. **It doesn't change by itself**: it stays that way until you decide.
- The **Cambiar reto** button gets bigger. Tap it to show another challenge, or leave the notice so people know that one is over.
- The panel tells you on your phone: *«Trivia Marca Uno» se agotó (Stand 4).*
- If the organizer raises the cap, the screen returns to the QR code by itself.

**Opening another challenge in another tab** (to keep each challenge in its own tab and switch between them):

1. In **Cambiar reto**, tap **Otra pestaña** (another tab) next to the challenge.
2. If the organizer kept the PIN for changing challenges, it is asked here too.
3. A new browser tab opens, already connected, with that challenge's QR code. Switch tabs to show the one people ask for.
4. If the browser says it blocked a pop-up, the screen shows you a link: tap it, or allow pop-ups for the page.

Each tab is one more screen of your place and appears under yours in *Mis pantallas*. You can have up to **5 open tabs** per screen. **Closing the browser tab doesn't close it in the system** (it stays *sin contacto*, no contact): close it in *Mis pantallas* with **Cerrar**. They all close when the event closes.

> **Don't give the PIN to anyone** outside the booth's team. The screen faces the public.

### On your phone (Mis pantallas)

Your screens are **grouped by place**, with their tabs below. Each place says how many challenges are scheduled now and how many screens are connected. It warns you if a challenge **isn't on any screen** or **two screens show the same one** (which may be on purpose).

Each screen shows:
- its **number**, **name** and status (*Mostrando QR*, *En pausa*, *Agotado*, *En espera*);
- the **challenge** on display and how many times it was awarded out of its cap (*"34 de 100"*); *Fijado* (pinned) if someone chose it by hand;
- the buttons **Generar otro**, **Pausar** / **Reanudar** and the selector to **change the challenge** (sold-out ones can't be chosen);
- on tabs, **Cerrar** (asks for confirmation). Closed tabs are hidden; **Ver cerradas** shows them.

It is the easiest way to control the screen **without walking up to it** or showing the PIN.

## 5. Your screen's history

In **Mis pantallas**, tap **Historial** (history):

- **Accepted** and **rejected scans, with the reason**: *vencido* (expired), *ya completado* (already completed), *ya usado* (already used), *QR no válido* (invalid), *fuera de horario* (outside its schedule), *sin check-in*, *agotado* (sold out), *tanda completa* (round full). Accepted scans also say how many used the typed code.
- **Every QR code the screen showed:** from when until when, for which challenge and how it ended (expired, used, paused, *invalidado por* someone).

**How to read it:**
- **Many *sin check-in*:** people who didn't go through the door. Send them to the entrance.
- **Many *vencido* right after each change:** a sign that someone is sending **photos of the QR code**. Use **Generar otro** more often or tell the organizer.
- **Many *ya completado*:** people trying to scan twice. A few are normal.

Your actions (pausing, generating another) are recorded with your name.

## 6. Granting a challenge

Some challenges have no QR code. You grant them when the person has done what was asked: the demo, the trivia, a photo with the team. You only see the challenges the organizer put you in charge of.

1. On your phone, open the panel, open the event and tap **Dar un reto** (grant a challenge), under *En vivo* (live).
2. If you have more than one challenge, choose which one to grant. With only one, it opens directly.
3. Tap **Escanear Mi entrada** (scan their pass) and point at the QR code in the person's app (at the top of **Perfil**). If they can't show it, tap **Buscar** and type their name or code (`A-0123`).
4. Check that the **name** belongs to the person in front of you.
5. You can add a **note** (such as *"Did the full demo"*). The organizer sees it in the history.
6. Tap **Dar +20 puntos** (give +20 points). You see *"Listo ✓"* (done) with their new balance, and the points reach their app right away.
7. Tap **Siguiente persona** (next person): the camera opens again.

**If it can't be granted, the screen tells you why:**

| Message | What you do |
|---|---|
| *Ya tiene este reto* (already has it) | Nothing: each person can earn it as many times as the challenge allows, usually once |
| *Todavía no marcó su asistencia* (not checked in yet) | Ask them to go through the door first and come back |
| *Este reto ya entregó todos sus cupos* (cap reached) | Tell the organizer, in case they want to raise it |
| *Todavía no le toca este reto* (not their turn for it) | They are doing a route in order and skipped ahead. Ask them: **Prefiere los puntos** (take the points and lose the route) or **Prefiere seguir la ruta** (keep the route; it isn't granted now) |
| *Llegó al máximo de puntos por persona* (maximum points reached) | Nothing: the event has a maximum per person |
| *Su registro está cancelado* (registration cancelled) | Ask them to talk to the organizer |
| *Este reto no está a tu cargo* (not your challenge) | The organizer must add you as responsible for it in Retos |
| *El evento no está en curso* (event not running) | Challenges are granted only while the event is open and not paused |

Each challenge you grant is recorded with **your name**, the time and the note. If you chose the wrong person, tell a co-organizer, who can correct it in *Ajustes*.

## 7. What people will ask you

| They say… | What you answer |
|---|---|
| *"It tells me to go to the door"* | They have no check-in. They should go to the entrance, then come back and scan |
| *"It says the code changed"* | They scanned right at the change, or an old photo. Ask them to scan the screen again |
| *"It says I already completed this challenge"* | Each person completes it as many times as it allows, usually once |
| *"It says the challenge opens at 17:00"* | It has a schedule. Ask them to come back then |
| *"It says the challenge already gave out everything"* | It reached its cap. Tell the organizer, in case they want to raise it |
| *"It says the first people are already in"* | The round is full. If you run another, tell them to be ready |
| *"My camera can't read the QR code"* | Ask them to get closer, clean the camera or raise their phone's brightness. If a code appears below the QR code, they can type it in **Escanear → Ingresar código**. If it still fails, a co-organizer can grant the challenge by hand |
| *"I scanned and got nothing"* | Ask them to check their **Historial** in the app. If it really failed, a co-organizer can correct it |

**Scanning a photo sent by someone else doesn't work:** the QR code changes and the old one is rejected. If someone tries, don't argue; the system simply rejects it.

## 8. Good practice

- Keep the tablet **plugged in** and visible, without strong reflections.
- **Don't let the public touch the tablet.** If you need to change something, use your phone. If the organizer removed the PIN for changing challenges, anyone who taps **Cambiar reto** can change it, so keep an eye on the screen.
- If you see someone **photograph the QR code** to send it, tap **Generar otro**.
- If the tablet is lost or breaks, **tell the organizer right away** so they can disconnect it.
- Before granting a challenge, **check the name** on your phone: it must be the person in front of you.
- Challenges **with a QR code** can't be granted from your phone. If someone couldn't scan because of a real problem, a co-organizer handles it.
