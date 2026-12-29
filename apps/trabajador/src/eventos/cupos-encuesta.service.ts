import { Logger } from '@nestjs/common';
import type { Db } from '@pasitos/db';
import { AppError } from '@pasitos/dominio';
import { EncuestasService, RutasRepository, type EnEspera } from '@pasitos/libro';

const ESTADOS_ABIERTOS = new Set(['en_curso', 'pausado']);

/**
 * HU-M409: si se suman cupos a una encuesta agotada, los da por orden de respuesta. Corre junto a
 * `evaluar-rutas`, antes: un cupo puede completar una ruta. No necesita avisos: mira si hay alguien
 * esperando en una encuesta con lugar.
 */
export class CuposEncuestaService {
  private readonly logger = new Logger(CuposEncuestaService.name);
  private readonly encuestas = new EncuestasService();
  private readonly repositorio = new RutasRepository();

  constructor(private readonly db: Db) {}

  async processPendientes(): Promise<{ dadas: number }> {
    let dadas = 0;
    const conCupo = await this.db.transaction((tx) => this.encuestas.listEventosConCupo(tx));
    for (const eventoId of conCupo) {
      const enEspera = await this.db.transaction((tx) => this.encuestas.listEnEspera(tx, eventoId));
      // Si uno no entra, los que siguen en ese reto tampoco: nadie se adelanta.
      const frenados = new Set<string>();
      for (const una of enEspera) {
        if (frenados.has(una.retoId)) continue;
        const resultado = await this.grant(una);
        if (resultado === 'dada') dadas += 1;
        if (resultado === 'sin_cupo') frenados.add(una.retoId);
      }
    }
    return { dadas };
  }

  private async grant(una: EnEspera) {
    try {
      return await this.db.transaction(async (tx) => {
        // Que el evento no se cierre mientras se acredita.
        const estado = await this.repositorio.lockEstadoEvento(tx, una.eventoId);
        return ESTADOS_ABIERTOS.has(estado ?? '') ? this.encuestas.grant(tx, una) : 'sin_cupo';
      });
    } catch (error) {
      this.logger.warn(
        {
          retoId: una.retoId,
          // Sin el mensaje: el de la base puede traer los datos de la fila.
          err:
            error instanceof AppError
              ? error.code
              : error instanceof Error
                ? error.name
                : 'desconocido',
        },
        'No se pudo dar un cupo de una encuesta; se reintenta',
      );
      return 'sin_cupo' as const;
    }
  }
}
