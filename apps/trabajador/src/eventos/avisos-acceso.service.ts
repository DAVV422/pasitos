import { and, eq, sql } from 'drizzle-orm';
import {
  avisosAcceso,
  eventoCondiciones,
  eventos,
  getAccesosEvento,
  getDiasAvisoModulos,
  type Db,
  type Tx,
} from '@pasitos/db';
import { CorreosService, listDuenos, type OpcionesCupo } from '@pasitos/correos';
import {
  formatUltimoDia,
  getAccesosModulo,
  getEstadoModulo,
  getMomentoAviso,
  MODULOS_PLAN,
  NOMBRES_MODULO_PLAN,
} from '@pasitos/dominio';
import type { Reloj } from '../comun/reloj';

const DIA_MS = 24 * 3_600_000;

export interface AvisoAccesoEnviado {
  readonly eventoId: string;
  readonly finAt: Date;
}

/**
 * El aviso de que termina el acceso a los módulos de un evento (HU-M513 §7), con la misma vuelta que
 * `avisar-suscripciones`. Sale una vez por fecha de fin, a las 9:00 de Bolivia del día que toca, y no
 * si el acceso entero dura lo mismo o menos que esos días.
 */
export class AvisosAccesoService {
  private readonly correos: CorreosService;

  constructor(
    private readonly db: Db,
    private readonly reloj: Reloj,
    cupo: OpcionesCupo,
    private readonly publicUrl: string,
  ) {
    this.correos = new CorreosService(db, cupo, () => reloj.now());
  }

  async run(): Promise<{ avisos: AvisoAccesoEnviado[] }> {
    const dias = await getDiasAvisoModulos(this.db);
    // Solo los cerrados con algún plazo: antes del cierre, un acceso por días no tiene fecha.
    const conPlazo = await this.db
      .select({
        id: eventos.id,
        nombre: eventos.nombre,
        organizacionId: eventos.organizacionId,
        cerradoAt: eventos.cerradoAt,
      })
      .from(eventos)
      .innerJoin(eventoCondiciones, eq(eventoCondiciones.eventoId, eventos.id))
      .where(
        and(
          eq(eventos.estado, 'cerrado'),
          sql`(${eventoCondiciones.condiciones} ->> 'modulosDias' is not null
            or exists (select 1 from suscripcion_extras x
                        where x.evento_id = ${eventos.id} and x.tipo = 'modulo' and x.anulado_at is null
                          and num_nonnulls(x.acceso_dias, x.acceso_hasta) > 0))`,
        ),
      );
    const avisos: AvisoAccesoEnviado[] = [];
    for (const evento of conPlazo) {
      avisos.push(...(await this.db.transaction((tx) => this.notify(tx, evento, dias))));
    }
    return { avisos };
  }

  private async notify(
    tx: Tx,
    evento: Pick<typeof eventos.$inferSelect, 'id' | 'nombre' | 'organizacionId' | 'cerradoAt'>,
    dias: number,
  ): Promise<AvisoAccesoEnviado[]> {
    const { id, cerradoAt } = evento;
    const ahora = this.reloj.now();
    const { condiciones, extras } = await getAccesosEvento(tx, id);
    if (!condiciones || !cerradoAt) return [];
    // Los módulos que terminan el mismo día van en un solo correo.
    const porFin = new Map<number, string[]>();
    for (const modulo of MODULOS_PLAN) {
      const { estado, fin } = getEstadoModulo(modulo, condiciones, extras, cerradoAt, ahora);
      if (estado !== 'vigente' || !fin || ahora < getMomentoAviso(fin, dias)) continue;
      const desde = Math.min(
        ...getAccesosModulo(modulo, condiciones, extras).map((a) =>
          Math.max(a.createdAt.getTime(), cerradoAt.getTime()),
        ),
      );
      if (fin.getTime() - desde <= (dias + 1) * DIA_MS) continue;
      const juntos = porFin.get(fin.getTime()) ?? [];
      porFin.set(fin.getTime(), [...juntos, NOMBRES_MODULO_PLAN[modulo]]);
    }
    const enviados: AvisoAccesoEnviado[] = [];
    for (const [fin, modulos] of porFin) {
      const finAt = new Date(fin);
      const [nuevo] = await tx
        .insert(avisosAcceso)
        .values({ eventoId: id, finAt, createdAt: ahora })
        .onConflictDoNothing()
        .returning();
      if (!nuevo) continue;
      for (const { nombre, email } of await listDuenos(tx, evento.organizacionId)) {
        await this.correos.enqueue(tx, {
          tipo: 'acceso_por_terminar',
          destinatario: email,
          refId: id,
          datos: {
            nombre,
            evento: evento.nombre,
            modulos: new Intl.ListFormat('es', { type: 'conjunction' }).format(modulos),
            fecha: formatUltimoDia(finAt),
            enlace: `${this.publicUrl}/admin/eventos/${id}/reporte`,
          },
        });
      }
      enviados.push({ eventoId: id, finAt });
    }
    return enviados;
  }
}
