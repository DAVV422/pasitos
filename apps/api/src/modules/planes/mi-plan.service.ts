import { and, asc, count, desc, eq, gt, isNotNull, min } from 'drizzle-orm';
import {
  eventoCondiciones,
  eventos,
  mensajesContacto,
  miembrosOrganizacion,
  organizaciones,
  pagosSuscripcion,
  pedidosPlan,
  suscripcionExtras,
  usuarios,
  withOrganizacion,
  type Db,
  type Tx,
  lockSuscripcion,
} from '@pasitos/db';
import type { CorreosService } from '@pasitos/correos';
import {
  AppError,
  formatDia,
  formatUltimoDia,
  getPeriodo,
  getSituacion,
  getTextoExtra,
  isSuscripcionActiva,
  PEDIDOS_PLAN,
  PEDIDOS_PLAN_POR_DIA,
  VERSION_TERMINOS,
  type ExtraPlan,
} from '@pasitos/dominio';
import { MESES_CONTACTO, type DatosPedidoPlan } from '@pasitos/dominio/esquemas';
import { uuidv7 } from 'uuidv7';
import { formatFechaHora } from '../auth/auth.service';
import type { ContextoSesion, Reloj } from '../auth/sesiones.service';
import { BitacoraService } from '../bitacora/bitacora.service';
import { getPagosDe, getSaldoDe, listPagos } from './pagos.repository';
import { CondicionesService, getCupo, type SuscripcionResuelta } from './condiciones.service';

const DIA_MS = 24 * 3_600_000;
/** Los meses que se muestran por suscripción: alcanza para un plan anual. */
const PERIODOS_MAXIMO = 12;

/**
 * *Mi plan* (HU-M508): lo que incluye la suscripción, lo usado y cuándo vence. Solo para el dueño.
 * Muestra las condiciones que valen, sin decir qué se ajustó ni por qué: eso es interno.
 */
export class MiPlanService {
  private readonly bitacora = new BitacoraService();
  private readonly condiciones: CondicionesService;

  constructor(
    private readonly db: Db,
    private readonly correos: CorreosService,
    private readonly reloj: Reloj,
    private readonly publicUrl: string,
  ) {
    this.condiciones = new CondicionesService(reloj);
  }

  async get(sesion: ContextoSesion, organizacionId: string) {
    return withOrganizacion(this.db, organizacionId, async (tx) => {
      const organizacion = await this.checkDueno(tx, sesion, organizacionId);
      const lista = await this.condiciones.listSuscripciones(tx, organizacionId);
      const consumidos = await this.condiciones.listConsumidos(tx, organizacionId);
      const publicados = await tx
        .select({
          id: eventos.id,
          nombre: eventos.nombre,
          estado: eventos.estado,
          inicioAt: eventos.inicioAt,
          suscripcionId: eventoCondiciones.suscripcionId,
          periodoInicio: eventoCondiciones.periodoInicio,
          conExtra: eventoCondiciones.conExtra,
        })
        .from(eventoCondiciones)
        .innerJoin(eventos, eq(eventos.id, eventoCondiciones.eventoId))
        .where(eq(eventoCondiciones.organizacionId, organizacionId))
        .orderBy(asc(eventos.inicioAt));
      const { suscripcion: ultima } = getSituacion(
        lista.map((s) => s.suscripcion),
        this.reloj.now(),
      );
      // La de ahora; si no hay, la próxima; si tampoco, la última que tuvo.
      const actual =
        lista.find((s) => isSuscripcionActiva(s.estado) || s.estado === 'suspendida') ??
        lista.find((s) => s.estado === 'programada') ??
        lista.find((s) => s.suscripcion === ultima) ??
        lista.at(-1);
      const siguientes = lista.filter((s) => s !== actual && s.estado === 'programada');
      const borradores = await tx.$count(
        eventos,
        and(
          eq(eventos.organizacionId, organizacionId),
          eq(eventos.tipo, 'real'),
          eq(eventos.estado, 'borrador'),
        ),
      );
      return {
        organizacion: { id: organizacionId, nombre: organizacion.nombre },
        // La demo no lleva plan: sus eventos no tienen límites.
        sinLimites: organizacion.esDemo,
        actual: actual ? this.toSuscripcion(actual, consumidos) : null,
        siguientes: siguientes.map((s) => this.toSuscripcion(s, consumidos)),
        borradores,
        franja: await this.condiciones.getFranja(tx, organizacionId),
        cuenta: await this.getCuenta(tx, organizacionId, lista),
        eventos: publicados.map((e) => {
          const suya = lista.find((s) => s.suscripcion.id === e.suscripcionId);
          const periodo =
            suya && getPeriodo(suya.suscripcion, suya.condiciones.eventos.ventana, e.periodoInicio);
          return {
            id: e.id,
            nombre: e.nombre,
            estado: e.estado,
            inicioAt: e.inicioAt,
            plan: suya?.plan.nombre ?? null,
            periodo: periodo ?? null,
            conExtra: e.conExtra,
          };
        }),
      };
    });
  }

  /**
   * El precio acordado, lo que falta y los pagos, de cada suscripción y de cada extra (HU-M509 §4).
   * Sin las notas ni los motivos: son internos.
   */
  private async getCuenta(tx: Tx, organizacionId: string, lista: readonly SuscripcionResuelta[]) {
    const pagos = await listPagos(tx, eq(pagosSuscripcion.organizacionId, organizacionId));
    const extras = await tx
      .select({ extra: suscripcionExtras, evento: eventos.nombre })
      .from(suscripcionExtras)
      .leftJoin(eventos, eq(eventos.id, suscripcionExtras.eventoId))
      .where(eq(suscripcionExtras.organizacionId, organizacionId))
      .orderBy(desc(suscripcionExtras.createdAt), desc(suscripcionExtras.id));
    const cargos = [
      ...lista.toReversed().map(({ suscripcion, plan, estado }) => ({
        id: suscripcion.id,
        concepto: `Plan ${plan.nombre}`,
        detalle: `Del ${formatDia(suscripcion.inicioAt)} al ${formatUltimoDia(suscripcion.finAt)}`,
        vigente: estado !== 'cancelada',
        precioAcordado: suscripcion.precioAcordado,
        moneda: suscripcion.moneda,
        suyos: getPagosDe(pagos, { suscripcionId: suscripcion.id }),
      })),
      ...extras.map(({ extra, evento }) => ({
        id: extra.id,
        concepto: getTextoExtra(extra as ExtraPlan),
        detalle: extra.eventoId ? `Para ${evento ?? 'un borrador que borraste'}` : 'Para tu plan',
        vigente: extra.anuladoAt === null,
        precioAcordado: extra.precioAcordado,
        moneda: extra.moneda,
        suyos: getPagosDe(pagos, { extraId: extra.id }),
      })),
    ];
    return {
      cargos: cargos
        // Lo que ya no vale se muestra solo si tuvo pagos.
        .filter((c) => (c.vigente && c.precioAcordado !== null) || c.suyos.length > 0)
        .map(({ suyos, vigente, ...cargo }) => ({
          ...cargo,
          saldo: getSaldoDe(vigente ? cargo : { precioAcordado: null, moneda: null }, suyos),
        })),
      pagos: pagos
        // *Marcar como pagada* es un arreglo interno: se ve en el saldo.
        .filter((p) => p.tipo !== 'saldado')
        .map((p) => ({
          id: p.id,
          concepto: p.concepto,
          tipo: p.tipo,
          monto: p.monto,
          moneda: p.moneda,
          metodo: p.metodo,
          pagadoEl: p.pagadoEl,
          referencia: p.referencia,
          anulado: p.anulado !== null,
        })),
    };
  }

  private toSuscripcion(
    resuelta: SuscripcionResuelta,
    consumidos: Awaited<ReturnType<CondicionesService['listConsumidos']>>,
  ) {
    const { suscripcion, plan, estado, condiciones } = resuelta;
    const ahora = this.reloj.now();
    const periodos = [];
    let desde =
      ahora < suscripcion.inicioAt || ahora >= suscripcion.finAt ? suscripcion.inicioAt : ahora;
    // Vencida o cancelada ya no ofrece meses.
    while (
      (isSuscripcionActiva(estado) || estado === 'programada') &&
      periodos.length < PERIODOS_MAXIMO
    ) {
      const periodo = getPeriodo(suscripcion, condiciones.eventos.ventana, desde);
      if (!periodo) break;
      const { usados, disponibles } = getCupo(resuelta, periodo, consumidos);
      periodos.push({ ...periodo, usados, disponibles });
      desde = periodo.hasta;
    }
    return {
      estado,
      plan: plan.nombre,
      /** No se renueva: se elige otro plan. */
      piloto: plan.interno,
      inicioAt: suscripcion.inicioAt,
      finAt: suscripcion.finAt,
      condiciones,
      eventosExtra:
        resuelta.eventosExtra -
        consumidos.filter((c) => c.suscripcionId === suscripcion.id && c.conExtra).length,
      periodos,
    };
  }

  /** *Hablar con Pasitos*: un mensaje en la bandeja de *Contactos*, con su organización. */
  async createPedido(
    sesion: ContextoSesion,
    organizacionId: string,
    datos: DatosPedidoPlan,
  ): Promise<void> {
    await withOrganizacion(this.db, organizacionId, async (tx) => {
      const organizacion = await this.checkDueno(tx, sesion, organizacionId);
      const evento = datos.eventoId ? await this.getEventoCerrado(tx, datos.eventoId) : null;
      await lockSuscripcion(tx, organizacionId);
      const ahora = this.reloj.now();
      const [recientes] = await tx
        .select({ total: count(), primero: min(pedidosPlan.createdAt) })
        .from(pedidosPlan)
        .where(gt(pedidosPlan.createdAt, new Date(ahora.getTime() - DIA_MS)));
      if (recientes && recientes.total >= PEDIDOS_PLAN_POR_DIA) {
        const desde = new Date((recientes.primero ?? ahora).getTime() + DIA_MS);
        const { fecha, hora } = formatFechaHora(desde);
        throw new AppError('DEMASIADOS_INTENTOS', {
          detail: `Ya recibimos tus ${String(PEDIDOS_PLAN_POR_DIA)} mensajes de hoy y te vamos a responder. Puedes volver a escribir el ${fecha} desde las ${hora}.`,
          meta: { reintentarEnSegundos: Math.ceil((desde.getTime() - ahora.getTime()) / 1000) },
        });
      }
      const lista = await this.condiciones.listSuscripciones(tx, organizacionId);
      const actual = lista.find((s) => isSuscripcionActiva(s.estado));
      const plan = actual?.plan.nombre ?? 'Sin plan activo';
      const id = uuidv7();
      const borrarAt = new Date(ahora);
      borrarAt.setMonth(borrarAt.getMonth() + MESES_CONTACTO);
      await tx.insert(mensajesContacto).values({
        id,
        nombre: sesion.usuario.nombre,
        email: sesion.usuario.email,
        organizacion: organizacion.nombre,
        mensaje: datos.mensaje,
        versionPrivacidad: VERSION_TERMINOS,
        createdAt: ahora,
        borrarAt,
      });
      await tx.insert(pedidosPlan).values({
        mensajeId: id,
        organizacionId,
        pedido: datos.pedido,
        eventoId: datos.eventoId,
        createdAt: ahora,
      });
      const admins = await tx
        .select({ email: usuarios.email })
        .from(usuarios)
        .where(and(isNotNull(usuarios.rolPlataforma), eq(usuarios.estado, 'activo')));
      for (const admin of admins) {
        await this.correos.enqueue(tx, {
          tipo: 'pedido_plan',
          destinatario: admin.email,
          refId: id,
          datos: {
            organizacion: organizacion.nombre,
            plan,
            pedido: evento
              ? `${PEDIDOS_PLAN[datos.pedido]} (${evento.nombre})`
              : PEDIDOS_PLAN[datos.pedido],
            enlace: `${this.publicUrl}/plataforma/contactos/${id}`,
          },
        });
      }
      await this.bitacora.record(tx, {
        actor: {
          tipo: 'usuario',
          id: sesion.usuario.id,
          nombre: sesion.usuario.nombre,
          rol: 'dueno',
          dispositivo: sesion.dispositivo,
        },
        accion: 'plan.solicitud',
        organizacionId,
        eventoId: datos.eventoId,
        despues: { pedido: datos.pedido },
      });
    });
  }

  /** El que se pide desbloquear: de esta organización (RLS) y cerrado. */
  private async getEventoCerrado(tx: Tx, eventoId: string) {
    const [evento] = await tx
      .select({ nombre: eventos.nombre, estado: eventos.estado })
      .from(eventos)
      .where(eq(eventos.id, eventoId));
    if (!evento) throw new AppError('NO_ENCONTRADO');
    if (evento.estado !== 'cerrado') throw new AppError('REPORTE_NO_DISPONIBLE');
    return evento;
  }

  /** Sin ser dueño: 404 (no se revela la organización). */
  private async checkDueno(tx: Tx, sesion: ContextoSesion, organizacionId: string) {
    const [fila] = await tx
      .select({ nombre: organizaciones.nombre, esDemo: organizaciones.esDemo })
      .from(miembrosOrganizacion)
      .innerJoin(organizaciones, eq(organizaciones.id, miembrosOrganizacion.organizacionId))
      .where(
        and(
          eq(miembrosOrganizacion.organizacionId, organizacionId),
          eq(miembrosOrganizacion.usuarioId, sesion.usuario.id),
          eq(miembrosOrganizacion.estado, 'activo'),
          eq(miembrosOrganizacion.rol, 'dueno'),
        ),
      );
    if (!fila) {
      throw new AppError('NO_ENCONTRADO');
    }
    return fila;
  }
}
