import type { Tx } from '@pasitos/db';
import {
  describeRuta,
  getNecesarios,
  getRutaPendiente,
  type Cumplidos,
  type TipoReglaRuta,
} from '@pasitos/dominio';
import type { RutasService } from '@pasitos/libro';

/** Un sello de la ruta. `retoId` es `null` si la persona todavía no descubrió ese reto. */
export interface SelloApp {
  readonly retoId: string | null;
  readonly obligatorio: boolean;
  readonly estado: 'cumplido' | 'pendiente' | 'anulado';
}

/** El progreso de una ruta para una persona (HU-M405). */
export interface ProgresoRutaApp {
  readonly regla: TipoReglaRuta;
  readonly enOrden: boolean;
  /** *"Se cumple con «Bienvenida» y 3 más de estos 6."* */
  readonly frase: string;
  readonly cumplidos: number;
  readonly necesarios: number;
  /** Cuántos obligatorios le faltan. */
  readonly obligatoriosPendientes: number;
  /** Ya la cumplió; los puntos llegan solos en unos segundos. */
  readonly cumplida: boolean;
  /** En orden: aceptó un reto antes de su turno. */
  readonly perdida: boolean;
  readonly sellos: readonly SelloApp[];
}

export interface RutasDeLaPersona {
  readonly progreso: ReadonlyMap<string, ProgresoRutaApp>;
  /** Los retos ocultos que esta persona todavía no puede ver: no salen en ninguna respuesta. */
  readonly ocultos: ReadonlySet<string>;
}

/**
 * Las rutas de una persona para `GET /app/estado`. `hechos`, los retos en los que ya participó
 * (también los anulados).
 */
export async function getRutasApp(
  tx: Tx,
  rutas: RutasService,
  datos: { eventoId: string; asistenteId: string; hechos: ReadonlySet<string> },
): Promise<RutasDeLaPersona> {
  const vista = await rutas.getVista(tx, datos.eventoId, datos.asistenteId);
  const nombres = new Map(
    vista.retos.filter((r) => !vista.ocultos.has(r.id)).map((r) => [r.id, r.nombre]),
  );
  const estadoDe = (id: string, cumplidos: Cumplidos): SelloApp['estado'] =>
    cumplidos.has(id) ? 'cumplido' : datos.hechos.has(id) ? 'anulado' : 'pendiente';
  const progreso = new Map<string, ProgresoRutaApp>();
  for (const { ruta, regla } of vista.rutas) {
    const pendiente = getRutaPendiente(regla, vista.cumplidos);
    const necesarios = getNecesarios(regla);
    progreso.set(ruta.id, {
      regla: regla.regla,
      enOrden: regla.enOrden,
      frase: describeRuta(regla, (id) => nombres.get(id) ?? null),
      cumplidos: pendiente?.cumplidos ?? necesarios,
      necesarios,
      obligatoriosPendientes: pendiente?.obligatoriosPendientes.length ?? 0,
      cumplida: pendiente === null,
      perdida: getRutaPendiente(regla, vista.hechosEnOrden)?.perdida ?? false,
      sellos: regla.cuentan.map((id) => ({
        retoId: vista.ocultos.has(id) ? null : id,
        obligatorio: regla.obligatorios.includes(id),
        estado: estadoDe(id, vista.cumplidos),
      })),
    });
  }
  return { progreso, ocultos: vista.ocultos };
}
