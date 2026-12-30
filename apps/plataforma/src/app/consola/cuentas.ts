import type { EstadoCuenta } from '@pasitos/dominio/esquemas';
import type { VarianteChip } from '@pasitos/ui';
import type { CuentaDetalle } from './plataforma-api.service';

export function getVarianteCuenta(estado: EstadoCuenta): VarianteChip {
  return estado === 'activa' ? 'ok' : estado === 'bloqueada' ? 'peligro' : 'atenuado';
}

/** *"Comunidad Tech"*, *"A y B"*, *"A, B y C"*. */
function joinNombres(nombres: readonly string[]): string {
  return nombres.length < 2
    ? (nombres[0] ?? '')
    : `${nombres.slice(0, -1).join(', ')} y ${nombres.at(-1)}`;
}

/** Lo que va a pasar al bloquear, con los datos de la persona (HU-M503 §2). */
export function buildAvisoBloqueo(cuenta: CuentaDetalle): {
  texto: string;
  advertencia: string | undefined;
} {
  const sesiones = cuenta.sesiones.length;
  const organizaciones = cuenta.organizaciones.filter((o) => o.participa).map((o) => o.nombre);
  const enCurso = cuenta.eventosEnCurso.map((e) => e.nombre);
  return {
    texto: [
      `${
        sesiones === 0
          ? ''
          : sesiones === 1
            ? 'Se cerrará su sesión. '
            : `Se cerrarán sus ${sesiones} sesiones. `
      }No podrá entrar hasta que la desbloquees. Le avisamos por correo, sin el motivo.`,
      ...(organizaciones.length > 0
        ? [
            `Es dueño de ${joinNombres(organizaciones)}. Sus eventos siguen, pero nadie más puede cerrarlos ni compartir el reporte.`,
          ]
        : []),
      'Las pantallas y mesas que conectó siguen funcionando.',
    ].join('\n\n'),
    advertencia:
      enCurso.length > 0
        ? `Tiene ${enCurso.length === 1 ? 'un evento' : `${enCurso.length} eventos`} en curso: ${joinNombres(enCurso)}.`
        : undefined,
  };
}
