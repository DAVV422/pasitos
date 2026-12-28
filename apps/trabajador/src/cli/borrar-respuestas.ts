/**
 * Borra a pedido lo que una persona respondió en los cuestionarios de un evento (T-M404 §3). Sin
 * `--confirmar` solo dice qué borraría.
 *
 *   pnpm respuestas:borrar <slug-del-evento> <código> [--confirmar]
 */
import { createConexion } from '@pasitos/db';
import { loadTrabajadorConfig } from '../config/trabajador.config';
import { BorrarRespuestasService } from '../privacidad/borrar-respuestas.service';

async function main(): Promise<void> {
  const argumentos = process.argv.slice(2);
  const confirmar = argumentos.includes('--confirmar');
  const [evento, codigo] = argumentos.filter((a) => !a.startsWith('--'));
  if (!evento || !codigo) {
    throw new Error('Uso: pnpm respuestas:borrar <slug-del-evento> <código> [--confirmar]');
  }
  const conexion = createConexion(loadTrabajadorConfig().DATABASE_URL_SISTEMA, { max: 1 });
  try {
    const r = await new BorrarRespuestasService(conexion.db).run({ evento, codigo, confirmar });
    process.stdout.write(
      `${r.evento}: ${String(r.respuestas)} respuestas en ${String(r.retos.length)} cuestionarios.\n`,
    );
    process.stdout.write(
      r.borrado
        ? 'Borradas. Sus puntos y los totales no cambian.\n'
        : r.retos.length === 0
          ? 'No hay nada que borrar.\n'
          : 'No se borró nada. Para borrarlas, agrega --confirmar.\n',
    );
  } finally {
    await conexion.pool.end();
  }
}

main().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exit(1);
});
