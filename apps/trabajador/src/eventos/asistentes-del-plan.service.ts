import { and, eq, inArray, isNull, sql } from 'drizzle-orm';
import {
  asistentes,
  eventoCondiciones,
  eventos,
  miembrosOrganizacion,
  usuarios,
  type Db,
} from '@pasitos/db';
import { CorreosService, type OpcionesCupo } from '@pasitos/correos';
import { completeCondiciones, type AjustesCondiciones } from '@pasitos/dominio';
import type { AlertasOperacionPort } from '../comun/alertas-operacion';
import type { Reloj } from '../comun/reloj';

/**
 * Trabajo `avisar-asistentes` (HU-M507 §3), cada 5 minutos: cuando un evento en curso llega a los
 * asistentes de su plan, un correo al dueño y una alerta para Pasitos, una sola vez. **Nunca frena
 * el registro**, y va aparte para no sumarle consultas al check-in.
 */
export class AsistentesDelPlanService {
  private readonly correos: CorreosService;

  constructor(
    private readonly db: Db,
    private readonly alertas: AlertasOperacionPort,
    private readonly reloj: Reloj,
    cupo: OpcionesCupo,
    private readonly publicUrl: string,
  ) {
    this.correos = new CorreosService(db, cupo, () => reloj.now());
  }

  async run(): Promise<{ avisados: string[] }> {
    const abiertos = await this.db
      .select({
        id: eventos.id,
        nombre: eventos.nombre,
        organizacionId: eventos.organizacionId,
        condiciones: eventoCondiciones.condiciones,
        presentes: sql<number>`(select count(*)::int from ${asistentes} a
          where a.evento_id = "eventos"."id" and a.estado = 'presente' and a.sacado_at is null)`,
      })
      .from(eventos)
      .innerJoin(eventoCondiciones, eq(eventoCondiciones.eventoId, eventos.id))
      .where(
        and(
          inArray(eventos.estado, ['en_curso', 'pausado']),
          isNull(eventoCondiciones.avisoAsistentesAt),
        ),
      );
    const avisados: string[] = [];
    for (const evento of abiertos) {
      const maximo = completeCondiciones(
        evento.condiciones as AjustesCondiciones,
      ).asistentesPorEvento;
      if (maximo === null || maximo === 0 || evento.presentes < maximo) continue;
      const avisado = await this.db.transaction(async (tx) => {
        const marcadas = await tx
          .update(eventoCondiciones)
          .set({ avisoAsistentesAt: this.reloj.now() })
          .where(
            and(
              eq(eventoCondiciones.eventoId, evento.id),
              isNull(eventoCondiciones.avisoAsistentesAt),
            ),
          )
          .returning({ id: eventoCondiciones.eventoId });
        if (marcadas.length === 0) return false;
        const duenos = await tx
          .select({ nombre: usuarios.nombre, email: usuarios.email })
          .from(miembrosOrganizacion)
          .innerJoin(usuarios, eq(usuarios.id, miembrosOrganizacion.usuarioId))
          .where(
            and(
              eq(miembrosOrganizacion.organizacionId, evento.organizacionId),
              eq(miembrosOrganizacion.rol, 'dueno'),
              eq(miembrosOrganizacion.estado, 'activo'),
            ),
          );
        for (const dueno of duenos) {
          await this.correos.enqueue(tx, {
            tipo: 'asistentes_del_plan',
            destinatario: dueno.email,
            refId: evento.id,
            datos: {
              nombre: dueno.nombre,
              evento: evento.nombre,
              maximo: String(maximo),
              enlace: `${this.publicUrl}/admin/eventos/${evento.id}`,
            },
          });
        }
        return true;
      });
      if (!avisado) continue;
      avisados.push(evento.id);
      await this.alertas.raise({
        codigo: 'ASISTENTES_DEL_PLAN_100',
        gravedad: 'aviso',
        eventoId: evento.id,
        detalle: { presentes: evento.presentes, maximo },
      });
    }
    return { avisados };
  }
}
