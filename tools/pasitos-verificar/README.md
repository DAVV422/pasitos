# pasitos-verificar

Comprueba un reporte de Pasitos contra Stellar **sin confiar en la página de Pasitos**. Hace lo mismo que el botón del reporte, con el mismo código ([libs/verificacion](../../libs/verificacion/README.md)), pero lo corres tú y lo puedes leer.

## Usarlo

Necesitas Node 24.15 o superior y pnpm. No hacen falta `.env`, base de datos ni llaves.

```bash
git clone https://github.com/DAVV422/pasitos.git && cd pasitos
pnpm install
pnpm pasitos-verificar https://<dominio>/reporte/<token>
```

Sirve el enlace del reporte de un evento y el de una organización (`/reporte/sponsor/<token>`).

| Opción | Para qué |
|---|---|
| `--guardar <carpeta>` | Además, descarga los archivos |
| `--carpeta <carpeta>` | Verifica los archivos guardados. No le pide nada a Pasitos |
| `--rpc <url>` y `--horizon <url>` | Usar otros servicios de Stellar |

| Termina con | Significa |
|---|---|
| `0` | Todo coincide |
| `2` | Incompleta: la red no respondió, o se usó la copia que guardó Pasitos |
| `1` | No coincide, o no se pudo comprobar |

## Qué comprueba

1. El contrato del evento está cerrado y su código es uno de los publicados.
2. Los datos de cada sello dan su raíz.
3. Los sellos se encadenan, en orden, hasta la huella final que guardó el contrato.
4. Cada sello es el que recibió Stellar en su transacción.
5. Cada QR lo firmó una pantalla registrada en el contrato.
6. Ningún reto pasó su tope, nadie superó sus veces y todos tenían su ingreso.
7. Las sumas dan los totales sellados y los del reporte.

**Lo que no puede comprobar:**

- En un evento de menos de 30 personas se publican solo los hashes: faltan las firmas y las veces por persona.
- En los retos de conexión no se sabe cuántas personas distintas hubo.
- Una participación sin QR está sellada, pero no lleva la firma de una pantalla.
- Que nadie cambió un dato **antes** de sellarlo. Los sellos salen cada pocos minutos.
- Los nombres de los retos: en Stellar van solo sus números.

## Comprobar el código del contrato

El programa imprime el `wasmHash` del contrato. Para compararlo, compila el código como dice [contracts/README.md](../../contracts/README.md) y calcula el SHA-256 del archivo `.wasm`.

## Comprobar un sello a mano

Con `--guardar`, cada sello queda en `lote-NNN.json`:

| Campo | Qué es |
|---|---|
| `movimientos` | Lo que se selló. En un evento pequeño va `hojas`, con sus hashes |
| `raiz` | La raíz Merkle de los movimientos |
| `conteos` | Pares `[reto, participaciones]`, ordenados por reto |
| `huellaAnterior`, `huella` | La cadena |
| `tx` | La transacción de Stellar que lo selló |

1. **Hoja** de cada movimiento: `SHA-256(0x00 ‖ JSON canónico)`, con el JSON según [RFC 8785](https://www.rfc-editor.org/rfc/rfc8785).
2. **Raíz:** se juntan de a dos con `SHA-256(0x01 ‖ izquierda ‖ derecha)`. Si queda uno solo, sube sin cambios.
3. **Huella:** `SHA-256("PASITOS-LOTE-v1" ‖ idHash ‖ u32(lote) ‖ huellaAnterior ‖ raiz ‖ conteos)`. Los números van en 4 bytes, big-endian. `idHash` está en `verificacion.json`.
4. **Génesis**, la `huellaAnterior` del primero: `SHA-256("PASITOS-GENESIS-v1" ‖ idHash)`.
5. Abre `https://stellar.expert/explorer/testnet/tx/<tx>`: los argumentos de `anchor` son el número, `huellaAnterior`, `raiz` y `conteos`.
6. La última `huella` es la `huella_final` de la transacción de cierre (`close`).

El código de estos cálculos está en [libs/firmas](../../libs/firmas/README.md), con sus vectores de prueba.
