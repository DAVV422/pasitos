import { HttpClient, HttpHeaders, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type {
  EstadoConexion,
  PedidoPlan,
  ResumenEnVivo,
  RolEvento,
  TipoEvento,
} from '@pasitos/dominio';
import type {
  AjustesAvisos,
  AsistentesContacto,
  EntradaComunidad,
  EstadoCuenta,
  EstadoSolicitud,
  EventosAnio,
  RolFiltroCuenta,
  TipoComunidad,
} from '@pasitos/dominio/esquemas';
import type {
  esquemaAprobarSolicitud,
  esquemaCrearPlan,
  esquemaDarExtra,
  esquemaEditarPlan,
  esquemaRegistrarPago,
  esquemaVersionPlan,
} from '@pasitos/dominio/esquemas';
import { firstValueFrom } from 'rxjs';
import type { z } from 'zod';
import type {
  CambiosSuscripcion,
  DatosSuscripcion,
  ExtrasDeOrganizacion,
  FiltrosPagos,
  PagoFila,
  PlanDetalle,
  PlanFila,
  SuscripcionesDeOrganizacion,
  SuscripcionFila,
  TotalPagos,
} from './planes';

export interface Pagina<T> {
  readonly items: readonly T[];
  readonly pagination: { readonly nextCursor: string | null };
}

export interface OrganizacionFila {
  readonly id: string;
  readonly nombre: string;
  readonly slug: string;
  readonly estado: 'activa' | 'suspendida';
  readonly esDemo: boolean;
  readonly eventos: Readonly<Record<string, number>>;
  readonly dueno: {
    readonly nombre: string | null;
    readonly email: string;
    readonly estado: string;
  } | null;
}

export interface OrganizacionDetalle {
  readonly id: string;
  readonly nombre: string;
  readonly slug: string;
  readonly estado: 'activa' | 'suspendida';
  readonly esDemo: boolean;
  readonly duenos: readonly {
    readonly id: string;
    readonly estado: string;
    readonly nombre: string | null;
    readonly email: string;
    readonly aceptadoAt: string | null;
  }[];
  readonly eventos: readonly {
    readonly id: string;
    readonly nombre: string;
    readonly tipo: TipoEvento;
    readonly estado: string;
    readonly inicioAt: string;
    readonly finAt: string;
  }[];
}

export interface EventoFila {
  readonly id: string;
  readonly nombre: string;
  readonly tipo: TipoEvento;
  readonly estado: string;
  readonly inicioAt: string;
  readonly finAt: string;
  readonly contratoId: string | null;
  readonly intervaloAnclajeMin: number | null;
  readonly ultimoLoteConfirmadoAt: string | null;
  /** HU-M507 §3: más presentes que los de su plan. */
  readonly excedente?: { readonly presentes: number; readonly maximo: number } | null;
  /** HU-M512 §2: ya era su hora y la organización no tiene una suscripción activa. */
  readonly sinIniciar?: boolean;
  readonly organizacion: { readonly id: string; readonly nombre: string };
}

/** HU-M516: el evento de un cliente, en la consola. */
export interface EventoDetalle {
  readonly id: string;
  readonly nombre: string;
  readonly tipo: TipoEvento;
  readonly estado: string;
  readonly inicioAt: string;
  readonly finAt: string;
  readonly cerradoAt: string | null;
  readonly cierreEstado: string | null;
  readonly contratoId: string | null;
  readonly intervaloAnclajeMin: number | null;
  readonly ultimoLoteConfirmadoAt: string | null;
  /** HU-M507 §3: más presentes que los de su plan. */
  readonly excedente?: { readonly presentes: number; readonly maximo: number } | null;
  readonly organizacion: { readonly id: string; readonly nombre: string };
  readonly dueno: {
    readonly nombre: string | null;
    readonly email: string;
    readonly estado: 'activo' | 'invitado';
  } | null;
  readonly equipo: readonly {
    readonly id: string;
    /** `null`: todavía no aceptó la invitación. */
    readonly nombre: string | null;
    readonly rol: RolEvento;
    readonly estado: string;
    readonly sponsor: string | null;
  }[];
  readonly sponsors: readonly { readonly id: string; readonly nombre: string }[];
  readonly dia: Pick<ResumenEnVivo, 'asistencia' | 'participacion'>;
  readonly dispositivos: readonly {
    readonly id: string;
    readonly tipo: 'pantalla' | 'mesa';
    readonly nombre: string;
    readonly conexion: EstadoConexion;
    readonly ultimoContactoAt: string | null;
  }[];
  /** `null`: hay que pedir el motivo para abrir su panel. */
  readonly acceso: AccesoEvento | null;
}

export interface AccesoEvento {
  /** Ya tiene un rol en ese evento: entra con él, no en modo lectura. */
  readonly rolPropio: boolean;
  readonly venceAt: string | null;
}

/** HU-M517: lo que va a pasar al cerrar, con los números de ahora. */
export interface VistaPreviaCierre {
  readonly personasConSaldo: number;
  readonly puntosSinUsar: number;
  readonly cobrosPendientes: number;
  readonly fotosSinRevisar: number;
}

export interface FiltrosEventos {
  readonly q?: string;
  readonly organizacionId?: string;
  readonly estado?: string;
  readonly tipo?: string;
  readonly cursor?: string | null;
}

export interface CostoRed {
  readonly transacciones: number;
  readonly comisionStroops: string;
  readonly comisionXlm: string;
  readonly porOperacion: Readonly<
    Record<string, { cantidad: number; comisionStroops: string; comisionXlm: string }>
  >;
}

export interface PersonaFila {
  readonly id: string;
  readonly email: string;
  readonly nombre: string;
  readonly rolPlataforma: 'superadmin' | 'admin' | 'soporte' | null;
  readonly estado: string;
  readonly aceptado: boolean;
  readonly segundoFactor: boolean;
}

/** HU-M501: una cuenta de la lista de usuarios. */
export interface CuentaFila {
  readonly id: string;
  readonly nombre: string;
  readonly email: string;
  readonly rolPlataforma: PersonaFila['rolPlataforma'];
  readonly estado: EstadoCuenta;
  readonly segundoFactor: boolean;
  readonly ultimoUsoAt: string | null;
  /** Organizaciones de las que es dueño y eventos donde es parte del equipo. */
  readonly organizaciones: number;
  readonly eventos: number;
}

export interface FiltrosCuentas {
  readonly q?: string;
  readonly rol?: RolFiltroCuenta;
  readonly organizacionId?: string;
  readonly estado?: EstadoCuenta;
  readonly cursor?: string;
}

/** HU-M502: la ficha de una cuenta. */
export interface CuentaDetalle {
  readonly id: string;
  readonly nombre: string;
  readonly email: string;
  readonly rolPlataforma: PersonaFila['rolPlataforma'];
  readonly estado: EstadoCuenta;
  readonly createdAt: string;
  readonly ultimoUsoAt: string | null;
  /** En espera por intentos fallidos: no es un bloqueo. */
  readonly enEsperaHasta: string | null;
  readonly segundoFactor: { readonly appDeCodigos: boolean; readonly passkeys: number };
  readonly organizaciones: readonly {
    readonly id: string;
    readonly nombre: string;
    readonly estado: string;
    readonly participa: boolean;
    readonly eventos: number;
  }[];
  readonly eventos: number;
  readonly eventosEnCurso: readonly { readonly id: string; readonly nombre: string }[];
  readonly sesiones: readonly {
    readonly id: string;
    readonly dispositivo: string | null;
    readonly ultimoUsoAt: string;
  }[];
  readonly historial: readonly {
    readonly id: string;
    readonly cuando: string;
    readonly quien: string;
    readonly texto: string;
    readonly motivo: string | null;
  }[];
}

export interface EventoDeCuenta {
  readonly id: string;
  readonly nombre: string;
  readonly estado: string;
  readonly inicioAt: string;
  readonly organizacion: string;
  readonly rol: RolEvento;
  readonly participa: boolean;
  readonly sponsor: string | null;
}

export interface FilaBitacora {
  readonly id: string;
  readonly cuando: string;
  readonly quien: { readonly nombre: string; readonly rol: string | null; readonly tipo: string };
  readonly accion: string;
  readonly texto: string;
  readonly objeto: { readonly tipo: string; readonly nombre: string | null } | null;
  readonly antes: Record<string, unknown> | null;
  readonly despues: Record<string, unknown> | null;
}

const BASE = '/api/v1/plataforma';

/** HU-410: un mensaje del formulario de contacto, en la lista. */
export interface ContactoFila {
  readonly id: string;
  readonly nombre: string;
  readonly organizacion: string | null;
  readonly tipoEvento: string | null;
  readonly asistentesAprox: string | null;
  readonly estado: 'nuevo' | 'respondido' | 'descartado';
  readonly createdAt: string;
  /** HU-M508 §3: si llegó desde *Mi plan*, qué necesita. */
  readonly pedido?: PedidoPlan | null;
}

export interface ContactoDetalle extends ContactoFila {
  readonly email: string;
  readonly mensaje: string;
  readonly notaInterna: string | null;
  readonly atendidoAt: string | null;
  readonly borrarAt: string;
  readonly pedidoPlan?: {
    readonly pedido: PedidoPlan;
    readonly organizacion: { readonly id: string; readonly nombre: string };
    /** Al pedir el reporte completo de un evento (HU-M514). */
    readonly evento: { readonly id: string; readonly nombre: string } | null;
  } | null;
}

type EstadoInvitacion = 'aceptada' | 'pendiente' | 'vencida';

/** Una solicitud del plan Comunidad, en la lista (HU-M515). */
export interface SolicitudFila {
  readonly id: string;
  readonly nombre: string;
  readonly tipo: TipoComunidad;
  /** `null`: se borraron sus datos personales. */
  readonly responsable: string | null;
  readonly asistentesAprox: AsistentesContacto;
  readonly estado: EstadoSolicitud;
  readonly createdAt: string;
  readonly posibleDuplicada: boolean;
  readonly invitacion: EstadoInvitacion | null;
}

/** Cuántas se aprobaron en el mes. `maximo` nulo: sin máximo. */
export interface AprobacionesMes {
  readonly aprobadas: number;
  readonly maximo: number | null;
}

export interface SolicitudDetalle extends Omit<SolicitudFila, 'posibleDuplicada' | 'invitacion'> {
  readonly email: string | null;
  readonly enlace: string | null;
  readonly eventosAnio: EventosAnio;
  readonly entrada: EntradaComunidad;
  readonly comentario: string | null;
  readonly pregunta: string | null;
  readonly motivo: string | null;
  readonly notaInterna: string | null;
  readonly atendidaPor: string | null;
  readonly resueltaAt: string | null;
  readonly datosBorradosAt: string | null;
  readonly organizacion: { readonly id: string; readonly nombre: string } | null;
  readonly duplicadas: {
    readonly solicitudes: readonly {
      readonly id: string;
      readonly nombre: string;
      readonly estado: EstadoSolicitud;
      readonly createdAt: string;
    }[];
    readonly organizaciones: readonly {
      readonly id: string;
      readonly nombre: string;
      readonly duenos: readonly string[];
    }[];
  };
  readonly invitacion: { readonly estado: EstadoInvitacion; readonly vence: string | null } | null;
  readonly mes: AprobacionesMes;
}

function toParams(valores: Readonly<Record<string, string | null | undefined>>): HttpParams {
  let params = new HttpParams();
  for (const [clave, valor] of Object.entries(valores)) {
    if (valor) {
      params = params.set(clave, valor);
    }
  }
  return params;
}

/** Repetir el mismo pedido no lo hace dos veces: la clave la guarda quien lo envía. */
const conClave = (clave: string) => ({ headers: new HttpHeaders({ 'Idempotency-Key': clave }) });

/** `/plataforma` del API (HU-202). */
@Injectable({ providedIn: 'root' })
export class PlataformaApi {
  private readonly http = inject(HttpClient);

  listOrganizaciones(filtros: { q?: string; cursor?: string | null }) {
    return firstValueFrom(
      this.http.get<Pagina<OrganizacionFila>>(`${BASE}/organizaciones`, {
        params: toParams(filtros),
      }),
    );
  }

  getOrganizacion(id: string) {
    return firstValueFrom(this.http.get<OrganizacionDetalle>(`${BASE}/organizaciones/${id}`));
  }

  createOrganizacion(datos: {
    nombre: string;
    duenoEmail: string;
    duenoNombre: string;
    suscripcion: DatosSuscripcion;
  }) {
    return firstValueFrom(this.http.post<{ id: string }>(`${BASE}/organizaciones`, datos));
  }

  updateOrganizacion(id: string, datos: { estado?: 'activa' | 'suspendida'; motivo?: string }) {
    return firstValueFrom(this.http.patch<void>(`${BASE}/organizaciones/${id}`, datos));
  }

  inviteDueno(id: string, datos: { email: string; nombre: string; motivo: string }) {
    return firstValueFrom(this.http.post<void>(`${BASE}/organizaciones/${id}/dueno`, datos));
  }

  createEventoPrueba(id: string, datos: { nombre: string; inicioAt: string; finAt: string }) {
    return firstValueFrom(
      this.http.post<{ id: string }>(`${BASE}/organizaciones/${id}/eventos-prueba`, datos),
    );
  }

  listPlanes() {
    return firstValueFrom(this.http.get<Pagina<PlanFila>>(`${BASE}/planes`));
  }

  getPlan(id: string) {
    return firstValueFrom(this.http.get<PlanDetalle>(`${BASE}/planes/${id}`));
  }

  createPlan(datos: z.input<typeof esquemaCrearPlan>) {
    return firstValueFrom(this.http.post<{ id: string }>(`${BASE}/planes`, datos));
  }

  updatePlan(id: string, datos: z.input<typeof esquemaEditarPlan>) {
    return firstValueFrom(this.http.patch<void>(`${BASE}/planes/${id}`, datos));
  }

  saveBorradorPlan(id: string, datos: z.input<typeof esquemaVersionPlan>) {
    return firstValueFrom(this.http.put<void>(`${BASE}/planes/${id}/borrador`, datos));
  }

  publishPlan(id: string) {
    return firstValueFrom(this.http.post<unknown>(`${BASE}/planes/${id}/publicar`, {}));
  }

  listSuscripciones(filtros: {
    estado?: string | null;
    planId?: string | null;
    conSaldo?: 'true' | null;
    cursor?: string | null;
    limit?: string;
  }) {
    return firstValueFrom(
      this.http.get<Pagina<SuscripcionFila>>(`${BASE}/suscripciones`, {
        params: toParams(filtros),
      }),
    );
  }

  listSuscripcionesDe(organizacionId: string) {
    return firstValueFrom(
      this.http.get<SuscripcionesDeOrganizacion>(
        `${BASE}/organizaciones/${organizacionId}/suscripciones`,
      ),
    );
  }

  createSuscripcion(organizacionId: string, datos: DatosSuscripcion) {
    return firstValueFrom(
      this.http.post<{ id: string }>(
        `${BASE}/organizaciones/${organizacionId}/suscripciones`,
        datos,
      ),
    );
  }

  updateSuscripcion(id: string, datos: CambiosSuscripcion) {
    return firstValueFrom(this.http.patch<void>(`${BASE}/suscripciones/${id}`, datos));
  }

  continueSuscripcion(id: string, accion: 'renovar' | 'cambiar-plan', datos: DatosSuscripcion) {
    return firstValueFrom(
      this.http.post<{ id: string }>(`${BASE}/suscripciones/${id}/${accion}`, datos),
    );
  }

  setSuscripcionSuspendida(id: string, suspendida: boolean, motivo: string) {
    return firstValueFrom(
      this.http.post<void>(
        `${BASE}/suscripciones/${id}/${suspendida ? 'suspender' : 'reactivar'}`,
        { motivo },
      ),
    );
  }

  cancelSuscripcion(
    id: string,
    datos: { motivo: string; confirmacion: string; cancelarRenovacion: boolean },
  ) {
    return firstValueFrom(this.http.post<void>(`${BASE}/suscripciones/${id}/cancelar`, datos));
  }

  listExtras(organizacionId: string) {
    return firstValueFrom(
      this.http.get<ExtrasDeOrganizacion>(`${BASE}/organizaciones/${organizacionId}/extras`),
    );
  }

  createExtra(organizacionId: string, datos: z.input<typeof esquemaDarExtra>, clave: string) {
    return firstValueFrom(
      this.http.post<{ id: string }>(
        `${BASE}/organizaciones/${organizacionId}/extras`,
        datos,
        conClave(clave),
      ),
    );
  }

  annulExtra(id: string, motivo: string) {
    return firstValueFrom(this.http.post<void>(`${BASE}/extras/${id}/anular`, { motivo }));
  }

  passExtra(id: string, suscripcionId: string, clave: string) {
    return firstValueFrom(
      this.http.post<{ id: string }>(
        `${BASE}/extras/${id}/pasar`,
        { suscripcionId },
        conClave(clave),
      ),
    );
  }

  listPagos(filtros: FiltrosPagos & { readonly cursor?: string | null }) {
    return firstValueFrom(
      this.http.get<Pagina<PagoFila> & { readonly totales: readonly TotalPagos[] }>(
        `${BASE}/pagos`,
        { params: toParams({ ...filtros }) },
      ),
    );
  }

  downloadPagos(filtros: FiltrosPagos) {
    return firstValueFrom(
      this.http.get(`${BASE}/pagos/csv`, {
        params: toParams({ ...filtros }),
        responseType: 'blob',
      }),
    );
  }

  createPago(suscripcionId: string, datos: z.input<typeof esquemaRegistrarPago>, clave: string) {
    return firstValueFrom(
      this.http.post<{ id: string }>(
        `${BASE}/suscripciones/${suscripcionId}/pagos`,
        datos,
        conClave(clave),
      ),
    );
  }

  annulPago(id: string, motivo: string) {
    return firstValueFrom(this.http.post<void>(`${BASE}/pagos/${id}/anular`, { motivo }));
  }

  getAvisosVencimiento() {
    return firstValueFrom(this.http.get<AjustesAvisos>(`${BASE}/avisos-vencimiento`));
  }

  updateAvisosVencimiento(ajustes: AjustesAvisos) {
    return firstValueFrom(this.http.put<void>(`${BASE}/avisos-vencimiento`, ajustes));
  }

  /** Lo que nadie atendió, para los números del menú (HU-M515 §3). */
  getPendientes() {
    return firstValueFrom(
      this.http.get<{ readonly solicitudes: number; readonly contactos: number }>(
        `${BASE}/pendientes`,
      ),
    );
  }

  listSolicitudes(filtros: { estado?: string | null; cursor?: string | null }) {
    return firstValueFrom(
      this.http.get<Pagina<SolicitudFila> & { readonly mes: AprobacionesMes }>(
        `${BASE}/solicitudes`,
        { params: toParams(filtros) },
      ),
    );
  }

  getSolicitud(id: string) {
    return firstValueFrom(this.http.get<SolicitudDetalle>(`${BASE}/solicitudes/${id}`));
  }

  /** Devuelve la organización que quedó con el plan. */
  approveSolicitud(id: string, datos: z.input<typeof esquemaAprobarSolicitud>) {
    return firstValueFrom(
      this.http.post<{ id: string }>(`${BASE}/solicitudes/${id}/aprobar`, datos),
    );
  }

  rejectSolicitud(id: string, motivo: string) {
    return firstValueFrom(this.http.post<void>(`${BASE}/solicitudes/${id}/rechazar`, { motivo }));
  }

  askSolicitud(id: string, pregunta: string) {
    return firstValueFrom(
      this.http.post<void>(`${BASE}/solicitudes/${id}/pedir-informacion`, { pregunta }),
    );
  }

  resendInvitacionSolicitud(id: string) {
    return firstValueFrom(
      this.http.post<void>(`${BASE}/solicitudes/${id}/reenviar-invitacion`, {}),
    );
  }

  deleteDatosSolicitud(id: string) {
    return firstValueFrom(this.http.post<void>(`${BASE}/solicitudes/${id}/borrar-datos`, {}));
  }

  updateNotaSolicitud(id: string, notaInterna: string | null) {
    return firstValueFrom(this.http.patch<void>(`${BASE}/solicitudes/${id}`, { notaInterna }));
  }

  listContactos(filtros: { estado?: string | null; cursor?: string | null }) {
    return firstValueFrom(
      this.http.get<Pagina<ContactoFila> & { nuevos: number }>(`${BASE}/contactos`, {
        params: toParams(filtros),
      }),
    );
  }

  getContacto(id: string) {
    return firstValueFrom(this.http.get<ContactoDetalle>(`${BASE}/contactos/${id}`));
  }

  updateContacto(
    id: string,
    cambios: { estado?: ContactoFila['estado']; notaInterna?: string | null },
  ) {
    return firstValueFrom(this.http.patch<void>(`${BASE}/contactos/${id}`, cambios));
  }

  listEventos(filtros: FiltrosEventos) {
    return firstValueFrom(
      this.http.get<Pagina<EventoFila>>(`${BASE}/eventos`, { params: toParams({ ...filtros }) }),
    );
  }

  getEvento(id: string) {
    return firstValueFrom(this.http.get<EventoDetalle>(`${BASE}/eventos/${id}`));
  }

  /** HU-M516: 8 horas de lectura. Sin motivo solo si ya hay un acceso vigente. */
  openAcceso(id: string, motivo?: string) {
    return firstValueFrom(
      this.http.post<AccesoEvento>(`${BASE}/eventos/${id}/acceso`, motivo ? { motivo } : {}),
    );
  }

  /** El panel del organizador es otra app: se va con una carga completa. */
  goToPanel(id: string, ruta = ''): void {
    window.location.assign(`/admin/eventos/${id}${ruta}`);
  }

  getVistaPreviaCierre(id: string) {
    return firstValueFrom(
      this.http.get<VistaPreviaCierre>(`${BASE}/eventos/${id}/cierre/vista-previa`),
    );
  }

  pauseEvento(id: string, motivo: string) {
    return firstValueFrom(this.http.post<void>(`${BASE}/eventos/${id}/pausar`, { motivo }));
  }

  closeEvento(id: string, motivo: string, confirmacion: string) {
    return firstValueFrom(
      this.http.post<unknown>(`${BASE}/eventos/${id}/cerrar`, { motivo, confirmacion }),
    );
  }

  /** HU-324: el ZIP de las fotos autorizadas; el enlace sale de `getOperacion`. */
  createDescargaFotos(eventoId: string) {
    return firstValueFrom(
      this.http.post<{ operacionId: string }>(`${BASE}/eventos/${eventoId}/fotos/descargas`, {}),
    );
  }

  getOperacion(eventoId: string, id: string) {
    return firstValueFrom(
      this.http.get<{
        readonly estado: 'en_cola' | 'procesando' | 'lista' | 'fallida' | 'confirmada';
        readonly error: string | null;
        readonly descarga: { readonly url: string } | null;
      }>(`${BASE}/eventos/${eventoId}/operaciones/${id}`),
    );
  }

  updateIntervalo(id: string, intervaloAnclajeMin: number | null, motivo: string) {
    return firstValueFrom(
      this.http.patch<void>(`${BASE}/eventos/${id}`, { intervaloAnclajeMin, motivo }),
    );
  }

  getCostoRed(filtros: { mes?: string; eventoId?: string }) {
    return firstValueFrom(
      this.http.get<CostoRed>(`${BASE}/costo-red`, { params: toParams(filtros) }),
    );
  }

  /** El equipo de Pasitos. */
  listPersonas() {
    return firstValueFrom(this.http.get<Pagina<PersonaFila>>(`${BASE}/usuarios`));
  }

  /** `POST`: lo buscado puede ser un correo y no va en la URL (HU-M501). */
  searchCuentas(filtros: FiltrosCuentas) {
    return firstValueFrom(this.http.post<Pagina<CuentaFila>>(`${BASE}/usuarios/buscar`, filtros));
  }

  getCuenta(id: string) {
    return firstValueFrom(this.http.get<CuentaDetalle>(`${BASE}/usuarios/${id}`));
  }

  listEventosDeCuenta(id: string, cursor?: string | null) {
    return firstValueFrom(
      this.http.get<Pagina<EventoDeCuenta>>(`${BASE}/usuarios/${id}/eventos`, {
        params: toParams({ cursor }),
      }),
    );
  }

  updateEstadoCuenta(id: string, estado: 'activo' | 'bloqueado', motivo: string) {
    return firstValueFrom(
      this.http.patch<void>(`${BASE}/usuarios/${id}/estado`, { estado, motivo }),
    );
  }

  invitePersona(datos: { email: string; nombre: string; rol: 'admin' | 'soporte' }) {
    return firstValueFrom(this.http.post<{ id: string }>(`${BASE}/usuarios`, datos));
  }

  updateRol(id: string, rol: 'admin' | 'soporte' | null, motivo: string) {
    return firstValueFrom(this.http.patch<void>(`${BASE}/usuarios/${id}`, { rol, motivo }));
  }

  resetSegundoFactor(id: string, motivo: string, verificacion: string) {
    return firstValueFrom(
      this.http.post<void>(`${BASE}/usuarios/${id}/segundo-factor/restablecer`, {
        motivo,
        verificacion,
      }),
    );
  }

  listBitacora(cursor?: string | null) {
    return firstValueFrom(
      this.http.get<Pagina<FilaBitacora>>(`${BASE}/bitacora`, { params: toParams({ cursor }) }),
    );
  }
}
