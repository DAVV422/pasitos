# Contratos de Pasitos

Contratos Soroban (Rust). `evento/` es el contrato de cada evento (HU-102): guarda los topes de los retos, las llaves de las pantallas, la última huella encadenada de los lotes, la huella de la ficha de los retos y la de los reportes. Rechaza un lote fuera de orden, que no encadena o que pasa un tope. **No tiene función de actualización.**

Las huellas se calculan igual que en `libs/firmas`; los dos se prueban con `libs/firmas/vectores/huellas.json`, que genera `pnpm vectores` (un tercer cálculo, en Python).

## Requisitos

- Rust estable con el target `wasm32v1-none` (lo instala `rust-toolchain.toml`).
- **Stellar CLI 25.2 o superior** (`stellar --version`). `soroban-sdk` 29 solo compila a WASM con `stellar contract build`.

## Comandos

| Comando | Qué hace |
|---|---|
| `nx test contrato-evento` | Tests del contrato (`cargo test`) |
| `nx lint contrato-evento` | `cargo fmt --check` y `cargo clippy` |
| `nx build contrato-evento` | Compila el WASM (`stellar contract build`) |
| `pnpm stellar:levantar` | Red local de Stellar en Docker (`http://127.0.0.1:8000/rpc`) |
| `pnpm stellar:cuentas --red local\|testnet` | Cuentas operador y admin de prueba, fondeadas con Friendbot. Las llaves quedan en la configuración de Stellar CLI del equipo, nunca en el repositorio |
| `pnpm contrato:instalar --red local\|testnet` | Compila, sube el WASM e imprime `STELLAR_WASM_HASH` |
| `pnpm contrato:probar --red local\|testnet` | Despliega una instancia de prueba y llama a `version()` |

## Versiones instaladas en testnet

El WASM se instala una vez por versión. Cada evento crea su instancia desde este hash.

| Versión | Fecha | `STELLAR_WASM_HASH` |
|---|---|---|
| 2 (vigente) | 2026-12-28 | `16dc55bc0ab848bf63cadc851b2cc76f15a78249845578db87c67b012418a7de` |
| 1 (eventos piloto) | 2026-11-14 | `a19525a85de6ae78a39c5c765e13d1bf77d23f15c7d69f528375bb24cbc68451` |

**Hay un solo contrato** (D61): el código anterior no se mantiene. Está en el historial de git (commit `765f4c7`), y su hash queda para reconocer a los eventos piloto, que se verifican con sus transacciones.

## Instalar un cambio

1. **Sin ningún evento abierto** en ese servidor: el trabajador llama siempre al contrato vigente, y uno publicado antes podría no cerrar.
2. `pnpm contrato:instalar --red testnet`. El hash se suma a esta tabla y a `CODIGOS_CONOCIDOS` (`libs/verificacion`), antes de publicar el primer evento.
3. `pnpm contrato:probar --red testnet`. **La primera instancia de un código paga además ~7 XLM** por mantenerlo ~31 días. Pasa el tope del trabajador: sin este paso, el primer evento no se publica.
4. Cambiar `STELLAR_WASM_HASH` en el servidor y reiniciar el trabajador.

El código de la versión 2 ya está extendido en testnet hasta fines de junio de 2027.
