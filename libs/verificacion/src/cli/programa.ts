import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import {
  createFuenteArchivos,
  createFuenteHttp,
  createFuenteRed,
  formatResultado,
  getNombreLote,
  NOMBRE_EVIDENCIA,
  NOMBRE_MANIFIESTO,
  NOMBRE_REPORTE,
  SinDetalle,
  SinRespuesta,
  verifyReporte,
  type FuenteArchivos,
  type FuenteContrato,
} from '../index';

export const USO = `Verifica un reporte de Pasitos contra Stellar, sin pasar por su página.

  pnpm pasitos-verificar <enlace del reporte>
  pnpm pasitos-verificar <enlace del reporte> --guardar <carpeta>
  pnpm pasitos-verificar --carpeta <carpeta>

  --guardar   además, descarga los archivos para poder comprobarlos otro día
  --carpeta   verifica archivos ya descargados, sin pedirle nada a Pasitos
  --rpc       otro servicio RPC de Stellar
  --horizon   otro servicio Horizon de Stellar

Termina con 0 si coincide, 2 si quedó incompleta o el reporte se corrigió después de sellarse, y 1 si
no coincide o no se pudo comprobar.
`;

/** `…/reporte/<token>` o `…/reporte/sponsor/<token>` → la ruta de sus datos en el API. */
export function toBaseApi(enlace: string): string | null {
  let url: URL;
  try {
    url = new URL(enlace);
  } catch {
    return null;
  }
  const partes = /^\/reporte\/(sponsor\/)?([A-Za-z0-9_-]{43})\/?$/.exec(url.pathname);
  if (!partes || !/^https?:$/.test(url.protocol)) return null;
  const tipo = partes[1] ? 'reportes-sponsor' : 'reportes';
  return `${url.origin}/api/v1/publico/${tipo}/${partes[2]}`;
}

export interface OpcionesPrograma {
  readonly fetch?: typeof fetch;
  /** Solo en las pruebas: un contrato en memoria. */
  readonly contrato?: FuenteContrato;
}

/** Devuelve el código de salida y el texto, sin escribir nada en la terminal. */
export async function runPrograma(
  args: readonly string[],
  opciones: OpcionesPrograma = {},
): Promise<{ codigo: number; texto: string }> {
  let leidos;
  try {
    leidos = parseArgs({
      args: [...args],
      allowPositionals: true,
      options: {
        carpeta: { type: 'string' },
        guardar: { type: 'string' },
        rpc: { type: 'string' },
        horizon: { type: 'string' },
      },
    });
  } catch (error) {
    return { codigo: 1, texto: `${error instanceof Error ? error.message : ''}\n\n${USO}` };
  }
  const { values, positionals } = leidos;
  const base = toBaseApi(positionals[0] ?? '');
  if (!values.carpeta && !base) return { codigo: 1, texto: USO };

  const conFetch = opciones.fetch ? { fetch: opciones.fetch } : {};
  const archivos = values.carpeta
    ? createFuenteCarpeta(values.carpeta)
    : createFuenteHttp(base ?? '', conFetch);
  try {
    if (values.guardar) await saveArchivos(archivos, values.guardar);
    const resultado = await verifyReporte({
      archivos: values.guardar ? createFuenteCarpeta(values.guardar) : archivos,
      contrato:
        opciones.contrato ??
        createFuenteRed({
          ...conFetch,
          ...(values.rpc ? { rpcUrl: values.rpc } : {}),
          ...(values.horizon ? { horizonUrl: values.horizon.replace(/\/$/, '') } : {}),
        }),
    });
    const { contrato, wasmHash, estado } = resultado;
    const texto = [
      `Contrato: ${contrato}`,
      `Código (wasmHash): ${wasmHash ?? 'la red ya no lo tiene'}`,
      'Para compararlo, compílalo: tools/pasitos-verificar/README.md',
      '',
      formatResultado(resultado),
    ].join('\n');
    return { codigo: { coincide: 0, corregido: 2, parcial: 2, no_coincide: 1 }[estado], texto };
  } catch (error) {
    if (error instanceof SinDetalle) {
      return {
        codigo: 1,
        texto: 'Los datos sellados de este evento todavía no están publicados.\n',
      };
    }
    const motivo =
      error instanceof SinRespuesta
        ? 'no se pudo leer el reporte. Revisa el enlace: puede que ya no se comparta'
        : error instanceof Error
          ? error.message
          : String(error);
    return { codigo: 1, texto: `No se pudo comprobar: ${motivo}.\n` };
  }
}

function createFuenteCarpeta(carpeta: string): FuenteArchivos {
  return createFuenteArchivos(async (nombre) => {
    try {
      return await readFile(join(carpeta, nombre), 'utf-8');
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
      throw error;
    }
  });
}

async function saveArchivos(archivos: FuenteArchivos, carpeta: string): Promise<void> {
  await mkdir(carpeta, { recursive: true });
  const save = (nombre: string, contenido: unknown) =>
    writeFile(join(carpeta, nombre), `${JSON.stringify(contenido)}\n`, 'utf-8');
  const manifiesto = await archivos.getManifiesto();
  if (!manifiesto.detalle) throw new SinDetalle();
  await save(NOMBRE_MANIFIESTO, manifiesto);
  for (let n = 1; n <= manifiesto.lotes; n++) {
    const lote = await archivos.getLote(n);
    if (lote) await save(getNombreLote(n), lote);
  }
  const evidencia = manifiesto.conEvidencia ? await archivos.getEvidencia() : null;
  if (evidencia) await save(NOMBRE_EVIDENCIA, evidencia);
  const datos = manifiesto.sellado ? await archivos.getDatosReporte?.() : null;
  if (datos) await save(NOMBRE_REPORTE, datos);
}
