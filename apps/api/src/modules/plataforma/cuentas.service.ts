import { and, eq, isNull } from 'drizzle-orm';
import type { CorreosService } from '@pasitos/correos';
import { sessions, tokens, usuarios, type Db } from '@pasitos/db';
import { AppError, getTextoAccion } from '@pasitos/dominio';
import type { RolesCache } from '../../common/permisos/roles.repository';
import type { Reloj, SesionesService } from '../auth/sesiones.service';
import { BitacoraService, type ActorBitacora } from '../bitacora/bitacora.service';
import type { CuentasRepository, FiltrosCuentas } from './cuentas.repository';

/**
 * Las cuentas de `usuarios` desde la consola: buscar, ver y bloquear (HU-M501 a HU-M503). Los
 * asistentes no son usuarios (D33) y no aparecen.
 */
export class CuentasService {
  private readonly bitacora = new BitacoraService();

  constructor(
    private readonly sistema: Db,
    private readonly cuentas: CuentasRepository,
    private readonly sesiones: SesionesService,
    private readonly correos: CorreosService,
    private readonly roles: RolesCache,
    private readonly closeEnVivo: (usuarioId: string) => void,
    private readonly reloj: Reloj,
    private readonly publicUrl: string,
  ) {}

  async search(filtros: FiltrosCuentas) {
    return toPagina(await this.cuentas.search(filtros), filtros.limit);
  }

  async get(id: string) {
    const cuenta = await this.cuentas.find(id);
    if (!cuenta) {
      throw new AppError('NO_ENCONTRADO');
    }
    const [organizaciones, eventosEnCurso, abiertas, historial] = await Promise.all([
      this.cuentas.listOrganizaciones(id),
      this.cuentas.listEventosEnCurso(id),
      this.sesiones.list(id),
      this.cuentas.listHistorial(id),
    ]);
    const { appDeCodigos, passkeys, enEsperaHasta, ...datos } = cuenta;
    return {
      ...datos,
      // La espera por intentos fallidos no es un bloqueo: se muestra solo mientras dura.
      enEsperaHasta: enEsperaHasta && enEsperaHasta > this.reloj.now() ? enEsperaHasta : null,
      segundoFactor: { appDeCodigos, passkeys },
      organizaciones,
      eventosEnCurso,
      sesiones: abiertas.map((s) => ({
        id: s.id,
        dispositivo: s.dispositivo,
        ultimoUsoAt: s.ultimoUsoAt,
      })),
      historial: historial.map((h) => ({ ...h, texto: getTextoAccion(h.accion) })),
    };
  }

  async listEventos(id: string, filtros: { cursor?: string | undefined; limit: number }) {
    if (!(await this.cuentas.find(id))) {
      throw new AppError('NO_ENCONTRADO');
    }
    return toPagina(await this.cuentas.listEventos(id, filtros), filtros.limit);
  }

  /**
   * Bloquear corta el acceso en el siguiente pedido y no toca sus organizaciones, eventos ni
   * roles. Desbloquear no reabre sesiones (HU-M503).
   */
  async updateEstado(
    actor: ActorBitacora & { tipo: 'usuario' },
    id: string,
    datos: { estado: 'activo' | 'bloqueado'; motivo: string },
  ): Promise<void> {
    if (id === actor.id) {
      throw new AppError('ROL_NO_PERMITIDO', { detail: 'No puedes bloquear tu propia cuenta.' });
    }
    const bloquear = datos.estado === 'bloqueado';
    await this.sistema.transaction(async (tx) => {
      const [persona] = await tx.select().from(usuarios).where(eq(usuarios.id, id)).for('update');
      if (!persona) {
        throw new AppError('NO_ENCONTRADO');
      }
      if (persona.rolPlataforma === 'superadmin') {
        throw new AppError('ROL_NO_PERMITIDO', {
          detail: 'El administrador principal no se bloquea.',
        });
      }
      if (persona.estado === datos.estado) {
        return;
      }
      const ahora = this.reloj.now();
      await tx
        .update(usuarios)
        .set({
          estado: datos.estado,
          updatedAt: ahora,
          ...(bloquear ? {} : { intentosFallidos: 0, bloqueadoHasta: null }),
        })
        .where(eq(usuarios.id, id));
      if (bloquear) {
        await tx
          .update(sessions)
          .set({ revocadaAt: ahora })
          .where(and(eq(sessions.usuarioId, id), isNull(sessions.revocadaAt)));
        await tx
          .update(tokens)
          .set({ revocadoAt: ahora })
          .where(
            and(
              eq(tokens.proposito, 'restablecer_password'),
              eq(tokens.refId, id),
              isNull(tokens.usadoAt),
              isNull(tokens.revocadoAt),
            ),
          );
        await this.correos.enqueue(tx, {
          tipo: 'cuenta_bloqueada_por_pasitos',
          destinatario: persona.email,
          datos: { nombre: persona.nombre },
          refId: id,
        });
      } else {
        await this.correos.enqueue(tx, {
          tipo: 'cuenta_desbloqueada',
          destinatario: persona.email,
          datos: {
            nombre: persona.nombre,
            enlace: `${this.publicUrl}/${persona.rolPlataforma ? 'plataforma' : 'admin'}/entrar`,
          },
          refId: id,
        });
      }
      await this.bitacora.record(tx, {
        actor,
        accion: bloquear ? 'usuario.block' : 'usuario.unblock',
        organizacionId: null,
        eventoId: null,
        objeto: { tipo: 'usuario', id, nombre: persona.nombre },
        antes: { estado: persona.estado },
        despues: { estado: datos.estado, motivo: datos.motivo },
      });
    });
    this.roles.invalidate(id);
    if (bloquear) {
      this.closeEnVivo(id);
    }
  }
}

function toPagina<T extends { readonly id: string }>(filas: readonly T[], limit: number) {
  const items = filas.slice(0, limit);
  return {
    items,
    pagination: { nextCursor: filas.length > limit ? (items.at(-1)?.id ?? null) : null },
  };
}
