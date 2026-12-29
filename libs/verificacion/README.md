# @pasitos/verificacion

Comprueba un reporte contra Stellar (HU-403). Corre en el navegador de quien mira el reporte y en Node, **directo contra la red** y sin la base de Pasitos.

| Función | Qué hace |
|---|---|
| `readCierre` y `compareConCierre` | Leen el cierre del contrato y comparan los totales (T-M411) |
| `verifyReporte` | Los siete pasos, con los lotes públicos (T-M413), y dos más si el reporte se selló al cerrar (HU-M431) |
| `buildRaizFicha`, `sealReportes` y sus pruebas | La ficha de los retos y los reportes que se sellan (T-M416 y T-M417). Las usa también el trabajador |

`verifyReporte` recibe de dónde leer:

- **Los archivos** (`FuenteArchivos`): `createFuenteHttp` (el API) o `createFuenteArchivos` (una carpeta).
- **El contrato** (`FuenteContrato`): `createFuenteRed` (RPC y Horizon).

La usan el botón del reporte (`libs/ui`, en un Web Worker), `pnpm stellar:verificar` y [`pasitos-verificar`](../../tools/pasitos-verificar/README.md).

- **Sin el SDK de Stellar,** que pesa cientos de KB: `xdr.ts` lee solo los tipos que usa el contrato, y las pruebas lo comparan con el SDK.
- **No responder no es no coincidir.** Si la red falla, el paso queda en `sin_respuesta`. `no_disponible` es lo que no se publica para proteger a las personas.
- **Las anuladas:** el contrato cuenta todas las participaciones y el reporte descuenta las anuladas. `selladas = reporte + anuladas`.
- **Los textos** de cada paso se muestran tal cual. Un reto ajeno va solo con su número.
- Al cambiar el contrato, su hash se suma a `CODIGOS_CONOCIDOS`. El de los eventos piloto no se quita: es lo único de ese código que hace falta (D61).
- **Corregido no es que no coincide.** Si el reporte se volvió a armar después del cierre, el paso 9 queda en `corregido` y dice qué cambió.

## Comandos

| Comando | Qué hace |
|---|---|
| `nx test verificacion` | Tests |
| `nx lint verificacion` | Lint |

## Reglas

Las del repositorio: [AGENTS.md](../../AGENTS.md) y [docs/09-desarrollo/](../../docs/09-desarrollo/README.md).
