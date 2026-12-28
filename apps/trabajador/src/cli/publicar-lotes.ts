/**
 * Publica los lotes de los eventos ya cerrados (T-M412), o de uno. Se puede repetir: lo que ya está
 * publicado queda igual.
 *
 *   pnpm lotes:publicar                  # todos los cerrados en Stellar
 *   pnpm lotes:publicar --evento <slug>  # uno
 */
import { parseArgs } from 'node:util';
import { createConexion } from '@pasitos/db';
import { AlertasEnLogs } from '../comun/alertas-operacion';
import { RELOJ_SISTEMA } from '../comun/reloj';
import { loadTrabajadorConfig } from '../config/trabajador.config';
import { LotesPublicosService } from '../evidencia/lotes-publicos.service';
import { SelladorRepository } from '../sellador/sellador.repository';

async function main(): Promise<number> {
  const { values } = parseArgs({ options: { evento: { type: 'string' } } });
  const config = loadTrabajadorConfig();
  const conexion = createConexion(config.DATABASE_URL_SISTEMA, { max: 2 });
  try {
    const repositorio = new SelladorRepository(conexion.db);
    const servicio = new LotesPublicosService(
      repositorio,
      new AlertasEnLogs(RELOJ_SISTEMA),
      config.ARCHIVOS_DIR,
    );
    const eventos = (await repositorio.listEventosSellados()).filter(
      (e) => !values.evento || e.slug === values.evento,
    );
    if (values.evento && eventos.length === 0) {
      throw new Error(`"${values.evento}" no existe o todavía no cerró en Stellar`);
    }
    let fallas = 0;
    for (const { id, slug } of eventos) {
      const { detalle, lotes, rechazados } = await servicio.publishLotes(id);
      const como = detalle === 'completo' ? 'con el detalle' : 'solo los hashes (evento pequeño)';
      process.stdout.write(`${slug}: ${lotes} lotes, ${como}\n`);
      for (const { numero, motivo } of rechazados) {
        fallas++;
        process.stdout.write(`  Lote ${numero} sin publicar: ${motivo}\n`);
      }
    }
    return fallas > 0 ? 1 : 0;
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
