/** `pasitos-verificar` (HU-403 §5): ver README.md. */
import { runPrograma } from '../../libs/verificacion/src/cli/programa';

void runPrograma(process.argv.slice(2)).then(({ codigo, texto }) => {
  (codigo === 1 ? process.stderr : process.stdout).write(texto);
  process.exitCode = codigo;
});
