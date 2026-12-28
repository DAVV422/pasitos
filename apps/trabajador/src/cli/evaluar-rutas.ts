/**
 * Acredita una vez las rutas completadas (T-M403) y los cupos de las encuestas (HU-M409), sin levantar el trabajador entero. Lo usan las
 * pruebas de punta a punta, donde no corre el trabajador.
 */
import { createConexion } from '@pasitos/db';
import { RELOJ_SISTEMA } from '../comun/reloj';
import { loadTrabajadorConfig } from '../config/trabajador.config';
import { CuposEncuestaService } from '../eventos/cupos-encuesta.service';
import { EvaluarRutasService } from '../eventos/rutas.service';

async function main(): Promise<void> {
  const config = loadTrabajadorConfig();
  const conexion = createConexion(config.DATABASE_URL_SISTEMA, { max: 2 });
  try {
    const cupos = await new CuposEncuestaService(conexion.db).processPendientes();
    const { dadas } = await new EvaluarRutasService(conexion.db, RELOJ_SISTEMA).processPendientes();
    process.stdout.write(`Rutas acreditadas: ${dadas}. Cupos de encuestas: ${cupos.dadas}\n`);
  } finally {
    await conexion.pool.end();
  }
}

main().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exit(1);
});
