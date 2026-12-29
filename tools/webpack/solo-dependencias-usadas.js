const { existsSync, readFileSync } = require('node:fs');
const { join } = require('node:path');

const NOMBRE = 'SoloDependenciasUsadas';

/** `@scope/paquete/ruta` → `@scope/paquete`. */
function toPaquete(pedido) {
  return pedido
    .split('/')
    .slice(0, pedido.startsWith('@') ? 2 : 1)
    .join('/');
}

/** Lo que una librería pide tener instalado al lado, salvo lo opcional. */
function listPeers(paquete, raiz) {
  const archivo = join(raiz, 'node_modules', paquete, 'package.json');
  if (!existsSync(archivo)) return [];
  const { peerDependencies = {}, peerDependenciesMeta = {} } = JSON.parse(
    readFileSync(archivo, 'utf8'),
  );
  return Object.keys(peerDependencies).filter((p) => !peerDependenciesMeta[p]?.optional);
}

/**
 * Deja en el `package.json` del build solo las librerías que el programa usa (Reglas generales §8).
 *
 * Nx suma también las que importan las **pruebas** de las libs internas: así llegó al servidor el SDK de
 * Stellar con el API, que no lo usa. Quedan las que carga el código compilado, las declaradas en el
 * `package.json` del proyecto y las que esas exigen (`peerDependencies`).
 */
class SoloDependenciasUsadas {
  apply(compiler) {
    const { sources, Compilation, ExternalModule } = compiler.webpack;
    const raiz = join(__dirname, '../..');
    compiler.hooks.thisCompilation.tap(NOMBRE, (compilation) => {
      compilation.hooks.processAssets.tap(
        // Después de que Nx arma el package.json.
        { name: NOMBRE, stage: Compilation.PROCESS_ASSETS_STAGE_SUMMARIZE },
        () => {
          const asset = compilation.getAsset('package.json');
          if (!asset) throw new Error(`${NOMBRE}: el build no generó el package.json`);
          const paquete = JSON.parse(asset.source.source().toString());

          const propio = join(compiler.context, 'package.json');
          const declaradas = existsSync(propio)
            ? Object.keys(JSON.parse(readFileSync(propio, 'utf8')).dependencies ?? {})
            : [];
          const cargadas = [...compilation.modules]
            .filter((m) => m instanceof ExternalModule)
            .map((m) => toPaquete(m.userRequest));

          const usadas = new Set();
          const pendientes = [...declaradas, ...cargadas];
          while (pendientes.length > 0) {
            const nombre = pendientes.pop();
            if (usadas.has(nombre) || !paquete.dependencies[nombre]) continue;
            usadas.add(nombre);
            pendientes.push(...listPeers(nombre, raiz));
          }

          const quitadas = Object.keys(paquete.dependencies).filter((d) => !usadas.has(d));
          if (quitadas.length === 0) return;
          for (const nombre of quitadas) delete paquete.dependencies[nombre];
          compilation.updateAsset(
            'package.json',
            new sources.RawSource(`${JSON.stringify(paquete, null, 2)}\n`),
          );
          compilation
            .getLogger(NOMBRE)
            .info(`Sin uso, fuera del package.json: ${quitadas.join(', ')}`);
        },
      );
    });
  }
}

module.exports = { SoloDependenciasUsadas };
