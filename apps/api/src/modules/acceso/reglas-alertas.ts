import { and, asc, count, eq, gte, isNotNull, ne, notIlike } from 'drizzle-orm';
import {
  asistentes,
  dispositivos,
  escaneos,
  intentosCuestionario,
  pantallas,
  registrosTecnicos,
  vinculaciones,
  type Cifrador,
  type Tx,
} from '@pasitos/db';
import {
  getVentana,
  isA13,
  isA3,
  isA4,
  isA5,
  isA7,
  isA9,
  normalizeCi,
  UMBRALES_ALERTAS,
} from '@pasitos/dominio';
import { raiseAlerta } from './registro-tecnico';

/**
 * Las reglas de alerta que se evalúan en el momento (HU-318 §1). Corren dentro de la transacción
 * de la acción: si la acción se deshace, la alerta también. **Ninguna bloquea.** Una alerta no se
 * repite: la clave lleva el sujeto y, si corresponde, la ventana de tiempo.
 */

/** A3: un registrador registra o vincula más de 15 personas en 10 minutos. */
export async function checkA3(
  tx: Tx,
  datos: { organizacionId: string; eventoId: string; registradorId: string; ahora: Date },
): Promise<void> {
  const desde = new Date(datos.ahora.getTime() - UMBRALES_ALERTAS.a3VentanaMs);
  const vinculadas = await tx
    .select({ id: vinculaciones.asistenteId })
    .from(vinculaciones)
    .where(
      and(
        eq(vinculaciones.eventoId, datos.eventoId),
        eq(vinculaciones.registradorId, datos.registradorId),
        gte(vinculaciones.createdAt, desde),
      ),
    );
  const registradas = await tx
    .select({ id: asistentes.id })
    .from(asistentes)
    .where(
      and(
        eq(asistentes.eventoId, datos.eventoId),
        eq(asistentes.origen, 'puerta'),
        eq(asistentes.registradoPor, datos.registradorId),
        gte(asistentes.createdAt, desde),
      ),
    );
  // Registrar y vincular a la misma persona cuenta una vez.
  const personas = new Set([...vinculadas, ...registradas].map((f) => f.id)).size;
  if (!isA3(personas)) return;
  await raiseAlerta(tx, datos.organizacionId, {
    eventoId: datos.eventoId,
    tipo: 'A3',
    datos: { registradorId: datos.registradorId, personas },
    clave: `A3:${datos.registradorId}:${getVentana(datos.ahora, UMBRALES_ALERTAS.a3VentanaMs)}`,
  });
}

/** A4: muchas revinculaciones del mismo registrador o del mismo asistente. */
export async function checkA4(
  tx: Tx,
  datos: {
    organizacionId: string;
    eventoId: string;
    registradorId: string;
    asistenteId: string;
    ahora: Date;
  },
): Promise<void> {
  const desde = new Date(datos.ahora.getTime() - UMBRALES_ALERTAS.a4VentanaMs);
  const [delRegistrador] = await tx
    .select({ total: count() })
    .from(vinculaciones)
    .where(
      and(
        eq(vinculaciones.eventoId, datos.eventoId),
        eq(vinculaciones.anuladaPor, datos.registradorId),
        gte(vinculaciones.anuladaAt, desde),
      ),
    );
  const [delAsistente] = await tx
    .select({ total: count() })
    .from(vinculaciones)
    .where(
      and(eq(vinculaciones.asistenteId, datos.asistenteId), isNotNull(vinculaciones.anuladaPor)),
    );
  const cuentas = {
    delRegistrador: delRegistrador?.total ?? 0,
    delAsistente: delAsistente?.total ?? 0,
  };
  if (!isA4(cuentas)) return;
  const porAsistente = cuentas.delAsistente > UMBRALES_ALERTAS.a4PorAsistente;
  await raiseAlerta(tx, datos.organizacionId, {
    eventoId: datos.eventoId,
    tipo: 'A4',
    asistenteId: datos.asistenteId,
    datos: { registradorId: datos.registradorId, ...cuentas },
    clave: porAsistente
      ? `A4:asistente:${datos.asistenteId}`
      : `A4:registrador:${datos.registradorId}:${getVentana(datos.ahora, UMBRALES_ALERTAS.a4VentanaMs)}`,
  });
}

/**
 * A5 (HU-M201): la misma persona escanea 3 o más veces en 10 s en al menos 2 lugares distintos.
 * Corre en cada escaneo: una consulta por el índice `escaneos_asistente` (asistente, fecha). Una
 * alerta por persona y minuto, para que una ráfaga no genere varias.
 */
export async function checkA5(
  tx: Tx,
  datos: {
    organizacionId: string;
    eventoId: string;
    asistenteId: string;
    ahora: Date;
  },
): Promise<void> {
  const desde = new Date(datos.ahora.getTime() - UMBRALES_ALERTAS.a5VentanaMs);
  // Los aceptados de la ventana, contando el actual (ya está escrito en esta transacción).
  const filas = await tx
    .select({
      pantallaId: escaneos.pantallaId,
      lugarId: pantallas.lugarId,
      at: escaneos.createdAt,
      movimientoId: escaneos.movimientoId,
    })
    .from(escaneos)
    .innerJoin(pantallas, eq(pantallas.id, escaneos.pantallaId))
    .where(
      and(
        eq(escaneos.asistenteId, datos.asistenteId),
        eq(escaneos.resultado, 'aceptado'),
        gte(escaneos.createdAt, desde),
      ),
    )
    .orderBy(asc(escaneos.createdAt))
    .limit(20);
  if (!isA5(filas)) return;
  const conLugar = filas.filter((f) => f.lugarId !== null);
  const primero = conLugar[0]?.at.getTime() ?? 0;
  const ultimo = conLugar[conLugar.length - 1]?.at.getTime() ?? 0;
  await raiseAlerta(tx, datos.organizacionId, {
    eventoId: datos.eventoId,
    tipo: 'A5',
    asistenteId: datos.asistenteId,
    // Sin datos personales: los ids de pantalla y lugar, y los segundos.
    datos: {
      escaneos: conLugar.map((f) => ({
        pantallaId: f.pantallaId,
        lugarId: f.lugarId,
        at: f.at.toISOString(),
        // HU-M203: para marcar *En la alerta* los retos de estos escaneos.
        movimientoId: f.movimientoId,
      })),
      segundos: Math.max(1, Math.ceil((ultimo - primero) / 1000)),
    },
    clave: `A5:${datos.asistenteId}:${getVentana(datos.ahora, 60_000)}`,
  });
}

/** A7: un dispositivo anulado intenta más de 3 veces. */
export async function checkA7(
  tx: Tx,
  datos: { organizacionId: string; eventoId: string; asistenteId: string; dispositivoId: string },
): Promise<void> {
  const [intentos] = await tx
    .select({ total: count() })
    .from(registrosTecnicos)
    .where(
      and(
        eq(registrosTecnicos.dispositivoId, datos.dispositivoId),
        eq(registrosTecnicos.momento, 'intento_fallido'),
        eq(registrosTecnicos.motivo, 'DISPOSITIVO_NO_VINCULADO'),
      ),
    );
  if (!isA7(intentos?.total ?? 0)) return;
  await raiseAlerta(tx, datos.organizacionId, {
    eventoId: datos.eventoId,
    tipo: 'A7',
    asistenteId: datos.asistenteId,
    dispositivoId: datos.dispositivoId,
    datos: { intentos: intentos?.total ?? 0 },
    clave: `A7:${datos.dispositivoId}`,
  });
}

/**
 * A9 (HU-320): 3 o más cuentas creadas desde el mismo QR de registro en 10 minutos con la misma
 * huella de dispositivo. Una alerta por QR y ventana; en `datos`, los ids (nunca la huella).
 */
export async function checkA9(
  tx: Tx,
  datos: {
    organizacionId: string;
    eventoId: string;
    qrRegistroId: string;
    asistenteId: string;
    dispositivoId: string;
    huella: Buffer | null;
    ahora: Date;
  },
): Promise<void> {
  if (!datos.huella) return;
  const desde = new Date(datos.ahora.getTime() - UMBRALES_ALERTAS.a9VentanaMs);
  const filas = await tx
    .select({ id: asistentes.id })
    .from(asistentes)
    .innerJoin(vinculaciones, eq(vinculaciones.asistenteId, asistentes.id))
    .innerJoin(dispositivos, eq(dispositivos.id, vinculaciones.dispositivoId))
    .where(
      and(
        eq(asistentes.qrRegistroId, datos.qrRegistroId),
        gte(asistentes.createdAt, desde),
        eq(dispositivos.huella, datos.huella),
      ),
    );
  const cuentas = new Set(filas.map((f) => f.id)).size;
  if (!isA9(cuentas)) return;
  await raiseAlerta(tx, datos.organizacionId, {
    eventoId: datos.eventoId,
    tipo: 'A9',
    asistenteId: datos.asistenteId,
    dispositivoId: datos.dispositivoId,
    datos: { qrRegistroId: datos.qrRegistroId, cuentas },
    clave: `A9:${datos.qrRegistroId}:${getVentana(datos.ahora, UMBRALES_ALERTAS.a9VentanaMs)}`,
  });
}

/**
 * A13 (HU-M407 §5): más de 5 personas con la misma huella aciertan la palabra clave en los primeros
 * 10 s desde que se abrió. Los iPhone no cuentan: el navegador no dice el modelo y comparten la
 * huella. Una por apertura; en `datos`, cuántas, nunca la huella ni la palabra.
 */
export async function checkA13(
  tx: Tx,
  datos: {
    organizacionId: string;
    eventoId: string;
    asistenteId: string;
    dispositivoId: string;
    retoId: string;
    /** Desde cuándo se puede escribir la palabra. */
    desde: Date | null;
    ahora: Date;
  },
): Promise<void> {
  const { desde } = datos;
  if (!desde || datos.ahora.getTime() - desde.getTime() > UMBRALES_ALERTAS.a13VentanaMs) return;
  const [celular] = await tx
    .select({ huella: dispositivos.huella, modelo: dispositivos.modelo })
    .from(dispositivos)
    .where(eq(dispositivos.id, datos.dispositivoId));
  if (!celular?.huella || /iphone|ipad/i.test(celular.modelo)) return;
  const filas = await tx
    .selectDistinct({ id: intentosCuestionario.asistenteId })
    .from(intentosCuestionario)
    .innerJoin(dispositivos, eq(dispositivos.id, intentosCuestionario.dispositivoId))
    .where(
      and(
        eq(intentosCuestionario.retoId, datos.retoId),
        eq(intentosCuestionario.aprobado, true),
        gte(intentosCuestionario.enviadoAt, desde),
        eq(dispositivos.huella, celular.huella),
        notIlike(dispositivos.modelo, '%iphone%'),
      ),
    );
  if (!isA13(filas.length)) return;
  await raiseAlerta(tx, datos.organizacionId, {
    eventoId: datos.eventoId,
    tipo: 'A13',
    asistenteId: datos.asistenteId,
    dispositivoId: datos.dispositivoId,
    datos: { retoId: datos.retoId, personas: filas.length },
    clave: `A13:${datos.retoId}:${String(desde.getTime())}`,
  });
}

/** Qué coincide en una A12: nunca el dato en sí. */
export type CoincidenciaA12 = 'correo' | 'telefono' | 'carnet';

/**
 * A12 (HU-M204 §4): alguien se registra (en la puerta, con un QR de registro) o verifica un carnet
 * con el correo, el teléfono o el carnet de una persona **sacada** del mismo evento. El registro
 * se permite como siempre: solo avisa, con prioridad alta. Una por cuenta (`A12:<id>`). En
 * `datos`, qué coincide, nunca el dato. Los quitados de la lista (*Quitar de la lista*, sin
 * `sacado_at`) no cuentan.
 */
export async function checkA12(
  tx: Tx,
  datos: {
    organizacionId: string;
    eventoId: string;
    asistenteId: string;
    email: string | null;
    celular: string | null;
    ci: string | null;
  },
  cifrador?: Pick<Cifrador, 'decrypt'>,
): Promise<void> {
  if (!datos.email && !datos.celular && !datos.ci) return;
  const sacados = await tx
    .select({
      id: asistentes.id,
      email: asistentes.email,
      celular: asistentes.celular,
      ciCifrado: asistentes.ciCifrado,
    })
    .from(asistentes)
    .where(
      and(
        eq(asistentes.eventoId, datos.eventoId),
        isNotNull(asistentes.sacadoAt),
        ne(asistentes.id, datos.asistenteId),
      ),
    )
    .orderBy(asc(asistentes.sacadoAt));
  if (sacados.length === 0) return;
  const email = datos.email?.trim().toLowerCase() ?? null;
  const ci = datos.ci ? normalizeCi(datos.ci) : null;
  for (const sacado of sacados) {
    const coincide: CoincidenciaA12[] = [];
    if (email && sacado.email?.toLowerCase() === email) coincide.push('correo');
    if (datos.celular && sacado.celular === datos.celular) coincide.push('telefono');
    if (ci && cifrador && sacado.ciCifrado) {
      try {
        if (normalizeCi(cifrador.decrypt(sacado.ciCifrado).toString('utf8')) === ci) {
          coincide.push('carnet');
        }
      } catch {
        // Un carnet que no se puede leer no coincide con nada.
      }
    }
    if (coincide.length < UMBRALES_ALERTAS.a12Coincidencias) continue;
    await raiseAlerta(tx, datos.organizacionId, {
      eventoId: datos.eventoId,
      tipo: 'A12',
      asistenteId: datos.asistenteId,
      datos: { otroAsistenteId: sacado.id, coincide },
      clave: `A12:${datos.asistenteId}`,
      prioridad: 'alta',
    });
    return;
  }
}
