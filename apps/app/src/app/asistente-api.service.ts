import { HttpClient, HttpContext, HttpHeaders } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type {
  ConQuienConectar,
  EnlaceReto,
  EstadoEnvioFoto,
  EstadoRetoAsistente,
  FormaPuntosConexion,
  PapelPersona,
  PreguntaApp,
  RequisitoPremio,
  Respuesta,
  TipoAcceso,
  VarianteCuestionario,
} from '@pasitos/dominio';
import type { LlavePublicaEc } from '@pasitos/firmas';
import { CLAVE_IDEMPOTENCIA, FIRMAR } from '@pasitos/web-core';
import { firstValueFrom } from 'rxjs';

const BASE = '/api/v1';

/** Lo que muestra la bienvenida antes de *Entrar* (API §5.1). */
export interface AccesoVisto {
  readonly evento: {
    readonly nombre: string;
    readonly inicioAt: string;
    readonly finAt: string;
    readonly logoUrl: string | null;
  };
  readonly asistente: { readonly nombre: string };
  readonly terminos: { readonly version: string; readonly privacidad: string };
  readonly yaVinculado: boolean;
}

/** `GET /app/estado` (HU-308 §1): lo que cambia. */
export interface EstadoApp {
  readonly asistente: {
    readonly codigo: string;
    readonly nombre: string;
    readonly estado: string;
    readonly grupos: readonly string[];
    readonly ci: { readonly cargado: boolean; readonly verificado: boolean };
    /** HU-411. */
    readonly celularCargado: boolean;
    /** El evento pide el correo y le falta. Una copia guardada de antes no lo trae. */
    readonly correoPendiente?: boolean;
  };
  readonly saldo: number;
  /** HU-M204: sacada del evento; la franja *"Ya no participas en este evento."* */
  readonly sacado?: boolean;
  /** HU-401: lo que venció al cierre. */
  readonly vencidos: number;
  readonly evento: {
    readonly id: string;
    readonly nombre: string;
    readonly estado: string;
    readonly inicioAt: string;
    readonly finAt: string;
    readonly nombrePuntos: string;
    readonly requiereCheckIn: boolean;
    /** HU-411. */
    readonly pedirCelular: 'no' | 'opcional' | 'obligatorio';
    readonly zonaHoraria: string;
    /** HU-401: el cierre programado. */
    readonly cierreProgramadoAt: string | null;
  };
  readonly retos: readonly EstadoRetoApp[];
  /** HU-M405: los retos ocultos que esta persona ya descubrió (no vienen en `/app/evento`). */
  readonly retosDescubiertos?: readonly DefinicionReto[];
  readonly premios: readonly {
    readonly id: string;
    readonly disponible: number;
    readonly pocos: boolean;
  }[];
  readonly ultimosMovimientos: readonly {
    readonly id: string;
    readonly tipo: string;
    readonly puntos: number;
    readonly detalle: string;
    readonly hora: string;
    readonly enStellar: boolean;
  }[];
}

export interface EstadoRetoApp {
  readonly id: string;
  readonly estado: EstadoRetoAsistente;
  readonly completadas: number;
  readonly desde: string | null;
  readonly completadoAt: string | null;
  /** HU-322: la última foto en un reto con foto y los intentos que le quedan. */
  readonly foto?: {
    readonly estado: string;
    readonly motivo: string | null;
    readonly intentosRestantes: number;
  } | null;
  /** HU-M405: el progreso, si es una ruta. */
  readonly ruta?: ProgresoRuta | null;
  /** HU-M407 a HU-M409: cómo va, si es un cuestionario. */
  readonly cuestionario?: EstadoCuestionario | null;
  /** HU-M418: cuántas conexiones lleva. */
  readonly conexion?: { readonly hechas: number; readonly meta: number };
}

/** HU-M418: cómo se gana un reto de conexión. */
export interface ConexionApp {
  readonly forma: FormaPuntosConexion;
  readonly meta: number;
  readonly conQuien: ConQuienConectar;
  readonly grupos: readonly string[];
}

/** *Mi QR* de los próximos minutos, y la hora del servidor. */
export interface QrsConexion {
  readonly ahora: string;
  readonly franjas: readonly {
    readonly qr: string;
    readonly desde: string;
    readonly hasta: string;
  }[];
}

export interface ConexionHecha {
  readonly estado: 'aceptada';
  readonly solicitudId: string;
  /** Nombre de pila e inicial. */
  readonly con: string;
  readonly retos: readonly {
    readonly retoId: string;
    readonly nombre: string;
    readonly hechas: number;
    readonly meta: number;
    readonly puntos: number;
  }[];
  readonly puntos: number;
  readonly saldo: number;
}

/** Lo que ve quien pidió: rechazada y vencida son lo mismo. */
export type SolicitudEnviada =
  | {
      readonly estado: 'pendiente';
      readonly solicitudId: string;
      readonly venceAt: string;
      readonly segundosRestantes: number;
    }
  | { readonly estado: 'no_completada'; readonly solicitudId: string }
  | ConexionHecha;

export interface SolicitudRecibida {
  readonly id: string;
  readonly de: string;
  readonly venceAt: string;
  readonly segundosRestantes: number;
  readonly retos: readonly {
    readonly nombre: string;
    readonly puntos: number;
    readonly sinPuntos: 'meta' | 'agotado' | 'falta' | null;
  }[];
}

export interface MiConexion {
  readonly id: string;
  readonly nombre: string;
  readonly at: string;
}

export interface EstadoCuestionario {
  /** T-M405: escaneó y puede responder. `venceAt` nulo: sin límite. */
  readonly desbloqueo: { readonly venceAt: string | null } | null;
  readonly intentosRestantes: number;
  readonly puedeReintentarAt: string | null;
  /** Empezó y no envió. */
  readonly abierto: { readonly id: string; readonly venceAt: string | null } | null;
  readonly claveAbierta: boolean;
  /** Ya respondió la encuesta, haya sumado o no. */
  readonly respondida: boolean;
  readonly esperandoCupo: boolean;
  readonly encuestaCerrada: boolean;
}

/** Lo que se sabe de un cuestionario antes de abrirlo: nunca sus preguntas. */
export interface CuestionarioApp {
  readonly variante: VarianteCuestionario;
  readonly candadoQr: boolean;
  readonly minutosParaResponder: number | null;
  readonly aperturaClave: string;
  readonly preguntas: number;
  readonly minimoCorrectas: number | null;
  readonly tiempoLimiteSegundos: number | null;
  readonly mostrarCorrectas: string;
  readonly anonima: boolean;
}

export interface ResultadoClave {
  readonly correcta: boolean;
  readonly puntos?: number;
  readonly saldo?: number;
  readonly intentosRestantes: number;
  readonly puedeReintentarAt: string | null;
}

export interface IntentoApp {
  readonly intentoId: string;
  readonly venceAt: string | null;
  /** Según el servidor: el reloj del celular puede estar mal. */
  readonly segundosRestantes: number | null;
  readonly masTiempo: boolean;
  readonly minimoCorrectas: number;
  readonly preguntas: readonly PreguntaApp[];
}

export interface ResultadoIntento {
  readonly aprobado: boolean;
  readonly vencido: boolean;
  readonly correctas: number;
  readonly total: number;
  readonly puntos: number;
  readonly saldo: number | null;
  /** Aprobó, pero ya no daba puntos: el código del motivo. */
  readonly sinPuntos: string | null;
  readonly intentosRestantes: number;
  readonly puedeReintentarAt: string | null;
}

export interface EncuestaAbierta {
  readonly anonima: boolean;
  readonly daPuntos: boolean;
  readonly preguntas: readonly PreguntaApp[];
}

export interface ResultadoEncuesta {
  readonly puntos: number;
  readonly saldo: number | null;
  readonly esperandoCupo: boolean;
}

export interface CorrectaApp {
  readonly id: string;
  readonly texto: string;
  readonly respuestas: readonly string[];
}

export interface ProgresoRuta {
  readonly regla: string;
  readonly enOrden: boolean;
  /** *"Se cumple con estos 6 retos."* */
  readonly frase: string;
  readonly cumplidos: number;
  readonly necesarios: number;
  readonly obligatoriosPendientes: number;
  readonly cumplida: boolean;
  /** En orden: aceptó un reto antes de su turno. */
  readonly perdida: boolean;
  readonly sellos: readonly {
    /** `null`: la persona todavía no lo descubrió. */
    readonly retoId: string | null;
    readonly obligatorio: boolean;
    readonly estado: 'cumplido' | 'pendiente' | 'anulado';
  }[];
}

/** `GET /app/evento`: lo que casi no cambia (la base de HU-309). */
export interface EventoApp {
  readonly id: string;
  readonly nombre: string;
  readonly logoUrl: string | null;
  readonly info: InfoEvento;
  readonly lugares: readonly LugarApp[];
  readonly sponsors: readonly SponsorApp[];
  readonly preguntas: readonly { readonly pregunta: string; readonly respuesta: string }[];
  readonly retos: readonly DefinicionReto[];
  readonly premios: readonly {
    readonly id: string;
    readonly nombre: string;
    readonly descripcion: string | null;
    readonly imagenUrl: string | null;
    readonly puntos: number;
    readonly maxPorPersona: number | null;
    /** HU-325: solo para un grupo (*VIP*). */
    readonly grupo: GrupoApp | null;
    /** HU-321: *"Lleva tu carnet"*. */
    readonly requiereCi: boolean;
    /** HU-413: cuándo se puede canjear. */
    readonly disponibleDesde: string | null;
    readonly disponibleHasta: string | null;
    /** T-M105 y HU-M117: de qué sponsor es y qué reto pide (un API viejo no los manda). */
    readonly sponsorId?: string | null;
    readonly requisito?: RequisitoPremio;
  }[];
  readonly agenda: readonly ActividadApp[];
  /** Opcional: la copia sin conexión de antes no la trae. */
  readonly personas?: readonly PersonaApp[];
}

/** HU-325: el grupo de un reto o premio exclusivo. */
export interface GrupoApp {
  readonly nombre: string;
  readonly color: string;
}

/** Lo de la pantalla *Información* (HU-309). El wifi va solo a la app del asistente. */
export interface InfoEvento {
  readonly descripcion: string | null;
  readonly contacto: string | null;
  readonly wifi: string | null;
  readonly inicioAt: string;
  readonly finAt: string;
  readonly lugarNombre: string | null;
  readonly lugarDireccion: string | null;
  readonly portadaUrl: string | null;
  /** El plano en 1200 px. */
  readonly planoUrl: string | null;
  readonly nombrePuntos: string;
}

export interface LugarApp {
  readonly id: string;
  readonly nombre: string;
  readonly tipo: string;
  readonly numeroMapa: number | null;
  readonly descripcion: string | null;
  /** HU-414: dónde está en el plano (de 0 a 1), o `null` si no se marcó. */
  readonly mapaX: number | null;
  readonly mapaY: number | null;
}

export interface SponsorApp {
  readonly id: string;
  readonly nombre: string;
  /** El logo en 400 px. */
  readonly logoUrl: string | null;
  readonly descripcion: string | null;
  readonly enlace: string | null;
  /** HU-M422: falta en lo que quedó guardado de antes; entonces es un sponsor. */
  readonly relacion?: string;
  readonly etiqueta?: string | null;
  readonly lugar: string | null;
  /** HU-414: para mostrarlo al tocar su lugar en el mapa. */
  readonly lugarId: string | null;
}

export interface PersonaBreve {
  readonly id: string;
  readonly nombre: string;
}

/** HU-M421: una persona invitada del evento. */
export interface PersonaApp extends PersonaBreve {
  readonly cargo: string | null;
  readonly descripcion: string | null;
  readonly fotoUrl: string | null;
  readonly enlace: string | null;
  readonly organizacion: string | null;
  readonly papeles: readonly PapelPersona[];
}

export interface DefinicionReto {
  readonly id: string;
  readonly nombre: string;
  readonly descripcion: string | null;
  readonly enlaces?: readonly EnlaceReto[];
  readonly puntos: number;
  readonly tipo: string;
  readonly lugar: string | null;
  readonly lugarId: string | null;
  readonly sponsorId: string | null;
  /** HU-325: solo para un grupo (*VIP*). */
  readonly grupo: GrupoApp | null;
  /** HU-322: en los retos con foto. */
  readonly instruccionFoto: string | null;
  readonly permiteGaleria: boolean;
  readonly autorizacionUso: string;
  readonly intentosMax: number;
  readonly cuestionario?: CuestionarioApp | null;
  readonly conexion?: ConexionApp | null;
  /** HU-M420: a quién hay que escanear y cuántas dan puntos. */
  readonly persona?: {
    readonly personas: readonly PersonaBreve[];
    readonly cuantas: number;
  } | null;
  readonly disponibleDesde: string | null;
  readonly disponibleHasta: string | null;
}

export interface ActividadApp {
  readonly id: string;
  readonly titulo: string;
  readonly inicioAt: string;
  /** `null`: sin hora de fin. */
  readonly finAt: string | null;
  readonly lugar: string | null;
  readonly expositor: string | null;
  /** HU-M421. Opcional: la copia sin conexión de antes no la trae. */
  readonly personas?: readonly PersonaBreve[];
  readonly retoId: string | null;
  /** Opcional: la copia sin conexión de antes no la trae. */
  readonly descripcion?: string | null;
}

/** `GET /app/mi-entrada` (HU-311 §1). */
export interface MiEntrada {
  readonly qr: string;
  readonly codigo: string;
  readonly nombre: string;
  readonly validoHasta: string;
  readonly grupos: readonly string[];
  readonly ci: { readonly cargado: boolean; readonly verificado: boolean };
}

/** Un movimiento del historial (HU-311 §2). */
export interface MovimientoHistorial {
  readonly id: string;
  readonly tipo: string;
  readonly puntos: number;
  readonly detalle: string;
  readonly hora: string;
  readonly estado: 'confirmado' | 'registrado_en_stellar';
  readonly enlaceStellar: string | null;
  readonly anulaMovimientoId: string | null;
}

export interface PaginaHistorial {
  readonly items: readonly MovimientoHistorial[];
  readonly pagination: { readonly limit: number; readonly nextCursor: string | null };
}

/** `GET /app/dispositivo` (HU-312 §1): sin IP ni huella. */
export interface DispositivoApp {
  readonly actual: {
    readonly modelo: string;
    readonly desde: string;
    readonly metodo: string;
    readonly puesto: string;
  } | null;
  readonly historial: readonly {
    readonly modelo: string;
    readonly desde: string;
    readonly anuladaAt: string;
    readonly motivo: string | null;
    readonly por: string;
  }[];
  readonly intentos: readonly {
    readonly modelo: string;
    readonly at: string;
    readonly que: string;
  }[];
  readonly avisos: readonly { readonly id: string; readonly estado: string; readonly at: string }[];
}

/** `POST /app/reclamos` (HU-310): lo ganado y el saldo que confirma el servidor. */
export interface ReclamoAceptado {
  /** Un API de antes no lo manda. */
  readonly tipo?: 'puntos';
  readonly movimientoId: string;
  readonly reto: { readonly id: string; readonly nombre: string };
  readonly puntos: number;
  readonly saldo: number;
  /** HU-M420: a quién escaneó, y cuántas lleva de las que dan puntos. */
  readonly persona?: { readonly nombre: string };
  readonly hechas?: number;
  readonly cuantas?: number;
}

/** HU-M420: esa persona está en varios retos y hay que elegir cuál. */
export interface ElegirRetoPersona {
  readonly tipo: 'elegir';
  readonly persona: { readonly nombre: string };
  readonly retos: readonly {
    readonly id: string;
    readonly nombre: string;
    readonly puntos: number;
  }[];
  readonly prueba: string;
}

/** T-M405: el QR de un reto con candado no da puntos, lo abre. */
export interface RetoDesbloqueado {
  readonly tipo: 'desbloqueo';
  readonly retoId: string;
  readonly reto: { readonly id: string; readonly nombre: string };
  readonly venceAt: string | null;
}

/** HU-313: el cobro de la mesa, antes de pagarlo. */
export interface ItemCobro {
  readonly premioId: string;
  readonly nombre: string;
  readonly cantidad: number;
  readonly puntos: number;
}

export interface VistaCobro {
  readonly id: string;
  readonly mesa: string;
  readonly items: readonly ItemCobro[];
  readonly total: number;
  readonly saldo: number;
  readonly saldoDespues: number;
  readonly expiraAt: string;
  readonly estado: 'pendiente';
  readonly requiereCi: boolean;
}

export interface CanjeConfirmado {
  readonly comprobante: string;
  readonly items: readonly ItemCobro[];
  readonly total: number;
  readonly saldo: number;
}

export interface DatosVincular {
  readonly tipo: TipoAcceso;
  readonly token: string;
  readonly llavePublica: LlavePublicaEc;
  readonly deviceId: string;
  readonly senales?: Readonly<Record<string, string | number | boolean | null>>;
  readonly terminos: { readonly version: string; readonly privacidad: string };
}

/** Lo que ve la persona al abrir un QR de registro (HU-319 §4). */
export interface RegistroVisto {
  readonly evento: { readonly nombre: string; readonly logoUrl: string | null };
  readonly qr: { readonly nombre: string };
  readonly terminos: { readonly version: string; readonly privacidad: string };
  readonly permisoHasta: string;
  /** HU-321: si el evento pide el carnet (opcional). */
  readonly pideCarnet: boolean;
  /** HU-411. */
  readonly pideCelular: 'no' | 'opcional' | 'obligatorio';
  readonly pideCorreo: 'no' | 'opcional' | 'obligatorio';
}

/** Lo que manda el formulario del autorregistro (HU-320 §2). */
export interface DatosRegistro {
  readonly nombre: string;
  readonly email: string | null;
  readonly ci: string | null;
  readonly celular: string | null;
  readonly deviceId: string;
  readonly llavePublica: LlavePublicaEc;
  readonly senales?: Record<string, string | number | boolean | null>;
  readonly terminos: { readonly version: string; readonly privacidad: string };
}

/** Una foto de la persona, en *Mis fotos* (HU-324 y la galería). */
export interface MiFoto {
  readonly id: string;
  readonly reto: string;
  readonly estado: EstadoEnvioFoto;
  readonly motivo: string | null;
  readonly autorizaUso: boolean;
  /** Las tres son `null` si no hay imagen: se procesa, no se pudo leer, es inapropiada. */
  readonly miniatura: string | null;
  /** 1200 px, para la pantalla completa. */
  readonly imagen: string | null;
  /** La original (WebP sin metadatos), para bajarla. */
  readonly descarga: string | null;
  readonly enviadaAt: string;
}

/** *Mis datos* (HU-320 §4). */
export interface MisDatos {
  readonly nombre: string;
  readonly email: string | null;
  readonly ci: string | null;
  readonly ciVerificado: boolean;
  /** HU-411: `+59171234567`, o `null`. */
  readonly celular: string | null;
  readonly pideCelular: 'no' | 'opcional' | 'obligatorio';
  readonly pideCorreo: 'no' | 'opcional' | 'obligatorio';
}

/** El API del asistente: ningún componente usa HttpClient directo (AGENTS.md). */
@Injectable({ providedIn: 'root' })
export class AsistenteApi {
  private readonly http = inject(HttpClient);

  describeAcceso(tipo: TipoAcceso, token: string): Promise<AccesoVisto> {
    return firstValueFrom(
      this.http.get<AccesoVisto>(
        `${BASE}/acceso/${encodeURIComponent(tipo)}/${encodeURIComponent(token)}`,
      ),
    );
  }

  vincular(datos: DatosVincular): Promise<EstadoApp> {
    return firstValueFrom(this.http.post<EstadoApp>(`${BASE}/acceso/vincular`, datos));
  }

  /** HU-319: abrir el QR de registro (deja el permiso en la cookie `px_registro`). */
  openRegistro(tipo: string, codigo: string): Promise<RegistroVisto> {
    return firstValueFrom(
      this.http.get<RegistroVisto>(
        `${BASE}/app/registro/${encodeURIComponent(tipo)}/${encodeURIComponent(codigo)}`,
      ),
    );
  }

  /** HU-320: crear la cuenta. La misma clave en los reintentos. */
  register(datos: DatosRegistro, clave: string): Promise<EstadoApp & { yaRegistrado: boolean }> {
    return firstValueFrom(
      this.http.post<EstadoApp & { yaRegistrado: boolean }>(`${BASE}/app/registro`, datos, {
        headers: new HttpHeaders({ 'Idempotency-Key': clave }),
      }),
    );
  }

  /** *Mis fotos* (HU-324). */
  listMisFotos(): Promise<{ readonly items: readonly MiFoto[] }> {
    return firstValueFrom(
      this.http.get<{ readonly items: readonly MiFoto[] }>(`${BASE}/app/fotos`),
    );
  }

  /** El archivo de una foto propia, para guardarlo en el celular. */
  getArchivoFoto(url: string): Promise<Blob> {
    return firstValueFrom(this.http.get(url, { responseType: 'blob' }));
  }

  /** Firmado: la foto sale de las descargas siguientes; los puntos no cambian. */
  withdrawAutorizacionFoto(id: string): Promise<{ readonly autorizaUso: false }> {
    return firstValueFrom(
      this.http.post<{ readonly autorizaUso: false }>(
        `${BASE}/app/fotos/${id}/retirar-autorizacion`,
        {},
        { context: new HttpContext().set(FIRMAR, true) },
      ),
    );
  }

  getMisDatos(): Promise<MisDatos> {
    return firstValueFrom(this.http.get<MisDatos>(`${BASE}/app/yo`));
  }

  updateMisDatos(
    cambios: Partial<Pick<MisDatos, 'nombre' | 'email' | 'ci' | 'celular'>>,
  ): Promise<MisDatos> {
    return firstValueFrom(
      this.http.patch<MisDatos>(`${BASE}/app/yo`, cambios, {
        context: new HttpContext().set(FIRMAR, true),
      }),
    );
  }

  /** El navegador revalida solo con `If-None-Match` (`Cache-Control: no-cache`) y usa el 304. */
  getEstado(): Promise<EstadoApp> {
    return firstValueFrom(this.http.get<EstadoApp>(`${BASE}/app/estado`));
  }

  getMiEntrada(): Promise<MiEntrada> {
    return firstValueFrom(this.http.get<MiEntrada>(`${BASE}/app/mi-entrada`));
  }

  listMovimientos(cursor?: string): Promise<PaginaHistorial> {
    const consulta = cursor ? `?cursor=${encodeURIComponent(cursor)}` : '';
    return firstValueFrom(this.http.get<PaginaHistorial>(`${BASE}/app/movimientos${consulta}`));
  }

  /** Firmado e idempotente: los reintentos usan la misma clave. */
  claim(qr: string, clave: string): Promise<ReclamoAceptado | RetoDesbloqueado> {
    return firstValueFrom(
      this.http.post<ReclamoAceptado | RetoDesbloqueado>(
        `${BASE}/app/reclamos`,
        { qr, conCandado: true },
        { context: new HttpContext().set(FIRMAR, true).set(CLAVE_IDEMPOTENCIA, clave) },
      ),
    );
  }

  /** HU-M403: con el código que muestra la pantalla. */
  claimConCodigo(codigo: string, clave: string): Promise<ReclamoAceptado | RetoDesbloqueado> {
    return firstValueFrom(
      this.http.post<ReclamoAceptado | RetoDesbloqueado>(
        `${BASE}/app/reclamos/codigo`,
        { codigo, conCandado: true },
        { context: new HttpContext().set(FIRMAR, true).set(CLAVE_IDEMPOTENCIA, clave) },
      ),
    );
  }

  /** T-M403 §6: acepta los puntos y pierde la ruta. `prueba` es la que mandó el servidor. */
  claimFueraDeOrden(prueba: string, clave: string): Promise<ReclamoAceptado | RetoDesbloqueado> {
    return firstValueFrom(
      this.http.post<ReclamoAceptado | RetoDesbloqueado>(
        `${BASE}/app/reclamos/fuera-de-orden`,
        { prueba, conCandado: true },
        { context: new HttpContext().set(FIRMAR, true).set(CLAVE_IDEMPOTENCIA, clave) },
      ),
    );
  }

  /** HU-M420: el QR de *Mi entrada* de un mentor o, para decidir, la prueba que mandó el servidor. */
  scanPersona(
    datos: { qr: string } | { prueba: string; retoId?: string; aceptaPerderRuta?: boolean },
    clave: string,
  ): Promise<ReclamoAceptado | ElegirRetoPersona> {
    return firstValueFrom(
      this.http.post<ReclamoAceptado | ElegirRetoPersona>(`${BASE}/app/retos/persona`, datos, {
        context: new HttpContext().set(FIRMAR, true).set(CLAVE_IDEMPOTENCIA, clave),
      }),
    );
  }

  /** HU-M407: escribir la palabra clave. Un fallo no es un error: responde `correcta: false`. */
  submitClave(
    retoId: string,
    datos: { readonly clave: string; readonly aceptaPerderRuta: boolean },
    clave: string,
  ): Promise<ResultadoClave> {
    return this.postFirmado(`/app/retos/${retoId}/clave`, datos, clave);
  }

  /** HU-M408: empezar, o seguir con el intento abierto. */
  startIntento(
    retoId: string,
    datos: { readonly masTiempo: boolean; readonly aceptaPerderRuta: boolean },
    clave: string,
  ): Promise<IntentoApp> {
    return this.postFirmado(`/app/retos/${retoId}/intentos`, datos, clave);
  }

  submitIntento(
    intentoId: string,
    respuestas: readonly Respuesta[],
    clave: string,
  ): Promise<ResultadoIntento> {
    return this.postFirmado(`/app/intentos/${intentoId}/respuestas`, { respuestas }, clave);
  }

  /** HU-M409: las preguntas. No guarda nada: va sin firma. */
  openEncuesta(retoId: string, aceptaPerderRuta: boolean): Promise<EncuestaAbierta> {
    return firstValueFrom(
      this.http.post<EncuestaAbierta>(`${BASE}/app/retos/${retoId}/encuesta/abrir`, {
        aceptaPerderRuta,
      }),
    );
  }

  submitEncuesta(
    retoId: string,
    datos: {
      readonly respuestas: readonly Respuesta[];
      readonly segundos: number | null;
      readonly aceptaPerderRuta: boolean;
    },
    clave: string,
  ): Promise<ResultadoEncuesta> {
    return this.postFirmado(`/app/retos/${retoId}/encuesta`, datos, clave);
  }

  /** HU-M408 §1: cuando el reto terminó, si el equipo eligió mostrarlas. */
  async getCorrectas(retoId: string): Promise<readonly CorrectaApp[]> {
    return (
      await firstValueFrom(
        this.http.get<{ readonly items: readonly CorrectaApp[] }>(
          `${BASE}/app/retos/${retoId}/correctas`,
        ),
      )
    ).items;
  }

  /** HU-M418: *Mi QR*. */
  getQrsConexion(): Promise<QrsConexion> {
    return firstValueFrom(this.http.get<QrsConexion>(`${BASE}/app/conexiones/qr`));
  }

  async listMisConexiones(): Promise<readonly MiConexion[]> {
    return (
      await firstValueFrom(
        this.http.get<{ readonly items: readonly MiConexion[] }>(`${BASE}/app/conexiones`),
      )
    ).items;
  }

  /** Las que me pidieron y todavía puedo contestar. */
  async listSolicitudesConexion(): Promise<readonly SolicitudRecibida[]> {
    return (
      await firstValueFrom(
        this.http.get<{ readonly items: readonly SolicitudRecibida[] }>(
          `${BASE}/app/conexiones/solicitudes`,
        ),
      )
    ).items;
  }

  getConexionEnviada(id: string): Promise<SolicitudEnviada> {
    return firstValueFrom(
      this.http.get<SolicitudEnviada>(`${BASE}/app/conexiones/solicitudes/${id}`),
    );
  }

  /** Escanear el QR de otra persona: le llega la solicitud. */
  connect(qr: string, clave: string): Promise<SolicitudEnviada> {
    return this.postFirmado('/app/conexiones', { qr }, clave);
  }

  acceptConexion(id: string, clave: string): Promise<ConexionHecha> {
    return this.postFirmado(`/app/conexiones/solicitudes/${id}/aceptar`, {}, clave);
  }

  rejectConexion(id: string, clave: string): Promise<unknown> {
    return this.postFirmado(`/app/conexiones/solicitudes/${id}/rechazar`, {}, clave);
  }

  private postFirmado<T>(ruta: string, cuerpo: object, clave: string): Promise<T> {
    return firstValueFrom(
      this.http.post<T>(`${BASE}${ruta}`, cuerpo, {
        context: new HttpContext().set(FIRMAR, true).set(CLAVE_IDEMPOTENCIA, clave),
      }),
    );
  }

  getCobro(token: string): Promise<VistaCobro> {
    return firstValueFrom(
      this.http.get<VistaCobro>(`${BASE}/app/cobros/${encodeURIComponent(token)}`),
    );
  }

  /** Firmado e idempotente: un doble toque cobra una sola vez (V8). */
  confirmCobro(token: string, clave: string): Promise<CanjeConfirmado> {
    return firstValueFrom(
      this.http.post<CanjeConfirmado>(
        `${BASE}/app/cobros/${encodeURIComponent(token)}/confirmar`,
        null,
        { context: new HttpContext().set(FIRMAR, true).set(CLAVE_IDEMPOTENCIA, clave) },
      ),
    );
  }

  getDispositivo(): Promise<DispositivoApp> {
    return firstValueFrom(this.http.get<DispositivoApp>(`${BASE}/app/dispositivo`));
  }

  /** Firmado con la llave del navegador e idempotente (HU-312 §3). */
  noFuiYo(
    datos: { readonly sobre: 'dispositivo' | 'intento' | 'canje'; readonly refId?: string },
    clave: string,
  ): Promise<{ alertaId: string; estado: string; yaExistia: boolean; mensaje: string }> {
    return firstValueFrom(
      this.http.post<{ alertaId: string; estado: string; yaExistia: boolean; mensaje: string }>(
        `${BASE}/app/no-fui-yo`,
        datos,
        { context: new HttpContext().set(FIRMAR, true).set(CLAVE_IDEMPOTENCIA, clave) },
      ),
    );
  }

  getEvento(): Promise<EventoApp> {
    return firstValueFrom(this.http.get<EventoApp>(`${BASE}/app/evento`));
  }
}
