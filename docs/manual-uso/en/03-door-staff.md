# Door staff guide

> **Who it is for:** the people working the event's **door**, with the **Registrador** role.
> **Where you work:** the **Puerta** (door) screen of the panel (`/admin`), **on your phone**.
> **Back to the index:** [User guides](README.md) · **En español:** [Manual del registrador](../03-registrador.md)

## 1. Your role

You are the first face of the event. At the door you:

- **check in** each person: **without check-in, nobody earns points**;
- **link the phone** of anyone who hasn't opened the app yet;
- **register people who aren't on the list**, if the organizer allowed it;
- **give a new access** to anyone who changed phones or lost theirs;
- handle **"No fui yo"** (it wasn't me) reports;
- and, if the event uses them, **verify ID cards** and **activate accounts** with your sign-up QR code.

**You can't** adjust points, cancel redemptions, undo a check-in, see the activity log or download the attendee list. For those, call a co-organizer.

## 2. Before you start

1. Open the team invitation email and tap the link (it expires in 7 days). Set your password.
2. **On your phone**, go to `/admin/entrar` and sign in with your email and password. Use **Chrome or Safari**.
3. Open the event and tap **Puerta** in the menu.
4. **Test the camera**: tap *Escanear entrada* (scan pass) and accept the permission.

**On the day, bring:**
- your phone **fully charged**, plus a charger or power bank;
- good signal or the event's wifi;
- a bright screen, because people will scan QR codes from it.

## 3. The door screen

```
┌────────────────────────────────────┐
│ Puerta              87 presentes de 140 │  ← 87 of 140 present
│ [ Verificar carnet ]                │  ← verify ID, if the event uses it
│ [ Activar cuentas con mi QR ]       │  ← if you were given a sign-up QR
│ ⚠ Avisos «No fui yo»                │  ← only if there are open reports
│ Te quedan 12 registros en la puerta │  ← registrations left, if capped
│                                     │
│ [ Escanear entrada ]  [ Buscar ]    │  ← scan pass / search
│ [ + Registrar a alguien nuevo ]     │  ← register someone new
└────────────────────────────────────┘
```

The goal is about **5 seconds** per person when they already have their pass. After you check someone in, the screen goes back to the start by itself.

## 4. What to do in each case

### Case 1 · The person has their pass on their phone (the fastest)

For people who opened their invitation before the event.

1. Ask them to open **Perfil** (profile) in the Pasitos app. **Mi entrada** (my pass) is at the top, with their QR code.
2. Tap **Escanear entrada** and point at the QR code.
3. Their **entry** opens: **compare the name with the person**.
4. Tap **Marcar presente** (mark as present). They can now earn points.

If the camera can't read the code, tap **Buscar por nombre** (search by name).

### Case 2 · Finding the person

For people who can't find their pass, have no battery or need more help.

1. Tap **Buscar** (search) and type **at least 3 letters** of the name, or their **code** (`A-0231`) or email.
2. If two people have the same name, check the code and the masked email.
3. Open the entry and tap **Marcar presente**.

**If they were already present**, the entry says *"Presente desde las 10:42 · lo marcó Luis"* (present since 10:42, marked by Luis). It isn't counted twice.

### Case 3 · Linking a phone (attendee QR)

For people on the list who **don't have Pasitos on their phone yet**.

1. Find the person and open their entry.
2. Tap **Generar QR de asistente** (generate attendee QR).
3. A large QR code appears with a **2-minute countdown**, and a **short link** below as a backup.
4. Ask them to scan it **with their phone's normal camera**. They don't need to download anything. If the camera doesn't read QR codes, they can type the short link in their browser.
5. Their phone shows *"Hola, [name]"*. They read the notice and tap **Entrar** (enter).
6. Your screen shows **"Vinculado ✓"** (linked) with the phone model and time. **They are checked in automatically.**
7. **Compare:** their phone must say *«Hola, [their name]»*. If it shows another name, someone else scanned the code. Generate a new one (see case 5).
8. Tap **Listo** (done).

**If the QR code expired**, tap **Generar otro** (generate another). Each code works **only once**.

> 💡 **Turn up your screen's brightness** so it is easier to read.

### Case 4 · Registering someone who isn't on the list

Only appears if the organizer turned on on-site registration.

1. Tap **Registrar a alguien nuevo** (register someone new).
2. Enter their **Nombre y apellido** (full name, required). If the event asks for them, also enter their **email**, **phone** and **ID number**. Required fields are the ones not marked *opcional*.
3. Before saving, the system may ask *"¿Es alguna de estas personas?"* (is it one of these people?). If they were already on the list, **choose them** instead of creating another entry.
4. Save. The person is **present** right away, and it is recorded that **you** registered them.
5. Continue with **case 3** from step 2 to link their phone.

If they gave an email address, they receive a *"Te registraste en…"* (you signed up for…) message with their code. They don't need to confirm anything.

**Registration cap:** if the organizer set one, you see *"Te quedan N registros en la puerta"* (you have N registrations left). At zero, it tells you to ask a co-organizer to raise it.

### Case 5 · Giving a new access (linking again)

For people who say *"I changed phones"*, *"I cleared my browser"*, *"my phone died and I'm using my sister's"* or *"my pass says it was opened on another phone"*.

1. Find the person. Their entry shows the **current device**, the **linking history** and, if the team did something with them (cancelled challenges, removed them), the section **Lo que se hizo** (what was done).
2. Tap **Generar acceso nuevo** (generate new access).
3. Choose the reason: **Cambió de celular** (changed phones), **Borró los datos del navegador** (cleared browser data), **Lo vinculó otra persona** (someone else linked it) or **Otro** (other; explain briefly).
4. Tap **Generar el QR** and continue as in case 3.
5. When the new phone is linked, **the previous one stops working immediately**. **Their points don't change**: they are on the server, not on the phone.

> ⚠️ Each new link is recorded with your name, and the attendee sees it in their history. Do this **only with the person in front of you**, after comparing their name.

**If they were removed from the event:** their entry shows **Sacada del evento** (removed) and the reason, and tells you to ask a co-organizer to readmit them. You can't check them in either. Don't argue about the reason; call a co-organizer.

### Case 6 · A person without a phone

1. Find them or register them.
2. Tap **Marcar presente**.
3. Tap **Imprimir tarjeta** (print card): a card with their name and attendee code.

With their code, the team can grant them challenges and redemptions by hand.

### Case 7 · "No fui yo" reports

When attendees see something they don't recognize in their app (a device, an attempt, a redemption), they tap **No fui yo** and we ask them to go to the door. You see the report **at the top**, in red:

*"Valeria Quispe · A-0231 · No reconoce un dispositivo · 10:45"* (doesn't recognize a device)

1. Tap **Atender** (handle). The report is now yours, so nobody else takes it (others see *"Lo está atendiendo…"*).
2. When the person arrives, **compare the name** and go through the history in their entry with them.
3. Choose:
   - **Revincular** (link again): gives their phone a new access and cancels the other one (case 5).
   - **Descartar** (dismiss): if they recognize the change. Write a note.
   - **Pasar a un coorganizador** (pass to a co-organizer): if they **don't recognize a redemption**. You can't cancel redemptions.

If nobody handles a report within 10 minutes, it is marked **Esperando** (waiting) and gets a higher priority for the organizer.

### Case 8 · Activating accounts with your QR code (events without a list)

If the organizer assigned you a **sign-up QR code**, you see **Activar cuentas con mi QR** (activate accounts with my QR).

1. Tap it. Your phone shows a full-screen QR code that **changes every 30 seconds**.
2. The person scans it with their camera, enters their name (and email or ID, if asked) and is in. They create their account in seconds without being on the list.
3. Your screen says *"Activaste 23 · te quedan 7"* (you activated 23, 7 left) and shows the latest accounts.

It is useful for walking around and bringing people in. If you have more than one QR code, choose which one to show. Tap **Salir** (exit) to go back to the door screen.

**If the QR code says it is no longer active:** it was cancelled, reached its cap or is outside its schedule. Tell the organizer.

### Case 9 · Verifying an ID card

Only if the event verifies IDs. Tap **Verificar carnet** (verify ID).

1. Ask for the person's **Mi entrada** and scan it, or find them by name or code.
2. You see their name and **the ID number they entered**. **Compare it with their physical card.**
3. Choose:
   - **✓ Coincide, verificar** (matches, verify): adds the verification points and locks the ID number.
   - **Corregir y verificar** (correct and verify): if they didn't enter it or got it wrong, correct it from the physical card. The correction is recorded in the activity log.
   - **No coincide** (doesn't match): if it belongs to someone else. Write a note. No points are added.
4. Their phone shows *"Carnet verificado ✓"* with the points. Tap **Siguiente persona** (next person).

**An ID can be verified only once per event.** If it was already verified on another account, the system tells you which one and doesn't let you verify it again.

You see the full ID number **only on this screen**. Everywhere else you see only the last digits.

## 5. What people will ask you

| They say… | What you do |
|---|---|
| *"I scan and it tells me to go to the door"* | They have no check-in. Mark them as present (case 1 or 2) |
| *"I opened the invitation and it doesn't recognize me"* | They probably opened it inside Gmail, WhatsApp or Instagram. Generate an attendee QR (case 3) and have them open it in **Chrome or Safari** |
| *"My pass says it was opened on another phone"* | Link it again (case 5), with a reason |
| *"My phone died"* | Their points are safe. Link another phone or, if they have none, print their card |
| *"There are two of us and only one phone"* | One browser is one person. The second person uses another browser on the phone, or their printed card |
| *"I didn't get the points for a challenge"* | You can't adjust points. Call a co-organizer |
| *"I was charged for something I didn't get"* | Ask them to tap **No fui yo** in their app, then pass the report to a co-organizer |
| *"I was in incognito mode and closed the tab"* | Link it again, in a normal window |
| *"My app says «Ya no participas en este evento»"* (you are no longer in this event) | The team removed them. Their entry shows the reason. If they say it is a mistake, call a co-organizer |

## 6. Good practice

- **Always compare the name with the person** before checking them in or linking a phone.
- **Don't leave your phone unlocked** and unattended: it can be used to check people in and link phones.
- Don't take screenshots of entries or share names or emails.
- Everything you do is recorded **with your name**. If you register or relink many people in a row, the organizer gets an alert. That is normal with a long line, but it will be reviewed.
- With a long line, suggest **a separate one for people who aren't on the list**, because they take the longest.

**Reference times per person:**

| Case | Time |
|---|---|
| Has their pass on their phone | ~5 s |
| Needs their phone linked at the door | 20–30 s |
| Not on the list: registration and linking | 40–60 s |
