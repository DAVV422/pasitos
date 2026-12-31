import { getEstadosModulos, type Db, type EstadosModulos, type Tx } from '@pasitos/db';
import {
  AppError,
  formatUltimoDia,
  getUltimoDia,
  MODULOS_PLAN,
  NOMBRES_MODULO_PLAN,
  SECCIONES_REPORTE,
  toReporteConSecciones,
  type DatosReporte,
  type ModuloPlan,
  type PlazoModulo,
  type RolContexto,
  type SeccionReporte,
} from '@pasitos/dominio';

/** El evento, con lo que hace falta para saber qué módulos tiene. */
export interface EventoConModulos {
  readonly id: string;
  readonly cerradoAt: Date | null;
}

/** Lo que el evento tiene (HU-M513 §2) y lo que ve quien pide. */
export interface ModulosReporte {
  readonly estados: EstadosModulos;
  readonly faltantes: readonly ModuloPlan[];
  readonly plazos: readonly PlazoModulo[];
  /** Pasitos ve siempre el reporte completo (HU-M516 §5). */
  readonly vistaPasitos: boolean;
}

export async function getModulosReporte(
  tx: Db | Tx,
  evento: EventoConModulos,
  rol: RolContexto,
  ahora: Date,
): Promise<ModulosReporte> {
  const estados = await getEstadosModulos(tx, evento, ahora);
  return {
    estados,
    faltantes: MODULOS_PLAN.filter((m) => estados[m].estado !== 'vigente'),
    plazos: MODULOS_PLAN.flatMap((modulo) => {
      const { estado, fin } = estados[modulo];
      return fin ? [{ modulo, hasta: getUltimoDia(fin), vigente: estado === 'vigente' }] : [];
    }),
    vistaPasitos: rol === 'pasitos',
  };
}

export function hasModulo(modulos: ModulosReporte, modulo: ModuloPlan): boolean {
  return modulos.vistaPasitos || !modulos.faltantes.includes(modulo);
}

export function checkModulo(modulos: ModulosReporte, modulo: ModuloPlan): void {
  if (hasModulo(modulos, modulo)) return;
  const { fin } = modulos.estados[modulo];
  throw new AppError('MODULO_NO_INCLUIDO', {
    ...(fin
      ? {
          detail: `El acceso a ${NOMBRES_MODULO_PLAN[modulo]} de este evento terminó el ${formatUltimoDia(fin)}.`,
        }
      : {}),
    meta: { modulo, hasta: fin ? getUltimoDia(fin) : null },
  });
}

/** Qué secciones ve en el panel: todas o ninguna. */
export function getSeccionesPanel(modulos: ModulosReporte): readonly SeccionReporte[] {
  return hasModulo(modulos, 'estadisticas_avanzadas') ? SECCIONES_REPORTE : [];
}

/** El reporte como lo ve el panel: sin el módulo, el simple. Los datos que faltan no se envían. */
export function toReporteDelPanel(datos: DatosReporte, modulos: ModulosReporte): DatosReporte {
  return hasModulo(modulos, 'estadisticas_avanzadas') ? datos : toReporteConSecciones(datos, []);
}
