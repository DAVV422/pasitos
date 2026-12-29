import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Logger } from '@nestjs/common';
import { CATEGORIAS_AJUSTE, UMBRAL_EVENTO_PEQUENO } from '@pasitos/dominio';
import { buildEventoIdHash, encodeUtf8, equalBytes, sha256, toHex } from '@pasitos/firmas';
import { getNombreLote, type ArchivoLote, type DetalleLotes } from '@pasitos/verificacion';
import type { AlertasOperacionPort } from '../comun/alertas-operacion';
import { buildContenidoLote } from '../sellador/contenido-lote';
import type { FilaLote, SelladorRepository } from '../sellador/sellador.repository';

export interface LotesPublicados {
  readonly detalle: DetalleLotes;
  readonly lotes: number;
  /** Los que no se publicaron, con su motivo. Con uno que falte, el reporte no ofrece el detalle. */
  readonly rechazados: readonly { readonly numero: number; readonly motivo: string }[];
}

const MOTIVOS_PUBLICOS: ReadonlySet<string> = new Set(Object.values(CATEGORIAS_AJUSTE));

/**
 * Escribe `lote-NNN.json` de cada lote sellado (HU-403 §1), al cerrar el evento y no antes: recién ahí
 * se sabe si fue pequeño (D60). Publica **lo mismo que se hasheó**: si al rearmarlo no da la raíz
 * guardada, no lo publica y avisa. Repetirlo no cambia nada.
 */
export class LotesPublicosService {
  private readonly logger = new Logger('LotesPublicos');

  constructor(
    private readonly repositorio: SelladorRepository,
    private readonly alertas: AlertasOperacionPort,
    private readonly archivosDir: string,
  ) {}

  async publishLotes(eventoId: string): Promise<LotesPublicados> {
    const evento = await this.repositorio.getEvento(eventoId);
    if (!evento?.contratoId) throw new Error(`El evento ${eventoId} no tiene contrato`);
    const { contratoId } = evento;
    const detalle = await this.repositorio.decideLotesPublicados(eventoId, UMBRAL_EVENTO_PEQUENO);
    // Con `/` también en Windows: la ruta queda en la base y la lee el API.
    const carpeta = `publicos/${evento.organizacionId}/${eventoId}/lotes`;
    await mkdir(join(this.archivosDir, carpeta), { recursive: true });

    const eventoIdHash = await buildEventoIdHash(eventoId);
    const lotes = await this.repositorio.listLotesConfirmados(eventoId);
    const rechazados: { numero: number; motivo: string }[] = [];
    for (const lote of lotes) {
      const { archivo, motivo } = await this.buildArchivo(
        eventoId,
        contratoId,
        eventoIdHash,
        lote,
        detalle,
      );
      if (motivo) {
        rechazados.push({ numero: lote.numero, motivo });
        continue;
      }
      const contenido = `${JSON.stringify(archivo)}\n`;
      const huella = toHex(await sha256(encodeUtf8(contenido)));
      const archivoRuta = `${carpeta}/${getNombreLote(lote.numero)}`;
      await this.write(join(this.archivosDir, archivoRuta), contenido);
      if (lote.archivoRuta !== archivoRuta || lote.archivoSha256 !== huella) {
        await this.repositorio.updateLote(lote.id, { archivoRuta, archivoSha256: huella });
      }
    }
    if (rechazados.length > 0) {
      await this.alertas.raise({
        codigo: 'LOTE_NO_PUBLICABLE',
        gravedad: 'critica',
        eventoId,
        detalle: { lotes: rechazados },
      });
    }
    this.logger.log({ eventoId, detalle, lotes: lotes.length }, 'Lotes públicos del evento');
    return { detalle, lotes: lotes.length - rechazados.length, rechazados };
  }

  private async buildArchivo(
    eventoId: string,
    contrato: string,
    eventoIdHash: Uint8Array,
    lote: FilaLote,
    detalle: DetalleLotes,
  ): Promise<{ archivo?: ArchivoLote; motivo?: string }> {
    const contenido = await this.repositorio.transaction(async (tx) =>
      buildContenidoLote({
        eventoIdHash,
        numero: lote.numero,
        huellaAnterior: lote.huellaAnterior,
        movimientos: await this.repositorio.listMovimientosDeLote(tx, lote.id),
        autores: await this.repositorio.listAutores(tx, eventoId),
        version: lote.versionContenido,
      }),
    );
    if (!equalBytes(contenido.raiz, lote.raiz) || !equalBytes(contenido.huella, lote.huella)) {
      return { motivo: 'no da la raíz que se selló' };
    }
    // Un texto escrito a mano puede nombrar a alguien. Solo se publican las categorías de la lista.
    if (
      detalle === 'completo' &&
      contenido.publicos.some((m) => m.motivo !== undefined && !MOTIVOS_PUBLICOS.has(m.motivo))
    ) {
      return { motivo: 'tiene un motivo de ajuste con texto libre' };
    }
    return {
      archivo: {
        version: 1,
        versionContenido: lote.versionContenido,
        contrato,
        lote: lote.numero,
        huellaAnterior: toHex(lote.huellaAnterior),
        raiz: toHex(contenido.raiz),
        huella: toHex(contenido.huella),
        conteos: contenido.conteos,
        ...(detalle === 'completo'
          ? { movimientos: contenido.publicos }
          : { hojas: contenido.hojas.map(toHex) }),
        tx: lote.txHash,
      },
    };
  }

  /** De una vez (temporal y cambio de nombre): el API nunca sirve un archivo a medio escribir. */
  private async write(ruta: string, contenido: string): Promise<void> {
    if ((await readFile(ruta, 'utf-8').catch(() => null)) === contenido) return;
    const temporal = `${ruta}.tmp`;
    await writeFile(temporal, contenido, 'utf-8');
    await rename(temporal, ruta);
  }
}
