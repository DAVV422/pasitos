# @pasitos/verificacion

Lee de Stellar el cierre de un evento y lo compara con su reporte (T-M411). Corre en el navegador de quien mira el reporte y en Node, **directo contra la red**: no pasa por el servidor de Pasitos.

- **Sin dependencias.** El SDK de Stellar pesa cientos de KB: `xdr.ts` lee solo los tipos que usa el contrato, y las pruebas lo comparan con el SDK.
- **No responder no es no coincidir.** Si la red falla, el resultado es `sin_respuesta`.
- **Las anuladas:** el contrato cuenta todas las participaciones y el reporte descuenta las anuladas. `selladas = reporte + anuladas`.
- Al instalar una versión nueva del contrato, su hash se suma a `CODIGOS_CONOCIDOS`. Los anteriores no se quitan (D61).

## Comandos

| Comando | Qué hace |
|---|---|
| `nx test verificacion` | Tests |
| `nx lint verificacion` | Lint |

## Reglas

Las del repositorio: [AGENTS.md](../../AGENTS.md) y [docs/09-desarrollo/](../../docs/09-desarrollo/README.md).
