# Términos y condiciones de Pasitos

> **Estado:** 📝 versión beta, **antes de constituir la empresa** · ✅ 1.5 vigente · 🔍 conviene una revisión legal antes de los eventos con público abierto y al constituirse · **Última revisión:** 2026-12-28
> ✅ **1.5 vigente desde el 28/12/2026** (T-M404, `VERSION_TERMINOS = 'beta-2026-12-28'`): suma los **cuestionarios y las encuestas** (§1 y §3). Va junto con la [política 1.6](04-politica-de-privacidad.md).
> ✅ **1.4 vigente desde el 27/12/2026** (`VERSION_TERMINOS = 'beta-2026-12-27'`): el menú de la app que se llamaba *Mi cuenta* ahora dice **Perfil** (§2 y §5). No cambia ninguna regla. Va junto con la [política 1.5](04-politica-de-privacidad.md).
> ✅ **1.3 vigente desde el 11/12/2026** (HU-M210, `VERSION_TERMINOS = 'beta-2026-12-11'`): suma los **sorteos**. §4: qué es un sorteo en Pasitos, quién entra (quien cumplió un reto o canjeó un premio, sin trampa) y que las reglas, el premio y los permisos son del organizador. §7: cómo usa el equipo una lista para sorteo. §10: Pasitos no organiza los sorteos. Va junto con la [política 1.4](04-politica-de-privacidad.md). Se publicó en el mismo commit que HU-M210, sin aviso aparte a los asistentes.
> ✅ **1.2 aprobada el 02/12/2026:** Pasitos pasa de **piloto a beta** (el piloto fue la Expo Fitness); para los asistentes sigue siendo gratis y las condiciones con cada organizador se acuerdan con el equipo (§1 y §10). §5: las fotos se ven y se descargan en *Mis fotos* y ya no se borran a los 30 o 90 días (solo las inapropiadas). Va junto con la [política 1.3](04-politica-de-privacidad.md).
> ✅ **1.1 aprobada el 19/11/2026.** Escrita para que **no dependa de una razón social ni de una dirección**: el responsable es el equipo del proyecto, y el §13 dice qué pasa cuando Pasitos se constituya. La [sección final](#textos-cortos-para-la-app) tiene los textos que se muestran en la app.
> **Lo que va entre llaves** (`{correoContacto}`, `{sitio}`, `{vigenteDesde}`) se completa solo con [`libs/dominio/src/legal/config.ts`](../../libs/dominio/src/legal/config.ts): para cambiar el correo o la fecha no hace falta tocar este texto ni las páginas. Después de cambiar este texto: `pnpm legal`.

---

**Versión:** beta 1.5 · **Vigente desde:** {vigenteDesde}

Estos términos explican las reglas para usar Pasitos. Al vincular tu celular a un evento, al registrarte con el QR de un evento o al aceptar una invitación para formar parte de su equipo, los aceptas junto con la [Política de privacidad](04-politica-de-privacidad.md).

## 1. Qué es Pasitos y quiénes somos

Pasitos es una plataforma web para eventos. En ella:
- los **organizadores** arman su evento, sus retos y su catálogo de premios;
- los **asistentes** ganan **puntos** por participar (por ejemplo, escaneando el QR de una charla, mandando una foto o respondiendo una encuesta) y los canjean por productos dentro del evento;
- los **sponsors y financiadores** reciben un reporte de la participación.

**Pasitos es un proyecto en etapa beta:** ya se usa en eventos reales y sigue en desarrollo. Lo hace un equipo de personas en Bolivia y **todavía no es una empresa constituida.** Mientras dure la beta, quien presta el servicio es **el equipo del proyecto Pasitos** ("Pasitos" o "nosotros"), al que puedes escribir a **{correoContacto}**.

**Para los asistentes, Pasitos es gratuito.** Las condiciones con cada organizador se acuerdan con el equipo de Pasitos para cada evento. **La plataforma no recibe pagos:** nadie paga nada dentro de la app.

Pasitos es la herramienta. **Cada evento lo organiza y lo controla su organizador.**

## 2. Tu acceso al evento

1. **Tu celular se vincula a tu entrada,** con el enlace de tu invitación, con el QR que te da el registrador en la puerta o con el QR de registro del evento. Desde ese momento, ese navegador es tu llave para el evento.
2. **Una entrada, un dispositivo.** Si vinculas otro, el anterior deja de funcionar.
3. **Cuida tu acceso:** no compartas tu enlace de invitación ni tu celular desbloqueado. Quien tenga tu dispositivo vinculado puede usar tus puntos.
4. **Si pierdes el acceso** (cambiaste de celular, borraste el navegador o se te acabó la batería), pide un acceso nuevo en la puerta. Tus puntos no se pierden.
5. **Si ves algo raro** en *Perfil → Mi dispositivo*, toca **No fui yo** y acércate a la puerta.
6. **Los puntos se ganan después del check-in,** si el evento lo pide: primero pasa por la puerta para que registren tu llegada.
7. **Los datos que escribes tienen que ser tuyos y verdaderos.** Si te registras con el QR del evento, usa tu nombre real y, si el evento lo pide, tu carnet de identidad.

## 3. Los puntos

- **No son dinero.** No se compran, no se venden, no se cambian por dinero y no tienen valor fuera del evento.
- **Son personales:** no se pueden transferir a otra persona.
- **Valen solo en el evento** que los entregó y **vencen al cierre del evento**. Los puntos sin canjear se pierden.
- Cada reto tiene sus reglas (horario, cuántas veces se puede completar, cupo, si es solo para un grupo), que define el organizador.
- **En los cuestionarios** cuentan los intentos y el tiempo que marca el servidor. Una encuesta se responde una sola vez y no se cambia después de enviarla. Si el reto ya entregó todos sus puntos, puedes responder igual, sin sumar.
- **Los premios dependen del stock** que puso el organizador. Si un producto se agota, no se puede reclamar después.
- El organizador puede **corregir** puntos por errores, o **anular** puntos y canjes obtenidos con trampa. Cada corrección queda registrada con su motivo.

## 4. Canjes y sorteos

- El canje se confirma cuando **tu celular y la pantalla de la mesa muestran el mismo comprobante** (por ejemplo, `C-4821`). La mesa entrega el producto solo si ve el comprobante en su propia pantalla.
- Algunos premios **piden tu carnet** en la mesa, o son **solo para un grupo** del evento.
- Un canje confirmado no se deshace por arrepentimiento. Si hubo un error (por ejemplo, te entregaron otro producto), la mesa lo resuelve con el organizador.
- **Los productos y su calidad son responsabilidad del organizador o del sponsor que los entrega,** no de Pasitos.

**Sorteos.** Algunos eventos sortean premios entre quienes **completaron un reto** o **canjearon un premio** (por ejemplo, un boleto para el sorteo).
- **Entras en el sorteo si cumples la condición** que puso el organizador. No hay que hacer nada más.
- **No entras** si tus puntos o canjes se anularon por trampa, o si el organizador te sacó del evento.
- **Para hacer el sorteo y entregarte el premio,** el organizador recibe una lista con tu nombre, tu correo, tu celular y tu carnet, como explica la [Política de privacidad](04-politica-de-privacidad.md#6-con-quién-compartimos-tus-datos). Para entregarte el premio puede pedirte que muestres tu carnet.
- **El sorteo lo organiza el organizador, no Pasitos:** qué se sortea, cuándo, cómo se elige a quien gana, cómo se avisa y cómo se entrega. También es responsable de los permisos que pida la ley para hacer el sorteo.

## 5. Las fotos de los retos

Algunos retos se completan **mandando una foto**.
- **La foto tiene que ser tuya** (la sacaste tú o tienes permiso de quien la sacó) y corresponder al reto.
- **Si aparecen otras personas,** mándala solo si están de acuerdo. **Si aparecen menores de edad, solo con el permiso de sus padres o tutores.**
- No se permiten fotos con desnudos, violencia, contenido ofensivo o que dañen a alguien. El equipo del evento puede **rechazarlas** y, si son inapropiadas, avisar al organizador.
- **El equipo del reto y el organizador ven tu foto** para darte los puntos.
- **Usarla en redes es aparte:** solo si lo autorizas al mandarla. Algunos retos piden esa autorización para participar; el reto lo dice antes de que mandes la foto. Puedes **retirar la autorización** cuando quieras en *Perfil → Mis fotos*: no se usa en las publicaciones que vengan. Lo que ya se publicó antes de que la retires lo maneja el organizador.
- **Tus fotos las ves y las descargas** en *Perfil → Mis fotos*, también después del evento. Las inapropiadas se borran del servidor después del cierre; las demás se guardan, como dice la [Política de privacidad](04-politica-de-privacidad.md#7-cuánto-tiempo-los-guardamos).

## 6. Juego limpio

No está permitido:
- compartir fotos o capturas de los QR para que otros ganen puntos sin estar presentes;
- tener o usar más de una entrada, o usar la entrada de otra persona;
- registrarte con un nombre o un carnet que no son tuyos;
- mandar como tuya la foto de otra persona;
- usar programas, bots, emuladores o cualquier truco para ganar puntos;
- intentar acceder a cuentas, datos o funciones que no te corresponden, o alterar el funcionamiento de Pasitos;
- usar capturas viejas de un comprobante para pedir otro producto.

Para detectar trampas, Pasitos registra datos técnicos de tu dispositivo (ver la [Política de privacidad](04-politica-de-privacidad.md#3-datos-técnicos-de-tu-dispositivo)). Si hay trampa, el organizador puede **anular los puntos y canjes obtenidos así** y **desactivar tu acceso** al evento. Pasitos puede bloquear el acceso a la plataforma en casos graves.

## 7. Si formas parte del equipo de un evento

Si el organizador te invita como coorganizador, registrador, operador de mesa, operador de stand o financiador:
- **Tu cuenta es personal.** Usa tu propia contraseña y no la compartas.
- **Usa los datos de los asistentes solo para el evento.** No los copies, no los descargues sin permiso y no los uses para otros fines. **El carnet de una persona lo ves solo para compararlo con su documento.**
- **Registra solo a personas reales que están en el evento.** Cada registro, check-in, vinculación, verificación, ajuste, revisión de fotos y canje queda en la bitácora con tu nombre.
- **Las fotos que descargas para redes** son solo las que sus autores autorizaron. Antes de publicar una, revisa que la autorización siga vigente.
- **Las listas para sorteos** (solo el organizador y el coorganizador las descargan) tienen el carnet completo y el celular de las personas. **Úsalas solo para ese sorteo y para entregar el premio:** no las compartas (tampoco con sponsors), no las uses para otros fines y **bórralas cuando termine el sorteo**. Cada descarga queda en la bitácora con tu nombre.
- **No te des puntos a ti mismo** ni a conocidos fuera de las reglas del evento.
- El organizador o Pasitos pueden quitarte el acceso en cualquier momento.

**El organizador** es responsable de tener permiso para cargar los datos de sus invitados (por ejemplo, que se inscribieron a su evento) y de cómo usa el reporte, las fotos y las listas para sorteos.

## 8. El registro en Stellar

Pasitos guarda una **huella** de los movimientos de cada evento en **Stellar**, una red pública. Sirve para que cualquiera pueda comprobar que los números del reporte no fueron alterados. **Esa huella no contiene datos personales y no se puede borrar.** Durante la beta se usa la **red de pruebas de Stellar (testnet)**, y los asistentes no necesitan ni reciben una billetera.

## 9. Disponibilidad

- Pasitos funciona por internet. **Necesitas conexión** para ganar y canjear puntos. Si la red del lugar falla, algunas acciones pueden demorarse o no estar disponibles por un rato.
- **Pasitos está en versión beta:** ya se usa en eventos reales, pero sigue en desarrollo y **puede tener fallas**.
- Hacemos lo posible para que funcione sin interrupciones, pero **no podemos garantizarlo**. Si algo falla durante el evento, el organizador puede corregir los puntos de quienes resultaron afectados.
- Podemos pausar la plataforma por mantenimiento o seguridad. Evitamos hacerlo durante un evento en curso.

## 10. Responsabilidad

- Pasitos **no organiza los eventos ni los sorteos.** No responde por lo que pasa en el evento, por los premios, por los sorteos y sus resultados, por las fotos que publique el organizador ni por lo que decida.
- Pasitos **no responde** por puntos perdidos por compartir tu dispositivo o tu enlace, ni por problemas de tu celular, tu navegador o tu conexión.
- **La beta se ofrece tal como está,** y es gratuita para los asistentes. Lo que se acuerde con un organizador para su evento rige entre él y Pasitos. En la medida en que lo permita la ley, Pasitos no responde por daños indirectos, como la pérdida de una oportunidad o de un premio, por fallas de la plataforma.
- Nada de esto limita la responsabilidad que la ley no permite limitar, como la que nace de actuar con mala fe.

## 11. Cambios a estos términos

Podemos actualizar estos términos. La nueva versión se publica con su fecha, y las anteriores siguen disponibles. Si el cambio es importante, lo avisamos en la app o por correo. **Los cambios no afectan a un evento que ya está en curso.**

## 12. Ley aplicable

Estos términos se rigen por las leyes del **Estado Plurinacional de Bolivia**. Si tienes un reclamo, escríbenos primero a **{correoContacto}**: lo vamos a intentar resolver de buena fe. Si no se resuelve, puedes acudir a las autoridades competentes de Bolivia.

## 13. Si Pasitos se constituye como empresa

Cuando Pasitos se constituya como empresa, esa empresa **asumirá el servicio y estos compromisos**, incluidos los de la Política de privacidad. Te lo avisaremos y publicaremos una versión nueva con su razón social y sus datos. **Ese cambio no reduce tus derechos** ni cambia en tu contra lo que aceptaste sin avisarte antes.

## 14. Contacto

**Equipo del proyecto Pasitos** · {correoContacto} · Sitio: {sitio}.

---

## Textos cortos para la app

Estos textos aparecen en la app y en el panel, cada uno con un enlace al documento completo.

**Al vincular el celular o al registrarse con el QR del evento** (antes del botón **Entrar**):
> Al entrar aceptas los *Términos* y la *Política de privacidad*. Tus puntos no son dinero, son solo tuyos y vencen al cerrar el evento. Registramos datos técnicos de tu celular **solo para evitar trampas**, y los borramos 30 días después del evento.

*Términos* y *Política de privacidad* son enlaces a los documentos completos. No hay casillas ni otros datos que completar.

**Al mandar una foto** (junto a la casilla de autorización, que ya está en la app):
> Acepto que el organizador de {evento} y Pasitos usen esta foto en sus redes y su difusión del evento. Si en la foto hay menores de edad, la mando con el permiso de sus padres o tutores.

**En el registro en la puerta** (pantalla del registrador, antes de **Generar QR de asistente**):
> Informa a la persona: *"Vamos a registrar tu nombre (y tu correo y tu celular, si el evento los pide) para este evento. Al escanear, vas a ver los términos en tu celular."*

**Al aceptar una invitación al equipo:**
> Al aceptar, te comprometes a usar los datos de los asistentes solo para este evento y a registrar únicamente a personas reales que estén presentes. Todas tus acciones quedan registradas. *Términos* · *Política de privacidad*
