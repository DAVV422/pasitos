import { eq } from 'drizzle-orm';
import { desbloqueos, intentosCuestionario, type Tx } from '@pasitos/db';
import {
  getResumenIntentos,
  isClaveAbierta,
  isEncuestaCerrada,
  isIntentoVencido,
} from '@pasitos/dominio';

/** Cómo va una persona con un cuestionario (HU-M407 a HU-M409), para `GET /app/estado`. */
export interface CuestionarioEstadoApp {
  /** T-M405: escaneó y todavía puede responder. `venceAt` nulo: sin límite. */
  readonly desbloqueo: { readonly venceAt: string | null } | null;
  readonly intentosRestantes: number;
  readonly puedeReintentarAt: string | null;
  /** Empezó y no envió: al tocar *Seguir* vuelve al mismo intento. */
  readonly abierto: { readonly id: string; readonly venceAt: string | null } | null;
  /** HU-M407 §3: con apertura por horario, siempre. */
  readonly claveAbierta: boolean;
  /** Ya respondió la encuesta, haya sumado o no. */
  readonly respondida: boolean;
  readonly esperandoCupo: boolean;
  readonly encuestaCerrada: boolean;
}

export interface CuestionarioPorEstado {
  readonly id: string;
  readonly intentosMax: number;
  readonly esperaEntreIntentosSegundos: number;
  readonly aperturaClave: string;
  readonly claveAbiertaHasta: Date | null;
  readonly encuestaCerradaAt: Date | null;
  readonly disponibleHasta: Date | null;
}

/** Los cuestionarios de una persona. Dos consultas para todos; nada de lo que respondió. */
export async function getCuestionariosApp(
  tx: Tx,
  asistenteId: string,
  cuestionarios: readonly CuestionarioPorEstado[],
  eventoEstado: string,
  ahora: Date,
): Promise<Map<string, CuestionarioEstadoApp>> {
  if (cuestionarios.length === 0) return new Map();
  const abiertos = await tx
    .select({ retoId: desbloqueos.retoId, venceAt: desbloqueos.venceAt })
    .from(desbloqueos)
    .where(eq(desbloqueos.asistenteId, asistenteId));
  const intentos = await tx
    .select({
      id: intentosCuestionario.id,
      retoId: intentosCuestionario.retoId,
      estado: intentosCuestionario.estado,
      aprobado: intentosCuestionario.aprobado,
      venceAt: intentosCuestionario.venceAt,
      enviadoAt: intentosCuestionario.enviadoAt,
      esperaCupo: intentosCuestionario.esperaCupo,
    })
    .from(intentosCuestionario)
    .where(eq(intentosCuestionario.asistenteId, asistenteId));
  return new Map(
    cuestionarios.map((reto) => {
      const suyos = intentos.filter((i) => i.retoId === reto.id);
      const desbloqueo = abiertos.find((d) => d.retoId === reto.id);
      const abierto = suyos.find(
        (i) => i.estado === 'abierto' && !isIntentoVencido(i.venceAt, ahora),
      );
      const resumen = getResumenIntentos(suyos, reto, ahora);
      return [
        reto.id,
        {
          desbloqueo:
            desbloqueo && !isIntentoVencido(desbloqueo.venceAt, ahora)
              ? { venceAt: desbloqueo.venceAt?.toISOString() ?? null }
              : null,
          intentosRestantes: resumen.restantes,
          puedeReintentarAt: resumen.puedeReintentarAt?.toISOString() ?? null,
          abierto: abierto
            ? { id: abierto.id, venceAt: abierto.venceAt?.toISOString() ?? null }
            : null,
          claveAbierta: isClaveAbierta(reto, ahora),
          respondida: suyos.some((i) => i.estado === 'enviado' && i.aprobado),
          esperandoCupo: suyos.some((i) => i.esperaCupo),
          encuestaCerrada: isEncuestaCerrada(reto, eventoEstado, ahora),
        },
      ] as const;
    }),
  );
}
