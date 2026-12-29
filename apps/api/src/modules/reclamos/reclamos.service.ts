import { and, desc, eq, isNotNull, ne, type SQL } from 'drizzle-orm';
import {
  desbloqueos,
  escaneos,
  eventos,
  intentosCuestionario,
  outbox,
  pantallas,
  participaciones,
  retos,
  withOrganizacion,
  type Cifrador,
  type Db,
  type Tx,
} from '@pasitos/db';
import {
  AppError,
  getResumenIntentos,
  hasQr,
  isClaveAbierta,
  isEnPreparacion,
  isEncuestaCerrada,
  isModoPorFranja,
  normalizeCodigoCorto,
  type CodigoError,
  type QrGuardado,
} from '@pasitos/dominio';
import { RutasService, type LibroService } from '@pasitos/libro';
import {
  getFranjaQr,
  importLlavePublica,
  parseQrReto,
  verifyQrReto,
  type QrRetoLeido,
} from '@pasitos/firmas';
import { uuidv7 } from 'uuidv7';
import type { ContextoAsistente, FirmaVerificada } from '../../common/sesion/asistente';
import { runIdempotente } from '../acceso/idempotencia';
import { checkA5 } from '../acceso/reglas-alertas';
import { Limitador } from '../auth/limitador';
import type { Reloj } from '../auth/sesiones.service';
import { checkEventoEnCurso, checkRetoParaAsistente } from '../retos/comprobaciones';
import { buildCodigoCorto } from '../sala/codigos';
import { countTanda } from '../sala/tanda';

/** La franja anterior todavía vale 5 s (HU-310 §1, fila 5): el QR justo cambió al escanearlo. */
export const GRACIA_FRANJA_MS = 5_000;
/** T-M403 §6: cuánto tiene la persona para decidir si acepta los puntos y pierde la ruta. */
export const DECISION_RUTA_MS = 120_000;

export interface ReclamoAceptado {
  readonly tipo: 'puntos';
  readonly movimientoId: string;
  readonly reto: { readonly id: string; readonly nombre: string };
  readonly puntos: number;
  readonly saldo: number;
}

/** T-M405: el QR de un reto con candado no da puntos, abre el reto. */
export interface RetoDesbloqueado {
  readonly tipo: 'desbloqueo';
  readonly retoId: string;
  readonly reto: { readonly id: string; readonly nombre: string };
  /** Hasta cuándo se puede responder; nulo, sin límite. */
  readonly venceAt: string | null;
}

export type ResultadoReclamo = ReclamoAceptado | RetoDesbloqueado;

/**
 * Cómo queda cada rechazo en `escaneos`. `RETO_EN_PREPARACION` no está: no es un intento fallido de
 * la persona (T-M402).
 */
const RESULTADO_POR_CODIGO: Partial<Record<CodigoError, string>> = {
  QR_INVALIDO: 'firma_invalida',
  EVENTO_NO_ACTIVO: 'evento_no_activo',
  QR_VENCIDO: 'vencido',
  QR_ANULADO: 'vencido',
  QR_YA_USADO: 'ya_usado',
  RETO_NO_DISPONIBLE: 'fuera_de_horario',
  SIN_CHECK_IN: 'sin_check_in',
  RETO_YA_COMPLETADO: 'ya_completado',
  TOPE_ALCANZADO: 'agotado',
  SOLO_PARA_GRUPO: 'solo_para_grupo',
  CUPO_DE_TANDA_LLENO: 'tanda_llena',
  CLAVE_NO_ABIERTA: 'fuera_de_horario',
  ENCUESTA_CERRADA: 'fuera_de_horario',
  CODIGO_CORTO_INVALIDO: 'firma_invalida',
};

/** Lo que se sabe del intento hasta donde llegó: queda en `escaneos` aunque se rechace. */
interface Contexto {
  readonly metodo: 'qr' | 'codigo_corto';
  /** T-M405: la app sabe abrir un reto con candado. */
  readonly conCandado: boolean;
  pantallaId?: string;
  retoId?: string;
  epoca?: number;
  franja?: number;
  nonce?: string;
}

type Pantalla = Awaited<ReturnType<ReclamosService['listPantallas']>>[number];
type Reto = Awaited<ReturnType<ReclamosService['listRetos']>>[number];

/** Lo que probó la persona: qué QR (o código) de qué pantalla y reto. */
interface Prueba {
  readonly pantalla: Pantalla;
  readonly reto: Reto;
  readonly epoca: number;
  /** En los que cambian cada tantos segundos. */
  readonly franja?: number;
  /** En los de una sola persona. */
  readonly nonce?: string;
  /** Lo que se publica en el lote; un código para escribir no tiene firma. */
  readonly qr?: QrGuardado;
  /** T-M403 §6: ya pasó todas las comprobaciones y la persona aceptó perder la ruta. */
  readonly aceptada?: true;
}

/** Lo que viaja cifrado en `RETO_FUERA_DE_ORDEN` mientras la persona decide. */
interface PruebaGuardada {
  readonly asistenteId: string;
  readonly dispositivoId: string;
  readonly pantallaId: string;
  readonly retoId: string;
  readonly metodo: Contexto['metodo'];
  readonly venceAt: number;
  readonly prueba: Pick<Prueba, 'epoca' | 'franja' | 'nonce' | 'qr'>;
}

/** Hasta cuántas franjas atrás se reconoce un código viejo, para decir *venció* y no *incorrecto*. */
const FRANJAS_ATRAS = 20;

/**
 * Ganar puntos con un QR (HU-310 §1): una transacción corta con las comprobaciones en orden.
 * Cada intento queda en `escaneos`; los rechazos, aparte de la transacción.
 */
export class ReclamosService {
  /** Las llaves de las pantallas, ya importadas (verificar cuesta menos de 1 ms). */
  private readonly llaves = new Map<string, { cruda: string; llave: CryptoKey }>();
  private readonly rutas = new RutasService();
  /** 30 por minuto por dispositivo. */
  private readonly limite: Limitador;
  /** HU-M403: códigos incorrectos, 5 por minuto y 20 por hora por dispositivo. */
  private readonly incorrectos: Limitador;

  constructor(
    private readonly db: Db,
    private readonly libro: LibroService,
    private readonly reloj: Reloj,
    private readonly cifrador: Cifrador,
  ) {
    const ahora = () => this.reloj.now().getTime();
    this.limite = new Limitador([{ maximo: 30, ms: 60_000 }], ahora);
    this.incorrectos = new Limitador(
      [
        { maximo: 5, ms: 60_000 },
        { maximo: 20, ms: 3_600_000 },
      ],
      ahora,
    );
  }

  claim(
    asistente: ContextoAsistente,
    qr: string,
    firma: FirmaVerificada,
    conCandado = false,
  ): Promise<ResultadoReclamo> {
    return this.attempt(asistente, firma, { metodo: 'qr', conCandado }, (tx, visto) =>
      this.readQr(tx, asistente, qr, visto),
    );
  }

  /** HU-M403: con el código que muestra la pantalla. Las mismas reglas que el QR. */
  async claimConCodigo(
    asistente: ContextoAsistente,
    codigo: string,
    firma: FirmaVerificada,
    conCandado = false,
  ): Promise<ResultadoReclamo> {
    const espera = this.incorrectos.check(asistente.dispositivoId);
    if (espera > 0) {
      throw new AppError('DEMASIADOS_INTENTOS', { meta: { reintentarEnSegundos: espera } });
    }
    try {
      return await this.attempt(
        asistente,
        firma,
        { metodo: 'codigo_corto', conCandado },
        (tx, visto) => this.readCodigo(tx, asistente, codigo, visto),
      );
    } catch (error) {
      if (error instanceof AppError && error.code === 'CODIGO_CORTO_INVALIDO') {
        this.incorrectos.hit(asistente.dispositivoId);
      }
      throw error;
    }
  }

  /**
   * T-M403 §6: acepta los puntos de un reto antes de su turno. El QR ya se comprobó al leerlo y
   * cambia cada pocos segundos: vale la prueba cifrada que se le dio a esa persona, por 2 minutos.
   */
  claimFueraDeOrden(
    asistente: ContextoAsistente,
    prueba: string,
    firma: FirmaVerificada,
    conCandado = false,
  ): Promise<ResultadoReclamo> {
    const guardada = this.openPrueba(asistente, prueba);
    return this.attempt(
      asistente,
      firma,
      { metodo: guardada.metodo, conCandado },
      async (tx, visto) => {
        const { pantallaId, retoId, venceAt } = guardada;
        Object.assign(visto, {
          pantallaId,
          retoId,
          epoca: guardada.prueba.epoca,
          franja: guardada.prueba.franja,
          nonce: guardada.prueba.nonce,
        });
        if (this.reloj.now().getTime() > venceAt) {
          throw new AppError('QR_VENCIDO', {
            detail: 'Pasaron más de 2 minutos. Escanea el código otra vez.',
          });
        }
        const [pantalla] = await this.listPantallas(
          tx,
          asistente.eventoId,
          eq(pantallas.id, pantallaId),
        );
        const [reto] = await this.listRetos(tx, asistente.eventoId, eq(retos.id, retoId));
        if (!pantalla || !reto) throw new AppError('QR_INVALIDO');
        return { ...guardada.prueba, pantalla, reto, aceptada: true };
      },
    );
  }

  private openPrueba(asistente: ContextoAsistente, texto: string): PruebaGuardada {
    let guardada: PruebaGuardada;
    try {
      guardada = JSON.parse(
        this.cifrador.decryptTexto(Buffer.from(texto, 'base64url')),
      ) as PruebaGuardada;
    } catch {
      throw new AppError('QR_INVALIDO');
    }
    if (
      guardada.asistenteId !== asistente.asistenteId ||
      guardada.dispositivoId !== asistente.dispositivoId
    ) {
      throw new AppError('QR_INVALIDO');
    }
    return guardada;
  }

  private sealPrueba(
    asistente: ContextoAsistente,
    { pantalla, reto, epoca, franja, nonce, qr }: Prueba,
    metodo: Contexto['metodo'],
  ): string {
    const guardada: PruebaGuardada = {
      asistenteId: asistente.asistenteId,
      dispositivoId: asistente.dispositivoId,
      pantallaId: pantalla.id,
      retoId: reto.id,
      metodo,
      venceAt: this.reloj.now().getTime() + DECISION_RUTA_MS,
      prueba: {
        epoca,
        ...(franja === undefined ? {} : { franja }),
        ...(nonce === undefined ? {} : { nonce }),
        ...(qr ? { qr } : {}),
      },
    };
    return this.cifrador.encrypt(JSON.stringify(guardada)).toString('base64url');
  }

  private async attempt(
    asistente: ContextoAsistente,
    firma: FirmaVerificada,
    visto: Contexto,
    read: (tx: Tx, visto: Contexto) => Promise<Prueba>,
  ): Promise<ResultadoReclamo> {
    const inicio = Date.now();
    const espera = this.limite.hit(asistente.dispositivoId);
    if (espera > 0) {
      throw new AppError('DEMASIADOS_INTENTOS', { meta: { reintentarEnSegundos: espera } });
    }
    try {
      return await withOrganizacion(this.db, asistente.organizacionId, (tx) =>
        runIdempotente(tx, `asistente:${asistente.asistenteId}`, firma, async () =>
          this.run(tx, asistente, await read(tx, visto), firma, visto, inicio),
        ),
      );
    } catch (error) {
      if (error instanceof AppError) {
        await this.recordRechazo(asistente, visto, error, Date.now() - inicio);
        throw await this.withMeta(asistente, visto, error);
      }
      throw error;
    }
  }

  /** El QR: su formato, la pantalla del evento y su firma. */
  private async readQr(
    tx: Tx,
    asistente: ContextoAsistente,
    texto: string,
    visto: Contexto,
  ): Promise<Prueba> {
    const leido = parseQrReto(texto);
    if (!leido) throw new AppError('QR_INVALIDO');
    const { p, r, e, f, u } = leido.datos;
    Object.assign(visto, { epoca: e, franja: f, nonce: u });
    const [pantalla] = await this.listPantallas(tx, asistente.eventoId, eq(pantallas.numero, p));
    if (!pantalla?.llave) throw new AppError('QR_INVALIDO');
    visto.pantallaId = pantalla.id;
    if (!(await verifyQrReto(await this.getLlave(pantalla.id, pantalla.llave), leido))) {
      throw new AppError('QR_INVALIDO');
    }
    const [reto] = await this.listRetos(tx, asistente.eventoId, eq(retos.numero, r));
    if (!reto) throw new AppError('QR_INVALIDO');
    visto.retoId = reto.id;
    return {
      pantalla,
      reto,
      epoca: e,
      ...(f === undefined ? {} : { franja: f }),
      ...(u === undefined ? {} : { nonce: u }),
      qr: toQrGuardado(leido),
    };
  }

  /**
   * HU-M403: a qué pantalla conectada y reto corresponde el código. Se comparan los que se pueden
   * ver ahora; después, los de hace un rato, solo para decir que venció. Un código que dan dos
   * pantallas a la vez no se adivina.
   */
  private async readCodigo(
    tx: Tx,
    asistente: ContextoAsistente,
    texto: string,
    visto: Contexto,
  ): Promise<Prueba> {
    const codigo = normalizeCodigoCorto(texto);
    if (!codigo) throw new AppError('CODIGO_CORTO_INVALIDO');
    const conectadas = await this.listPantallas(
      tx,
      asistente.eventoId,
      ne(pantallas.estado, 'desconectada'),
      isNotNull(pantallas.codigoSecretoCifrado),
    );
    const conCodigo = (
      await this.listRetos(
        tx,
        asistente.eventoId,
        eq(retos.codigoCorto, true),
        eq(retos.modoQr, 'por_tiempo'),
      )
    ).filter(hasQr);
    const ahora = this.reloj.now().getTime();
    const candidatos = conectadas.flatMap((pantalla) => {
      if (!pantalla.codigoSecretoCifrado) return [];
      const secreto = this.cifrador.decrypt(pantalla.codigoSecretoCifrado);
      return conCodigo
        .filter((r) => r.id === pantalla.retoFijadoId || r.lugarId === pantalla.lugarId)
        .map((reto) => ({
          pantalla,
          reto,
          actual: getFranjaQr(ahora, reto.rotacionSegundos),
          is: (epoca: number, franja: number) =>
            buildCodigoCorto(secreto, { reto: reto.numero, epoca, franja }) === codigo,
        }));
    });
    const vigentes = candidatos.flatMap(({ pantalla, reto, actual, is }) =>
      [actual, actual - 1]
        .filter(
          (franja) =>
            isFranjaVigente(franja, reto.rotacionSegundos, ahora) && is(pantalla.epoca, franja),
        )
        .map((franja): Prueba => ({ pantalla, reto, epoca: pantalla.epoca, franja })),
    );
    if (vigentes.length > 1) throw new AppError('CODIGO_CORTO_REPETIDO');
    const [prueba] = vigentes;
    if (prueba) {
      visto.pantallaId = prueba.pantalla.id;
      visto.retoId = prueba.reto.id;
      visto.epoca = prueba.epoca;
      if (prueba.franja !== undefined) visto.franja = prueba.franja;
      return prueba;
    }
    for (const { pantalla, reto, actual, is } of candidatos) {
      for (let franja = actual; franja > actual - FRANJAS_ATRAS; franja--) {
        for (const epoca of [pantalla.epoca, pantalla.epoca - 1]) {
          if (!is(epoca, franja)) continue;
          Object.assign(visto, { pantallaId: pantalla.id, retoId: reto.id, epoca, franja });
          throw new AppError('QR_VENCIDO', {
            detail: 'Ese código ya cambió. Escribe el que se ve ahora en la pantalla.',
          });
        }
      }
    }
    throw new AppError('CODIGO_CORTO_INVALIDO');
  }

  private listPantallas(tx: Tx, eventoId: string, ...filtros: SQL[]) {
    return tx
      .select({
        id: pantallas.id,
        epoca: pantallas.epoca,
        llave: pantallas.llavePublica,
        lugarId: pantallas.lugarId,
        retoFijadoId: pantallas.retoActualId,
        demandaNonce: pantallas.demandaNonce,
        demandaRetoId: pantallas.demandaRetoId,
        demandaVenceAt: pantallas.demandaVenceAt,
        codigoSecretoCifrado: pantallas.codigoSecretoCifrado,
      })
      .from(pantallas)
      .where(and(eq(pantallas.eventoId, eventoId), ...filtros));
  }

  private listRetos(tx: Tx, eventoId: string, ...filtros: SQL[]) {
    return tx
      .select({
        id: retos.id,
        numero: retos.numero,
        nombre: retos.nombre,
        tipo: retos.tipo,
        estado: retos.estado,
        lugarId: retos.lugarId,
        modoQr: retos.modoQr,
        rotacionSegundos: retos.rotacionSegundos,
        usosLimite: retos.usosLimite,
        disponibleDesde: retos.disponibleDesde,
        disponibleHasta: retos.disponibleHasta,
        grupoId: retos.grupoId,
        // T-M405: el candado y lo que decide si vale la pena abrirlo.
        candadoQr: retos.candadoQr,
        minutosParaResponder: retos.minutosParaResponder,
        varianteCuestionario: retos.varianteCuestionario,
        aperturaClave: retos.aperturaClave,
        claveAbiertaHasta: retos.claveAbiertaHasta,
        encuestaCerradaAt: retos.encuestaCerradaAt,
        intentosMax: retos.intentosMax,
        esperaEntreIntentosSegundos: retos.esperaEntreIntentosSegundos,
        entregados: retos.entregados,
        topeTotal: retos.topeTotal,
        topeEnStellar: retos.topeEnStellar,
      })
      .from(retos)
      .where(and(eq(retos.eventoId, eventoId), ...filtros));
  }

  private async run(
    tx: Tx,
    asistente: ContextoAsistente,
    prueba: Prueba,
    firma: FirmaVerificada,
    { metodo, conCandado }: Contexto,
    inicio: number,
  ): Promise<ResultadoReclamo> {
    const { pantalla, reto, nonce } = prueba;
    // 3. El evento en curso.
    const [evento] = await tx
      .select({
        estado: eventos.estado,
        requiereCheckIn: eventos.retosRequierenCheckIn,
        contratoId: eventos.contratoId,
      })
      .from(eventos)
      .where(eq(eventos.id, asistente.eventoId));
    checkEventoEnCurso(evento?.estado, {
      pausado: 'Pausamos un momento. Tus puntos están seguros.',
      cerrado: 'El evento ya cerró.',
      otro: 'El evento todavía no empezó.',
    });

    // 4. La época actual de la pantalla. Con la prueba aceptada (T-M403 §6), la época, la franja y
    // la demanda ya se comprobaron al leerlo.
    const ahora = this.reloj.now().getTime();
    if (!prueba.aceptada && prueba.epoca !== pantalla.epoca) {
      throw new AppError(reto.modoQr === 'bajo_demanda' ? 'QR_ANULADO' : 'QR_VENCIDO');
    }
    // El modo del QR tiene que ser el del reto.
    if ((prueba.franja !== undefined) !== isModoPorFranja(reto.modoQr)) {
      throw new AppError('QR_INVALIDO');
    }
    // 5. Por franja: la actual, o la anterior dentro de la gracia.
    if (
      !prueba.aceptada &&
      prueba.franja !== undefined &&
      !isFranjaVigente(prueba.franja, reto.rotacionSegundos, ahora)
    ) {
      throw new AppError('QR_VENCIDO');
    }
    // 6. Un solo uso: el nonce no fue aceptado antes (también lo cuida el índice único).
    if (nonce !== undefined) {
      const [usado] = await tx
        .select({ id: escaneos.id })
        .from(escaneos)
        .where(
          and(
            eq(escaneos.pantallaId, pantalla.id),
            eq(escaneos.qrNonce, nonce),
            eq(escaneos.resultado, 'aceptado'),
          ),
        );
      if (usado) throw new AppError('QR_YA_USADO');
    }
    // 6b. HU-M401: bajo demanda vale solo el que mostró el operador, para ese reto y por 60 s. La
    // hora es la del servidor: no importa la de la tablet. La firma ya se comprobó: si no es el
    // vigente, es de Pasitos pero el operador lo reemplazó.
    if (!prueba.aceptada && reto.modoQr === 'bajo_demanda') {
      if (nonce !== pantalla.demandaNonce || reto.id !== pantalla.demandaRetoId) {
        throw new AppError('QR_ANULADO');
      }
      const vence = pantalla.demandaVenceAt?.getTime() ?? 0;
      if (ahora > vence + GRACIA_FRANJA_MS) {
        // La pantalla ya no muestra ninguno: no sirve decir que escanee el que se ve ahora.
        throw new AppError('QR_VENCIDO', {
          detail: 'Se acabó el tiempo de este código. Pide que te muestren uno nuevo.',
          meta: { bajoDemanda: true },
        });
      }
    }

    // 7 y 8. El reto con QR, y lo común a todos: activo, en horario, de su grupo y con check-in.
    if (!hasQr(reto)) throw new AppError('RETO_NO_DISPONIBLE');
    await checkRetoParaAsistente(
      tx,
      asistente.asistenteId,
      reto,
      { requiereCheckIn: evento?.requiereCheckIn ?? true },
      new Date(ahora),
    );
    if (reto.candadoQr) {
      if (!conCandado) throw new AppError('ACTUALIZAR_APP');
      await this.checkVaAResponder(tx, asistente, reto, !!evento?.contratoId, new Date(ahora));
    }

    // 8b. T-M403 §6: antes de su turno en una ruta en orden, primero se le pregunta. No se gasta nada.
    await this.rutas.checkOrden(tx, {
      eventoId: asistente.eventoId,
      asistenteId: asistente.asistenteId,
      retoId: reto.id,
      acepta: prueba.aceptada === true,
      meta: () => ({
        prueba: this.sealPrueba(asistente, prueba, metodo),
        segundos: DECISION_RUTA_MS / 1000,
      }),
    });

    // 9. T-M405: con candado, el QR abre el reto en vez de dar los puntos.
    if (reto.candadoQr) return this.unlock(tx, asistente, prueba, metodo, inicio, new Date(ahora));

    // 9. El libro: saldo y reto bloqueados, tope, veces por persona y tope por persona.
    const { movimiento, saldo } = await this.libro.addMovimiento(tx, {
      eventoId: asistente.eventoId,
      asistenteId: asistente.asistenteId,
      tipo: 'reto',
      origen: 'asistente',
      retoId: reto.id,
      pantallaId: pantalla.id,
      ...(prueba.qr ? { qr: prueba.qr } : {}),
      firmaDispositivo: firma.firma,
    });

    // 9b. HU-M402: los primeros de la tanda. El libro ya bloqueó el reto: los reclamos pasan de a
    // uno y ninguno cuenta de menos. Si está llena, se deshace todo, también el tope.
    let tanda: { limite: number; usados: number } | null = null;
    if (reto.modoQr === 'usos_limitados' && reto.usosLimite !== null) {
      const usados = await countTanda(tx, {
        pantallaId: pantalla.id,
        retoId: reto.id,
        epoca: prueba.epoca,
      });
      if (usados >= reto.usosLimite) throw errorTandaLlena(reto.usosLimite);
      tanda = { limite: reto.usosLimite, usados: usados + 1 };
    }

    // 10. El escaneo aceptado y el contador de la pantalla (en un solo uso, con el nonce usado).
    const escaneoId = uuidv7();
    try {
      await tx.insert(escaneos).values({
        id: escaneoId,
        organizacionId: asistente.organizacionId,
        eventoId: asistente.eventoId,
        pantallaId: pantalla.id,
        retoId: reto.id,
        asistenteId: asistente.asistenteId,
        dispositivoId: asistente.dispositivoId,
        qrEpoca: prueba.epoca,
        qrFranja: prueba.franja ?? null,
        qrNonce: nonce ?? null,
        metodo,
        resultado: 'aceptado',
        movimientoId: movimiento.id,
        latenciaMs: Date.now() - inicio,
      });
    } catch (error) {
      if (isNonceRepetido(error)) throw new AppError('QR_YA_USADO');
      throw error;
    }
    // HU-M401: usado; la pantalla vuelve a la espera. Si el operador ya mostró otro, ese queda.
    if (reto.modoQr === 'bajo_demanda' && nonce !== undefined) {
      await tx
        .update(pantallas)
        .set({ demandaNonce: null, demandaRetoId: null, demandaVenceAt: null })
        .where(and(eq(pantallas.id, pantalla.id), eq(pantallas.demandaNonce, nonce)));
    }
    // HU-M201: A5 si escaneó 3 veces en 10 s en al menos 2 lugares.
    await checkA5(tx, {
      organizacionId: asistente.organizacionId,
      eventoId: asistente.eventoId,
      asistenteId: asistente.asistenteId,
      ahora: new Date(),
    });
    const [contador] = await tx
      .select({ entregados: retos.entregados })
      .from(retos)
      .where(eq(retos.id, reto.id));
    await tx.insert(outbox).values({
      id: uuidv7(),
      tipo: 'contador.actualizado',
      eventoId: asistente.eventoId,
      payload: {
        eventoId: asistente.eventoId,
        pantallaId: pantalla.id,
        retoId: reto.id,
        entregados: contador?.entregados ?? 0,
        ...(nonce ? { nonceUsado: nonce } : {}),
        ...(tanda ? { tanda } : {}),
      },
    });
    return {
      tipo: 'puntos',
      movimientoId: movimiento.id,
      reto: { id: reto.id, nombre: reto.nombre },
      puntos: movimiento.puntos,
      saldo,
    };
  }

  /** T-M405 §2: si ya no puede sumar, no se le hace responder para nada. */
  private async checkVaAResponder(
    tx: Tx,
    asistente: ContextoAsistente,
    reto: Reto,
    conContrato: boolean,
    ahora: Date,
  ): Promise<void> {
    const encuesta = reto.varianteCuestionario === 'encuesta';
    if (encuesta && isEncuestaCerrada(reto, 'en_curso', ahora)) {
      throw new AppError('ENCUESTA_CERRADA');
    }
    const [hecho] = await tx
      .select({ id: participaciones.id })
      .from(participaciones)
      .where(
        and(
          eq(participaciones.retoId, reto.id),
          eq(participaciones.asistenteId, asistente.asistenteId),
        ),
      )
      .limit(1);
    if (hecho) throw new AppError('RETO_YA_COMPLETADO');
    const intentos = await tx
      .select({
        estado: intentosCuestionario.estado,
        aprobado: intentosCuestionario.aprobado,
        venceAt: intentosCuestionario.venceAt,
        enviadoAt: intentosCuestionario.enviadoAt,
      })
      .from(intentosCuestionario)
      .where(
        and(
          eq(intentosCuestionario.retoId, reto.id),
          eq(intentosCuestionario.asistenteId, asistente.asistenteId),
        ),
      );
    if (encuesta) {
      if (intentos.length > 0) {
        throw new AppError('RETO_YA_COMPLETADO', { detail: 'Ya respondiste esta encuesta.' });
      }
      return;
    }
    if (reto.entregados >= reto.topeTotal) throw new AppError('TOPE_ALCANZADO');
    if (isEnPreparacion(reto, conContrato)) throw new AppError('RETO_EN_PREPARACION');
    if (getResumenIntentos(intentos, reto, ahora).restantes === 0) {
      throw new AppError('INTENTOS_AGOTADOS');
    }
    // HU-M407 §3: el QR todavía no se tendría que ver.
    if (!isClaveAbierta(reto, ahora)) throw new AppError('CLAVE_NO_ABIERTA');
  }

  /** T-M405 §2: el desbloqueo de esta persona. Escanear otra vez renueva el plazo. */
  private async unlock(
    tx: Tx,
    asistente: ContextoAsistente,
    prueba: Prueba,
    metodo: Contexto['metodo'],
    inicio: number,
    ahora: Date,
  ): Promise<RetoDesbloqueado> {
    const { pantalla, reto } = prueba;
    const escaneoId = uuidv7();
    await tx.insert(escaneos).values({
      id: escaneoId,
      organizacionId: asistente.organizacionId,
      eventoId: asistente.eventoId,
      pantallaId: pantalla.id,
      retoId: reto.id,
      asistenteId: asistente.asistenteId,
      dispositivoId: asistente.dispositivoId,
      qrEpoca: prueba.epoca,
      qrFranja: prueba.franja ?? null,
      metodo,
      accion: 'desbloqueo',
      resultado: 'aceptado',
      latenciaMs: Date.now() - inicio,
    });
    const venceAt =
      reto.minutosParaResponder === null
        ? null
        : new Date(ahora.getTime() + reto.minutosParaResponder * 60_000);
    const aceptaPerderRuta = prueba.aceptada === true;
    await tx
      .insert(desbloqueos)
      .values({
        id: uuidv7(),
        organizacionId: asistente.organizacionId,
        eventoId: asistente.eventoId,
        retoId: reto.id,
        asistenteId: asistente.asistenteId,
        escaneoId,
        venceAt,
        aceptaPerderRuta,
      })
      .onConflictDoUpdate({
        target: [desbloqueos.retoId, desbloqueos.asistenteId],
        set: { escaneoId, venceAt, aceptaPerderRuta },
      });
    await checkA5(tx, {
      organizacionId: asistente.organizacionId,
      eventoId: asistente.eventoId,
      asistenteId: asistente.asistenteId,
      ahora: new Date(),
    });
    return {
      tipo: 'desbloqueo',
      retoId: reto.id,
      reto: { id: reto.id, nombre: reto.nombre },
      venceAt: venceAt?.toISOString() ?? null,
    };
  }

  private async getLlave(pantallaId: string, cruda: Buffer): Promise<CryptoKey> {
    const texto = cruda.toString('base64url');
    const guardada = this.llaves.get(pantallaId);
    if (guardada?.cruda === texto) return guardada.llave;
    const llave = await importLlavePublica(new Uint8Array(cruda));
    if (this.llaves.size >= 1_000) this.llaves.clear();
    this.llaves.set(pantallaId, { cruda: texto, llave });
    return llave;
  }

  /** El rechazo queda en `escaneos`, aunque la transacción se haya deshecho. */
  private async recordRechazo(
    asistente: ContextoAsistente,
    visto: Contexto,
    error: AppError,
    latenciaMs: number,
  ): Promise<void> {
    const resultado = RESULTADO_POR_CODIGO[error.code];
    if (!resultado) return;
    await withOrganizacion(this.db, asistente.organizacionId, (tx) =>
      tx.insert(escaneos).values({
        id: uuidv7(),
        organizacionId: asistente.organizacionId,
        eventoId: asistente.eventoId,
        pantallaId: visto.pantallaId ?? null,
        retoId: visto.retoId ?? null,
        asistenteId: asistente.asistenteId,
        dispositivoId: asistente.dispositivoId,
        qrEpoca: visto.epoca ?? null,
        qrFranja: visto.franja ?? null,
        qrNonce: visto.nonce ?? null,
        metodo: visto.metodo,
        resultado,
        latenciaMs,
      }),
    ).catch(() => undefined);
  }

  /** Lo que la app necesita para su mensaje: cuándo lo completó o desde cuándo se puede. */
  private async withMeta(
    asistente: ContextoAsistente,
    visto: Contexto,
    error: AppError,
  ): Promise<AppError> {
    if (!visto.retoId) return error;
    const retoId = visto.retoId;
    if (error.code === 'RETO_YA_COMPLETADO') {
      const [ultima] = await withOrganizacion(this.db, asistente.organizacionId, (tx) =>
        tx
          .select({ at: participaciones.createdAt })
          .from(participaciones)
          .where(
            and(
              eq(participaciones.retoId, retoId),
              eq(participaciones.asistenteId, asistente.asistenteId),
            ),
          )
          .orderBy(desc(participaciones.createdAt))
          .limit(1),
      );
      return ultima
        ? new AppError('RETO_YA_COMPLETADO', { meta: { completadoAt: ultima.at.toISOString() } })
        : error;
    }
    if (error.code === 'RETO_NO_DISPONIBLE') {
      const [reto] = await withOrganizacion(this.db, asistente.organizacionId, (tx) =>
        tx.select({ desde: retos.disponibleDesde }).from(retos).where(eq(retos.id, retoId)),
      );
      const desde =
        reto?.desde && reto.desde.getTime() > this.reloj.now().getTime() ? reto.desde : null;
      return desde
        ? new AppError('RETO_NO_DISPONIBLE', { meta: { desde: desde.toISOString() } })
        : error;
    }
    return error;
  }
}

/** La franja actual, o la anterior dentro de la gracia. */
function isFranjaVigente(franja: number, rotacionSegundos: number, ahora: number): boolean {
  const actual = getFranjaQr(ahora, rotacionSegundos);
  const inicioActual = actual * rotacionSegundos * 1000;
  return franja === actual || (franja === actual - 1 && ahora - inicioActual <= GRACIA_FRANJA_MS);
}

/** HU-M402: *"Ya entraron los primeros 10…"*. */
function errorTandaLlena(limite: number): AppError {
  return new AppError('CUPO_DE_TANDA_LLENO', {
    detail:
      limite === 1
        ? 'Ya entró el primero. ¡Más suerte en la próxima!'
        : `Ya entraron los primeros ${limite}. ¡Más suerte en la próxima!`,
    meta: { limite },
  });
}

/** El QR como lo publica el lote (T-M401): la época, la franja o el nonce, y la firma. */
function toQrGuardado({ datos, firma }: QrRetoLeido): QrGuardado {
  return datos.u === undefined
    ? { e: datos.e, f: datos.f ?? 0, firma }
    : { e: datos.e, u: datos.u, firma };
}

function isNonceRepetido(error: unknown): boolean {
  let actual: unknown = error;
  for (let i = 0; i < 4 && actual; i++) {
    const pg = actual as { code?: string; constraint?: string; cause?: unknown };
    if (pg.code === '23505' && pg.constraint === 'escaneos_nonce_aceptado') return true;
    actual = pg.cause;
  }
  return false;
}
