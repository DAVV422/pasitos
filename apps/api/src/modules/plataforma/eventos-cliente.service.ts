import { and, eq } from 'drizzle-orm';
import type { CorreosService } from '@pasitos/correos';
import { accesosPasitos, miembrosOrganizacion, usuarios, type Db, type Tx } from '@pasitos/db';
import { AppError } from '@pasitos/dominio';
import { HORAS_ACCESO_PASITOS } from '@pasitos/dominio/esquemas';
import { uuidv7 } from 'uuidv7';
import type { ContextoEvento } from '../../common/permisos/marcas';
import { ROL_PASITOS, type RolesRepository } from '../../common/permisos/roles.repository';
import type { ContextoSesion, Reloj } from '../auth/sesiones.service';
import { toActor } from '../bitacora/actores';
import { BitacoraService } from '../bitacora/bitacora.service';
import type { ResumenEnVivoService } from '../en-vivo/resumen-en-vivo.service';
import type { CierreService } from '../eventos/cierre.service';
import type { EventosService, IntervencionPasitos } from '../eventos/eventos.service';
import type { TerminalesService } from '../terminales/terminales.service';
import type { EventosClienteRepository } from './eventos-cliente.repository';

const HORA_MS = 3_600_000;

/**
 * El evento de un cliente desde la consola: verlo (HU-M516) y, a lo mucho, pausarlo o cerrarlo con
 * un motivo (HU-M517). **Nada más**: quien sella el reporte no puede cambiar lo que pasó.
 */
export class EventosClienteService {
  private readonly bitacora = new BitacoraService();

  constructor(
    private readonly sistema: Db,
    private readonly fichas: EventosClienteRepository,
    private readonly roles: RolesRepository,
    private readonly eventos: EventosService,
    private readonly cierre: CierreService,
    private readonly resumen: ResumenEnVivoService,
    private readonly terminales: TerminalesService,
    private readonly correos: CorreosService,
    private readonly reloj: Reloj,
    private readonly publicUrl: string,
  ) {}

  async get(sesion: ContextoSesion, id: string) {
    const contexto = await this.buildContexto(sesion, id);
    const evento = await this.fichas.find(id);
    if (!evento) {
      throw new AppError('NO_ENCONTRADO');
    }
    const [dueno, equipo, sponsors, dia, pantallas, mesas, acceso] = await Promise.all([
      this.fichas.findDueno(evento.organizacionId),
      this.fichas.listEquipo(id),
      this.fichas.listSponsors(id),
      this.resumen.get(contexto),
      this.terminales.listPantallas(contexto),
      this.terminales.listMesas(contexto),
      this.findAcceso(sesion, contexto),
    ]);
    const { organizacionId, organizacion, ...datos } = evento;
    return {
      ...datos,
      organizacion: { id: organizacionId, nombre: organizacion },
      dueno,
      equipo,
      sponsors,
      dia: { asistencia: dia.asistencia, participacion: dia.participacion },
      dispositivos: [
        ...pantallas
          .filter((p) => !p.reemplazadaPor && !p.pantallaMadreId)
          .map((p) => ({ id: p.id, tipo: 'pantalla' as const, nombre: p.nombre, ...toUso(p) })),
        ...mesas.map((m) => ({ id: m.id, tipo: 'mesa' as const, nombre: m.nombre, ...toUso(m) })),
      ],
      acceso,
    };
  }

  /**
   * Abre el panel del evento en modo lectura por 8 horas. Con un acceso vigente, o con un rol propio
   * en el evento, no pide el motivo ni crea otro. El organizador lo ve en su bitácora.
   */
  async openAcceso(sesion: ContextoSesion, id: string, motivo: string | undefined) {
    const contexto = await this.buildContexto(sesion, id);
    const vigente = await this.findAcceso(sesion, contexto);
    if (vigente) {
      return vigente;
    }
    if (!motivo) {
      throw new AppError('VALIDACION', {
        errors: [
          { field: 'motivo', code: 'REQUERIDO', message: 'Escribe por qué abres el evento.' },
        ],
      });
    }
    const evento = await this.fichas.find(id);
    const venceAt = new Date(this.reloj.now().getTime() + HORAS_ACCESO_PASITOS * HORA_MS);
    await this.sistema.transaction(async (tx) => {
      await tx.insert(accesosPasitos).values({
        id: uuidv7(),
        usuarioId: sesion.usuario.id,
        eventoId: id,
        motivo,
        venceAt,
        createdAt: this.reloj.now(),
      });
      await this.bitacora.record(tx, {
        actor: toActor(contexto),
        accion: 'evento.acceso_pasitos',
        organizacionId: contexto.organizacionId,
        eventoId: id,
        objeto: { tipo: 'evento', id, nombre: evento?.nombre ?? '' },
        despues: { motivo, venceAt },
      });
    });
    return { rolPropio: false, venceAt: venceAt.toISOString() };
  }

  /** Lo mismo que ve el dueño antes de cerrar: puntos sin usar, cobros y fotos. */
  async getVistaPreviaCierre(sesion: ContextoSesion, id: string) {
    return this.cierre.getVistaPrevia(await this.buildContexto(sesion, id));
  }

  async pause(sesion: ContextoSesion, id: string, motivo: string): Promise<void> {
    const contexto = await this.buildContexto(sesion, id);
    await this.eventos.transition(
      contexto,
      'pausar',
      this.buildIntervencion(contexto, 'evento_pausado_por_pasitos', motivo),
    );
  }

  async close(sesion: ContextoSesion, id: string, motivo: string, confirmacion: string) {
    const contexto = await this.buildContexto(sesion, id);
    return this.cierre.close(
      contexto,
      confirmacion,
      this.buildIntervencion(contexto, 'evento_cerrado_por_pasitos', motivo),
    );
  }

  private buildIntervencion(
    contexto: ContextoEvento,
    tipo: 'evento_pausado_por_pasitos' | 'evento_cerrado_por_pasitos',
    motivo: string,
  ): IntervencionPasitos {
    return {
      motivo,
      notify: async (tx: Tx, evento) => {
        const duenos = await tx
          .select({ nombre: usuarios.nombre, email: usuarios.email })
          .from(miembrosOrganizacion)
          .innerJoin(usuarios, eq(usuarios.id, miembrosOrganizacion.usuarioId))
          .where(
            and(
              eq(miembrosOrganizacion.organizacionId, contexto.organizacionId),
              eq(miembrosOrganizacion.rol, 'dueno'),
              eq(miembrosOrganizacion.estado, 'activo'),
            ),
          );
        for (const dueno of duenos) {
          await this.correos.enqueue(tx, {
            tipo,
            destinatario: dueno.email,
            datos: {
              nombre: dueno.nombre,
              evento: evento.nombre,
              motivo,
              enlace: `${this.publicUrl}/admin/eventos/${evento.id}`,
            },
            refId: evento.id,
          });
        }
      },
    };
  }

  /** Con un rol propio en el evento se usa ese rol, y no el acceso de lectura. */
  private async findAcceso(
    sesion: ContextoSesion,
    contexto: ContextoEvento,
  ): Promise<{ rolPropio: boolean; venceAt: string | null } | null> {
    const rol = await this.roles.findRol(sesion.usuario.id, {
      id: contexto.eventoId,
      organizacionId: contexto.organizacionId,
      estado: contexto.eventoEstado,
    });
    if (rol) {
      return { rolPropio: true, venceAt: null };
    }
    const acceso = await this.roles.findAccesoPasitos(
      sesion.usuario.id,
      contexto.eventoId,
      this.reloj.now(),
    );
    return acceso ? { rolPropio: false, venceAt: acceso.venceAt.toISOString() } : null;
  }

  private async buildContexto(sesion: ContextoSesion, id: string): Promise<ContextoEvento> {
    const evento = await this.roles.findEvento(id);
    if (!evento) {
      throw new AppError('NO_ENCONTRADO');
    }
    return {
      ...ROL_PASITOS,
      usuarioId: sesion.usuario.id,
      usuarioNombre: sesion.usuario.nombre,
      dispositivo: sesion.dispositivo,
      eventoId: evento.id,
      organizacionId: evento.organizacionId,
      eventoEstado: evento.estado,
    };
  }
}

function toUso(terminal: { conexion: string; ultimoContactoAt: string | null }) {
  return { conexion: terminal.conexion, ultimoContactoAt: terminal.ultimoContactoAt };
}
