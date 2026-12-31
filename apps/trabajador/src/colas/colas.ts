import type { CierresEventosService } from '../eventos/cierres.service';
import { Logger } from '@nestjs/common';
import type { Pool } from 'pg';
import type { PgBoss } from 'pg-boss';
import type { Db } from '@pasitos/db';
import type { ContratoService } from '../contrato/contrato.service';
import type { PurgaArchivosService } from '../archivos/purga.service';
import type { AlertasDiferidasService } from '../acceso/alertas-diferidas.service';
import { VENCER_COBROS_CADA_MS, type VencerCobrosService } from '../canjes/vencer-cobros.service';
import type { BorradoDispositivosService } from '../acceso/borrado-dispositivos.service';
import type { EnviosCorreoService } from '../correos/envios.service';
import { OutboxService, type AperturaEventosService } from '../eventos/outbox.service';
import type { AsistentesDelPlanService } from '../eventos/asistentes-del-plan.service';
import type { AvisosAccesoService } from '../eventos/avisos-acceso.service';
import type { AvisosSuscripcionService } from '../eventos/avisos-suscripcion.service';
import type { EvaluarRutasService } from '../eventos/rutas.service';
import type { VencerConexionesService } from '../eventos/vencer-conexiones.service';
import type { CuposEncuestaService } from '../eventos/cupos-encuesta.service';
import type { CostoRedService } from '../costo/costo-red.service';
import type { OperacionesTrabajoService } from '../invitados/operaciones.service';
import type { SelladorService } from '../sellador/sellador.service';
import { PROCESAR_FOTOS_CADA_MS, type ProcesarFotosService } from '../fotos/procesar-fotos.service';
import type { ExportarFotosService } from '../fotos/exportar-fotos.service';

/** Colas del trabajador (HU-103 §3). Nombres de trabajos en kebab-case (Backend §1.3). */
export const COLA_TICK = 'tick-sellador';
export const COLA_STELLAR = 'stellar';
export const COLA_SALDO = 'check-saldo-operador';
export const COLA_CORREOS = 'send-correos';
export const COLA_APERTURA = 'open-eventos';
export const COLA_CIERRES = 'cerrar-eventos';
/** HU-M507 §3: un evento en curso llegó a los asistentes de su plan. */
export const COLA_ASISTENTES = 'avisar-asistentes';
/** HU-M511: antes de que venza una suscripción, y al vencer. */
export const COLA_SUSCRIPCIONES = 'avisar-suscripciones';
export const COLA_PURGA_ARCHIVOS = 'purge-archivos';
export const COLA_PURGA_OUTBOX = 'purge-outbox';
export const COLA_BORRADO_DISPOSITIVOS = 'borrar-dispositivos';
export const COLA_ALERTAS_DIFERIDAS = 'alertas-diferidas';
/** HU-324: borrar las fotos vencidas, una vez por día. */
export const COLA_BORRAR_FOTOS = 'borrar-fotos';
/** El procesador de outbox corre cada 5 s (pg-boss programa por minuto: va con un intervalo). */
export const OUTBOX_CADA_MS = 5_000;
/** Importar y exportar invitados (HU-210): la vista previa tiene que llegar en segundos. */
export const OPERACIONES_CADA_MS = 2_000;

export const TRABAJOS_STELLAR = [
  'anchor-lote',
  'deploy-contrato',
  'sync-retos',
  'sync-ficha',
  'register-pantallas',
  'close-contrato',
  'extend-contrato',
] as const;
export type NombreTrabajoStellar = (typeof TRABAJOS_STELLAR)[number];

export interface TrabajoStellar {
  readonly trabajo: NombreTrabajoStellar;
  readonly eventoId: string;
}

/** Reintentos con espera creciente: 30 s, 1 min, 2 min… hasta 5 min (Contrato §3.3). */
const REINTENTOS = {
  retryLimit: 50,
  retryDelay: 30,
  retryBackoff: true,
  retryDelayMax: 300,
} as const;

/** Encola un trabajo de Stellar. El mismo trabajo del mismo evento no se repite mientras espera. */
export function sendTrabajoStellar(boss: PgBoss, trabajo: TrabajoStellar): Promise<string | null> {
  return boss.send(COLA_STELLAR, trabajo, {
    ...REINTENTOS,
    singletonKey: `${trabajo.trabajo}:${trabajo.eventoId}`,
    singletonSeconds: 50,
  });
}

/**
 * Una sola transacción del operador a la vez en todo el sistema (secuencia de la cuenta, Contrato §3.2).
 * Además de la concurrencia 1, un candado de sesión de PostgreSQL: si hubiera dos trabajadores, el segundo no hace nada.
 */
export function withCandadoOperador<T>(pool: Pool, trabajo: () => Promise<T>): Promise<T | null> {
  return withCandado(pool, 'stellar-operador', trabajo);
}

/** Candado de sesión de PostgreSQL con nombre: si otro proceso lo tiene, no hace nada (`null`). */
export async function withCandado<T>(
  pool: Pool,
  nombre: string,
  trabajo: () => Promise<T>,
): Promise<T | null> {
  const cliente = await pool.connect();
  try {
    const { rows } = await cliente.query<{ ok: boolean }>(
      'select pg_try_advisory_lock(hashtext($1)) as ok',
      [nombre],
    );
    if (!rows[0]?.ok) {
      return null;
    }
    try {
      return await trabajo();
    } finally {
      await cliente.query('select pg_advisory_unlock(hashtext($1))', [nombre]);
    }
  } finally {
    cliente.release();
  }
}

export interface DependenciasColas {
  readonly boss: PgBoss;
  readonly pool: Pool;
  readonly db: Db;
  readonly sellador: SelladorService;
  readonly contrato: ContratoService;
  readonly costo: CostoRedService;
  readonly envios: EnviosCorreoService;
  readonly apertura: AperturaEventosService;
  readonly cierres: CierresEventosService;
  readonly asistentesDelPlan: AsistentesDelPlanService;
  readonly avisosSuscripcion: AvisosSuscripcionService;
  readonly avisosAcceso: AvisosAccesoService;
  readonly rutas: EvaluarRutasService;
  readonly cuposEncuesta: CuposEncuestaService;
  readonly purga: PurgaArchivosService;
  readonly borrado: BorradoDispositivosService;
  readonly alertasDiferidas: AlertasDiferidasService;
  readonly vencerCobros: VencerCobrosService;
  readonly vencerConexiones: VencerConexionesService;
  readonly operaciones: OperacionesTrabajoService;
  readonly fotos: ProcesarFotosService;
  readonly exportarFotos: ExportarFotosService;
}

export async function startColas({
  boss,
  pool,
  db,
  sellador,
  contrato,
  costo,
  envios,
  apertura,
  cierres,
  asistentesDelPlan,
  avisosSuscripcion,
  avisosAcceso,
  rutas,
  cuposEncuesta,
  purga,
  borrado,
  alertasDiferidas,
  vencerCobros,
  vencerConexiones,
  operaciones,
  fotos,
  exportarFotos,
}: DependenciasColas): Promise<() => void> {
  const logger = new Logger('Colas');
  await boss.createQueue(COLA_TICK);
  await boss.createQueue(COLA_STELLAR);
  await boss.createQueue(COLA_SALDO);
  await boss.createQueue(COLA_CORREOS);
  await boss.createQueue(COLA_APERTURA);
  await boss.createQueue(COLA_CIERRES);
  await boss.createQueue(COLA_ASISTENTES);
  await boss.createQueue(COLA_SUSCRIPCIONES);
  await boss.createQueue(COLA_PURGA_ARCHIVOS);
  await boss.createQueue(COLA_PURGA_OUTBOX);
  await boss.createQueue(COLA_BORRADO_DISPOSITIVOS);
  await boss.createQueue(COLA_ALERTAS_DIFERIDAS);
  await boss.createQueue(COLA_BORRAR_FOTOS);

  // HU-305 §2: los No fui yo sin atender suben de prioridad a los 10 minutos.
  await boss.schedule(COLA_ALERTAS_DIFERIDAS, '* * * * *');
  await boss.work(COLA_ALERTAS_DIFERIDAS, { localConcurrency: 1 }, async () => {
    const subidas = await alertasDiferidas.raisePrioridad();
    if (subidas > 0) logger.log({ subidas }, 'Avisos No fui yo con prioridad alta');
    // HU-318: A6, un QR que circula en foto.
    const a6 = await alertasDiferidas.raiseA6();
    if (a6 > 0) logger.log({ a6 }, 'Alertas A6 creadas');
  });

  // HU-307 §7: lo técnico de los dispositivos, 30 días después del cierre. A las 03:00 de Bolivia.
  await boss.schedule(COLA_BORRADO_DISPOSITIVOS, '0 7 * * *');
  await boss.work(COLA_BORRADO_DISPOSITIVOS, { localConcurrency: 1 }, async () => {
    logger.log(await borrado.deleteVencidos(), 'Datos técnicos vencidos borrados');
  });

  // HU-214 §7: cada día a las 04:00 de Bolivia (08:00 UTC; Bolivia no tiene horario de verano).
  await boss.schedule(COLA_BORRAR_FOTOS, '30 8 * * *');
  await boss.work(COLA_BORRAR_FOTOS, { localConcurrency: 1 }, async () => {
    const borradas = await withCandado(pool, 'borrar-fotos', () => exportarFotos.deleteVencidas());
    if (borradas) logger.log({ borradas }, 'Fotos vencidas borradas');
  });

  await boss.schedule(COLA_PURGA_ARCHIVOS, '0 8 * * *');
  await boss.work(COLA_PURGA_ARCHIVOS, { localConcurrency: 1 }, async () => {
    logger.log(await purga.purgeCuarentena(), 'Cuarentena de archivos limpiada');
  });

  // HU-205 §3: abrir solos los eventos publicados a su hora.
  await boss.schedule(COLA_APERTURA, '* * * * *');
  await boss.work(COLA_APERTURA, { localConcurrency: 1 }, async () => {
    const { abiertos, sinSuscripcion } = await apertura.openEventos();
    if (sinSuscripcion.length > 0) {
      logger.warn({ eventos: sinSuscripcion }, 'Eventos que no pueden iniciar por su suscripción');
    }
    if (abiertos.length > 0) {
      logger.log({ eventos: abiertos }, 'Eventos abiertos a su hora');
    }
  });

  // HU-401 §5: el aviso de 30 minutos, el cierre programado y el automático.
  await boss.schedule(COLA_CIERRES, '* * * * *');
  await boss.work(COLA_CIERRES, { localConcurrency: 1 }, async () => {
    const resultado = await withCandado(pool, 'cerrar-eventos', () => cierres.run());
    if (
      resultado &&
      (resultado.cerrados.length > 0 || resultado.avisos > 0 || resultado.correos > 0)
    ) {
      logger.log(resultado, 'Cierres de eventos');
    }
  });

  // HU-M507 §3: avisa, nunca frena. Aparte del check-in, para no sumarle consultas.
  await boss.schedule(COLA_ASISTENTES, '*/5 * * * *');
  await boss.work(COLA_ASISTENTES, { localConcurrency: 1 }, async () => {
    const vuelta = await withCandado(pool, 'avisar-asistentes', () => asistentesDelPlan.run());
    if (vuelta && vuelta.avisados.length > 0) {
      logger.log(vuelta, 'Eventos que llegaron a los asistentes de su plan');
    }
  });

  await boss.schedule(COLA_SUSCRIPCIONES, '*/5 * * * *');
  await boss.work(COLA_SUSCRIPCIONES, { localConcurrency: 1 }, async () => {
    const vuelta = await withCandado(pool, 'avisar-suscripciones', () => avisosSuscripcion.run());
    if (vuelta && vuelta.avisos.length > 0) {
      logger.log(vuelta, 'Avisos de vencimiento encolados');
    }
    // HU-M513 §7: el acceso a los módulos de un evento.
    const accesos = await withCandado(pool, 'avisar-accesos', () => avisosAcceso.run());
    if (accesos && accesos.avisos.length > 0) {
      logger.log(accesos, 'Avisos de fin de acceso encolados');
    }
  });

  // HU-205 §4: del outbox a los trabajos de Stellar. Un solo proceso a la vez (candado).
  const procesador = new OutboxService(db, (t) => sendTrabajoStellar(boss, t));

  // T-301 §4 y HU-306: los avisos en vivo y las claves de idempotencia de más de 24 h, cada día
  // a las 04:15 de Bolivia.
  await boss.schedule(COLA_PURGA_OUTBOX, '15 8 * * *');
  await boss.work(COLA_PURGA_OUTBOX, { localConcurrency: 1 }, async () => {
    logger.log(
      {
        avisos: await procesador.purgeAvisos(),
        idempotencia: await procesador.purgeIdempotencia(),
      },
      'Avisos en vivo y claves de idempotencia de más de 24 h borrados',
    );
  });
  let ocupado = false;
  const intervalo = setInterval(() => {
    if (ocupado) return;
    ocupado = true;
    void withCandado(pool, 'process-outbox', () => procesador.processOutbox())
      .catch((error: unknown) =>
        logger.error(
          { err: error instanceof Error ? error.message : String(error) },
          'Error en process-outbox',
        ),
      )
      .finally(() => {
        ocupado = false;
      });
  }, OUTBOX_CADA_MS);

  // T-M403 §3: evaluar-rutas, cada 5 s y de a un proceso (candado). Antes, los cupos que se
  // sumaron a una encuesta (HU-M409).
  let evaluando = false;
  const intervaloRutas = setInterval(() => {
    if (evaluando) return;
    evaluando = true;
    void withCandado(pool, 'evaluar-rutas', async () => ({
      cupos: await cuposEncuesta.processPendientes(),
      rutas: await rutas.processPendientes(),
    }))
      .then((vuelta) => {
        if (vuelta && vuelta.cupos.dadas > 0) logger.log(vuelta.cupos, 'Cupos de encuestas dados');
        if (vuelta && vuelta.rutas.dadas > 0) logger.log(vuelta.rutas, 'Rutas acreditadas');
      })
      .catch((error: unknown) =>
        logger.error(
          { err: error instanceof Error ? error.message : String(error) },
          'Error en evaluar-rutas',
        ),
      )
      .finally(() => {
        evaluando = false;
      });
  }, OUTBOX_CADA_MS);

  // HU-210: process-operaciones, cada 2 s y de a un proceso (candado).
  let operando = false;
  const intervaloOperaciones = setInterval(() => {
    if (operando) return;
    operando = true;
    void withCandado(pool, 'process-operaciones', () => operaciones.processPendientes())
      .catch((error: unknown) =>
        logger.error(
          { err: error instanceof Error ? error.message : String(error) },
          'Error en process-operaciones',
        ),
      )
      .finally(() => {
        operando = false;
      });
  }, OPERACIONES_CADA_MS);

  // HU-322 §4: procesar-fotos, cada 2 s y de a un proceso (candado), dos fotos a la vez.
  let procesando = false;
  const intervaloFotos = setInterval(() => {
    if (procesando) return;
    procesando = true;
    void withCandado(pool, 'procesar-fotos', async () => {
      await fotos.processPendientes();
      // HU-324: el ZIP de *Descargar para redes*.
      await exportarFotos.processPendientes();
    })
      .catch((error: unknown) =>
        logger.error(
          { err: error instanceof Error ? error.message : String(error) },
          'Error en procesar-fotos',
        ),
      )
      .finally(() => {
        procesando = false;
      });
  }, PROCESAR_FOTOS_CADA_MS);

  // HU-316 §2: vencer-cobros, cada 15 s y de a un proceso (candado): libera el stock reservado.
  let venciendo = false;
  const intervaloCobros = setInterval(() => {
    if (venciendo) return;
    venciendo = true;
    void withCandado(pool, 'vencer-cobros', async () => {
      await vencerCobros.expire();
      // HU-M418: las solicitudes de conexión sin respuesta.
      await vencerConexiones.expire();
    })
      .catch((error: unknown) =>
        logger.error(
          { err: error instanceof Error ? error.message : String(error) },
          'Error en vencer-cobros',
        ),
      )
      .finally(() => {
        venciendo = false;
      });
  }, VENCER_COBROS_CADA_MS);

  // T-007 §3: cada minuto, hasta llenar el cupo del día.
  await boss.schedule(COLA_CORREOS, '* * * * *');
  await boss.work(COLA_CORREOS, { localConcurrency: 1 }, async () => {
    const vuelta = await withCandado(pool, 'send-correos', () => envios.processCola());
    if (vuelta && vuelta.enviados + vuelta.fallidos + vuelta.reintentos > 0) {
      logger.log(vuelta, 'Correos procesados');
    }
  });

  await boss.schedule(COLA_TICK, '* * * * *');
  await boss.work(COLA_TICK, { localConcurrency: 1 }, async () => {
    for (const eventoId of await sellador.listEventosParaSellar()) {
      await sendTrabajoStellar(boss, { trabajo: 'anchor-lote', eventoId });
    }
    // T-M416 §2: una vez por minuto, y así los cambios seguidos van en una sola transacción.
    for (const eventoId of await contrato.listFichasPendientes()) {
      await sendTrabajoStellar(boss, { trabajo: 'sync-ficha', eventoId });
    }
    await sellador.checkAtrasos();
    await costo.checkPresupuesto();
  });

  // HU-104 §3. Friendbot no usa la secuencia del operador: no necesita el candado.
  await boss.schedule(COLA_SALDO, '0 * * * *');
  await boss.work(COLA_SALDO, { localConcurrency: 1 }, async () => {
    const estado = await costo.checkSaldoOperador();
    logger.log(
      { dias: Math.floor(estado.dias), fondosPedidos: estado.fondosPedidos },
      'Saldo del operador revisado',
    );
  });

  await boss.work<TrabajoStellar>(
    COLA_STELLAR,
    { localConcurrency: 1, batchSize: 1 },
    async ([trabajo]) => {
      if (!trabajo) return;
      const { trabajo: nombre, eventoId } = trabajo.data;
      const hecho = await withCandadoOperador(pool, () =>
        runTrabajoStellar(nombre, eventoId, sellador, contrato),
      );
      if (hecho === null) {
        logger.warn(
          { trabajo: nombre, eventoId },
          'Otro trabajador tiene el candado del operador; se omite',
        );
      }
    },
  );
  logger.log(
    'Colas listas: tick-sellador, send-correos y open-eventos (cada minuto), process-outbox (cada 5 s), process-operaciones (cada 2 s), stellar (de a una) y check-saldo-operador (cada hora).',
  );
  return () => {
    clearInterval(intervalo);
    clearInterval(intervaloRutas);
    clearInterval(intervaloOperaciones);
    clearInterval(intervaloCobros);
    clearInterval(intervaloFotos);
  };
}

export async function runTrabajoStellar(
  nombre: NombreTrabajoStellar,
  eventoId: string,
  sellador: SelladorService,
  contrato: ContratoService,
): Promise<unknown> {
  switch (nombre) {
    case 'anchor-lote':
      return sellador.processEvento(eventoId);
    case 'deploy-contrato':
      return contrato.deployContrato(eventoId);
    case 'sync-retos':
      return contrato.syncRetos(eventoId);
    case 'sync-ficha':
      return contrato.syncFicha(eventoId);
    case 'register-pantallas':
      return contrato.registerPantallas(eventoId);
    case 'close-contrato':
      return contrato.closeContrato(eventoId);
    case 'extend-contrato':
      return contrato.extendContrato(eventoId);
  }
}
