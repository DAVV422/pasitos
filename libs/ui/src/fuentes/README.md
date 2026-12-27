# Tipografías

Las dos fuentes de la marca (T-M305), servidas desde el propio dominio. Las dos son libres (OFL 1.1): las licencias están al lado.

| Archivo | Uso | Pesos |
|---|---|---|
| `inter-v1.woff2` | Texto | Variable, de 400 a 800 |
| `plus-jakarta-sans-v1.woff2` | Títulos y números grandes | Variable, de 600 a 800 |

- Salen de `@fontsource-variable/inter` y `@fontsource-variable/plus-jakarta-sans` 6.0.0, con el archivo `latin-wght-normal`.
- Están recortadas con `fontTools` a Latin-1, comillas, guiones, viñeta, puntos suspensivos y `€`. Lo que falta (`✓`, `→`, otros alfabetos) lo pone la letra del dispositivo.
- Conservan los números tabulares (`tnum`).
- **Si cambias un archivo, cambia también su versión** (`-v2`): el nombre no lleva hash y el navegador puede tener guardado el anterior. El nombre está en `estilos/tipografias.css` y en el `index.html` de cada app.
