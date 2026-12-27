import { AppError, MENSAJE_CORREO_REQUERIDO, type ModoCorreo } from '@pasitos/dominio';

/**
 * El correo que se guarda según la regla del evento, igual que el celular (`resolveCelular`): con
 * `no`, nada (aunque llegue); con `obligatorio`, sin correo es `400 VALIDACION` en `email`.
 */
export function resolveCorreo(modo: string, email: string | null | undefined): string | null {
  const regla = modo as ModoCorreo;
  if (regla === 'no') return null;
  if (regla === 'obligatorio' && !email) {
    throw new AppError('VALIDACION', {
      errors: [{ field: 'email', code: 'CORREO_REQUERIDO', message: MENSAJE_CORREO_REQUERIDO }],
    });
  }
  return email ?? null;
}
