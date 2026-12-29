# Costos de red

> **Estado:** ✅ vigente para la v1 (D22) · costos medidos en testnet el 2026-12-28 · **Última revisión:** 2026-12-28
> La cobertura de estos costos con cada plan está en Economía unitaria *(interno)*.

## 1. Cómo cobra Stellar

| Concepto | Qué es | Orden de magnitud |
|---|---|---|
| **Comisión base** | 100 stroops por operación | 0,00001 XLM |
| **Comisión de recursos** (llamadas a contratos) | Según CPU, lecturas, escrituras, tamaño y eventos | De milésimas a centésimas de XLM por llamada |
| **Rent** | Cada dato guardado en un contrato paga por el tiempo que vive (TTL) | Se cobra al crear o extender un dato |

Con el libro anclado (D22) **no hay cuentas de asistentes, así que tampoco hay reservas ni trustlines.**

> **Los números exactos hay que medirlos,** no suponerlos. `simulateTransaction` devuelve el costo de cada llamada antes de enviarla.

## 2. El costo ya no depende de la cantidad de asistentes

| Momento | Transacciones |
|---|---|
| Publicación (evento + retos) | ~1–10 |
| Llaves de las pantallas | 1 por pantalla, o 1 en total si se registran en lote |
| Anclaje | **12 por hora de evento** (una cada 5 min, solo si hubo movimientos) |
| Cierre | 1–2 |

**Ejemplo: un evento de 1 día con 10 horas de actividad** → unas **135 transacciones**, sean 50 o 5 000 asistentes. Con un precio de ejemplo de $0,30 por XLM:

| Escenario de costo por transacción | Costo por evento |
|---|---|
| Bajo: 0,001 XLM | ~$0,04 |
| Alto: 0,05 XLM | ~$2 |

Comparado con el modelo del MVP (unas 4 800 transacciones para 400 asistentes, más ~800 XLM bloqueados en reservas), la diferencia es de dos órdenes de magnitud. Además, deja de crecer con el evento.

## 3. Costos medidos en testnet

Medido el **2026-12-28** en testnet con `pnpm stellar:medir --red testnet` (HU-104), con el contrato de T-M415 (WASM de 17 658 bytes) y cuentas descartables. La comisión cobrada incluye la base y la de recursos; la estimada es la que pide la simulación antes de enviar. La última columna es la medición anterior.

| Operación | Cobrada (stroops) | Cobrada (XLM) | Estimada (stroops) | ¿Crea datos nuevos (rent)? | El 14/11 (XLM) |
|---|---|---|---|---|---|
| Instalar el WASM (una vez) | 20 659 704 | 2,0660 | 23 758 645 | Sí (el código) | — (ya estaba) |
| **Crear la primera instancia del código** (1 reto) | 71 172 499 | 7,1172 | 81 852 034 | Sí (2), y extiende el código ~31 días | — |
| Crear la instancia con 10 retos | 1 505 701 | 0,1506 | 1 733 199 | Sí (11) | 0,0958 |
| Crear la instancia con 50 retos | 5 864 246 | 0,5864 | 6 736 505 | Sí (51) | 0,3736 |
| `add_pantallas` con 10 llaves | 1 754 172 | 0,1754 | 2 018 846 | Sí (10) | 0,1113 |
| `set_ficha` la primera vez | 110 014 | 0,0110 | 130 784 | No (agranda la instancia) | — |
| `set_ficha` al corregirla | 3 988 | 0,0004 | 8 853 | No | — |
| `anchor` con 1 reto en los conteos | 37 482 | 0,0037 | 47 092 | No | 0,0006 |
| `anchor` con 10 retos en los conteos | 52 431 | 0,0052 | 62 041 | No | 0,0021 |
| `anchor` con 50 retos en los conteos | 119 215 | 0,0119 | 129 678 | No | 0,0088 |
| `close` con 10 retos | 516 824 | 0,0517 | 597 936 | No (actualiza la instancia) | 0,0299 |
| Extender ~6 meses un contrato cerrado (instancia, 10 retos y 10 pantallas) | 18 491 667 | 1,8492 | 21 269 519 | No | 1,1057 |
| Extender ~6 meses el código (WASM) | 439 318 742 | 43,9319 | 505 220 977 | No. Se paga una vez para **todos** los eventos | ~24,9 |

**Qué se aprende:**
- **Casi todo subió ~60 %, también lo que no cambió** (`add_pantallas`). La causa no se midió por separado: puede ser la tarifa de la red. Por eso se vuelve a medir antes de mainnet.
- **Lo caro es crear datos, no anclar.** Crear el contrato y registrar las pantallas pagan el rent de cada dato nuevo.
- **La primera instancia de un código nuevo paga ~7 XLM** y pasa el tope del trabajador. Se crea una de prueba al instalar ([contracts/README](../../contracts/README.md#instalar-un-cambio)).
- **El costo de `anchor` crece con los retos que tuvieron movimientos en el lote**, no con los asistentes: con 50 retos escribe unos 8 KB.
- **Sellar la ficha de los retos cuesta centavos:** 0,011 XLM la primera vez y menos de 0,001 cada corrección.
- **Mantener un contrato cerrado** con todos sus datos cuesta ~1,8 XLM cada 6 meses. Sin extenderlo, sus datos se archivan unos 31 días después del último uso. Los eventos reales se extienden 6 meses al cerrar (D59); además, la evidencia del evento se guarda aparte (HU-105).

**Topes del sellador (HU-104 §2), con esta medición:** `STELLAR_COMISION_MAX_STROOPS` = 1 000 000 para `anchor` (unas 8 veces el más caro medido) y `STELLAR_COMISION_MAX_PREPARACION_STROOPS` = 10 000 000 para crear el contrato, sumar retos, registrar pantallas y sellar la ficha (1,5 veces la instancia con 50 retos). El cierre y su ficha no tienen tope: se envían igual y el cierre alerta.

**Estimación por evento con estos valores** (10 retos, 10 pantallas, 10 horas con anclaje cada 5 minutos):

| Parte | XLM |
|---|---|
| Crear el contrato, registrar las pantallas y sellar la ficha | 0,34 |
| 120 `anchor` | 0,63 |
| Cierre | 0,05 |
| **Total del evento** | **~1,02** (unos USD 0,31 con el XLM a USD 0,30) |
| Mantenerlo 6 meses más (D59, solo eventos reales) | +1,85 |

Queda dentro del rango de §2. La configuración de comisiones de testnet suele seguir a la de mainnet, pero **se vuelve a medir antes de pasar a mainnet**.

## 4. Cómo controlamos el costo

| # | Medida | Cuándo |
|---|---|---|
| 1 | Nosotros pagamos todas las comisiones; los asistentes y organizadores nunca necesitan XLM | v1 |
| 2 | Tope de comisión por transacción en el sellador | v1 |
| 3 | No se ancla si en esos 5 minutos no hubo movimientos | v1 |
| 4 | Datos mínimos en el contrato: huellas y contadores, nunca textos | v1 |
| 5 | Presupuesto de red mensual y alerta al 80 %, en la consola de plataforma | v1 |
| 6 | Si un evento muy grande lo pide, anclar cada 10 minutos en lugar de 5 | Después |

**Por qué no hacemos todo off-chain:** sería todavía más barato, pero el financiador tendría que confiar en nuestra base de datos. La huella en Stellar es lo que hace que el reporte se pueda comprobar.

## 5. Variante Feria (fuera de la v1)

Los pagos con saldo en dólares (USDC) sí serían una transacción por pago, porque es dinero real que tiene que estar on-chain. Ese costo lo cubre la comisión del plan Feria (2–3 % de las ventas).
