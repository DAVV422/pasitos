/**
 * Regenera los reportes guardados de versiones anteriores a `VERSION_REPORTE` (T-M102 §4).
 *
 *   pnpm reportes:regenerar --comparar            # (por defecto) solo compara, no escribe
 *   pnpm reportes:regenerar --escribir            # actualiza los que no tienen diferencias en v1
 *   pnpm reportes:regenerar --forzar <eventoId>   # fuerza un evento revisado a mano
 */
import { parseArgs } from 'node:util';
import { createConexion } from '@pasitos/db';
import { loadTrabajadorConfig } from '../config/trabajador.config';
import { regenerateReportes } from '../reportes/regenerar-reportes.service';

async function main(): Promise<number> {
  const { values } = parseArgs({
    options: {
      comparar: { type: 'boolean', default: false },
      escribir: { type: 'boolean', default: false },
      forzar: { type: 'string' },
    },
  });
  const config = loadTrabajadorConfig();
  const conexion = createConexion(config.DATABASE_URL_SISTEMA, { max: 2 });
  try {
    const resumen = await regenerateReportes(conexion.db, {
      escribir: Boolean(values.escribir),
      forzarEventoId: values.forzar ?? null,
    });
    for (const r of resumen.resultados) {
      if (r.estado === 'con_diferencias') {
        process.stdout.write(`[DIFERENCIAS] ${r.slug} (${r.eventoId}):\n`);
        for (const d of r.diferencias) process.stdout.write(`  - ${d}\n`);
      } else {
        process.stdout.write(`[${r.estado.toUpperCase()}] ${r.slug} (${r.eventoId})\n`);
      }
    }
    process.stdout.write(
      `Revisados: ${resumen.revisados}, actualizados: ${resumen.actualizados}, con diferencias: ${resumen.conDiferencias}\n`,
    );
    return resumen.conDiferencias > 0 && !values.forzar ? 1 : 0;
  } finally {
    await conexion.pool.end();
  }
}

main()
  .then((codigo) => process.exit(codigo))
  .catch((error: unknown) => {
    process.stderr.write(`Error: ${error instanceof Error ? error.message : String(error)}\n`);
    process.exit(1);
  });
