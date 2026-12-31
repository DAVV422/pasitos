import type { RolContexto } from '@pasitos/dominio';

/**
 * Quién escucha un canal de avisos en vivo (T-301 §2). Cada canal recibe solo lo suyo y lo del
 * evento: un asistente no ve nada de otro, una mesa nada de otra mesa.
 */
export type Suscriptor =
  | {
      readonly tipo: 'equipo';
      readonly eventoId: string;
      readonly usuarioId: string;
      readonly rol: RolContexto;
      readonly pantallas: readonly string[];
      readonly mesas: readonly string[];
    }
  | {
      readonly tipo: 'asistente';
      readonly eventoId: string;
      readonly asistenteId: string;
      readonly dispositivoId: string;
    }
  | { readonly tipo: 'pantalla'; readonly eventoId: string; readonly pantallaId: string }
  | { readonly tipo: 'mesa'; readonly eventoId: string; readonly mesaId: string };

/** Una fila de `outbox` tal como se reparte. */
export interface AvisoOutbox {
  readonly id: string;
  readonly tipo: string;
  readonly eventoId: string | null;
  readonly payload: Readonly<Record<string, unknown>>;
}

/** Lo que se manda por el canal: el nombre del evento SSE y sus datos. */
export interface AvisoEnVivo {
  readonly evento: string;
  readonly datos: Readonly<Record<string, unknown>>;
  /** Clave para agrupar (como mucho uno por segundo): los contadores de una pantalla. */
  readonly agrupar?: string;
  /** El canal se cierra después de mandarlo (un dispositivo anulado). */
  readonly cerrar?: boolean;
}

/** Dueño, coorganizador y financiador ven el evento entero (API §4.9). */
const TODO_EL_EVENTO: readonly RolContexto[] = ['dueno', 'coorganizador', 'financiador'];
const ORGANIZADORES: readonly RolContexto[] = ['dueno', 'coorganizador'];
const PUERTA: readonly RolContexto[] = ['dueno', 'coorganizador', 'registrador'];

function texto(payload: Readonly<Record<string, unknown>>, campo: string): string | null {
  const valor = payload[campo];
  return typeof valor === 'string' ? valor : null;
}

/** Los datos que se mandan: sin el evento (el canal ya es del evento). */
function datosDe(payload: Readonly<Record<string, unknown>>): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(payload).filter(([campo]) => campo !== 'eventoId' && campo !== 'organizacionId'),
  );
}

function isEquipo(
  suscriptor: Suscriptor,
  roles: readonly RolContexto[],
): suscriptor is Extract<Suscriptor, { tipo: 'equipo' }> {
  return suscriptor.tipo === 'equipo' && roles.includes(suscriptor.rol);
}

/** El equipo que ve una pantalla: los organizadores y el operador de stand que la tiene. */
function veLaPantalla(suscriptor: Suscriptor, pantallaId: string | null): boolean {
  if (suscriptor.tipo === 'pantalla') {
    return suscriptor.pantallaId === pantallaId;
  }
  if (suscriptor.tipo !== 'equipo') {
    return false;
  }
  return (
    TODO_EL_EVENTO.includes(suscriptor.rol) ||
    (suscriptor.rol === 'operador_stand' &&
      pantallaId !== null &&
      suscriptor.pantallas.includes(pantallaId))
  );
}

/** El equipo que ve una mesa: los organizadores y el operador de mesa que la tiene. */
function veLaMesa(suscriptor: Suscriptor, mesaId: string | null): boolean {
  if (suscriptor.tipo === 'mesa') {
    return suscriptor.mesaId === mesaId;
  }
  if (suscriptor.tipo !== 'equipo') {
    return false;
  }
  return (
    ORGANIZADORES.includes(suscriptor.rol) ||
    (suscriptor.rol === 'operador_mesa' && mesaId !== null && suscriptor.mesas.includes(mesaId))
  );
}

/**
 * Qué recibe `suscriptor` de un aviso de `outbox`, o `null` si no le toca (API §8). Los tipos que
 * no están aquí (trabajos de Stellar, contenido) no salen por los canales.
 */
export function toAvisoEnVivo(aviso: AvisoOutbox, suscriptor: Suscriptor): AvisoEnVivo | null {
  if (aviso.eventoId !== suscriptor.eventoId) {
    return null;
  }
  const { payload } = aviso;
  const datos = datosDe(payload);
  switch (aviso.tipo) {
    // El saldo, solo a su dueño; al panel le basta el contador del reto.
    case 'movimiento.creado':
      return suscriptor.tipo === 'asistente' &&
        suscriptor.asistenteId === texto(payload, 'asistenteId')
        ? { evento: 'saldo.actualizado', datos: { saldo: payload['saldo'] } }
        : null;

    case 'contador.actualizado': {
      const pantallaId = texto(payload, 'pantallaId');
      // Un cuestionario se responde en el celular: va a todas, y cada una mira si es su reto.
      const esDeTodas =
        pantallaId === null &&
        (suscriptor.tipo === 'pantalla' || isEquipo(suscriptor, ['operador_stand']));
      return esDeTodas || veLaPantalla(suscriptor, pantallaId)
        ? {
            evento: aviso.tipo,
            datos,
            agrupar: `contador:${pantallaId ?? texto(payload, 'retoId')}`,
          }
        : null;
    }

    // `demanda` (HU-M401): el operador mostró un QR. El nonce lo pide la tablet: no viaja aquí.
    case 'pantalla.epoca':
    case 'pantalla.pausada':
    case 'pantalla.reanudada':
    case 'pantalla.reto':
    case 'pantalla.demanda':
      return veLaPantalla(suscriptor, texto(payload, 'pantallaId'))
        ? { evento: aviso.tipo, datos }
        : null;

    // T-M202: cambió si se pide el PIN para cambiar de reto. A las pantallas del evento.
    case 'pantalla.config':
      return suscriptor.tipo === 'pantalla' ? { evento: aviso.tipo, datos } : null;

    case 'pantalla.conectada':
      return isEquipo(suscriptor, ORGANIZADORES)
        ? { evento: 'terminal.conectada', datos: { tipo: 'pantalla', ...datos } }
        : null;

    // `{ tipo: 'pantalla' | 'mesa', id }` (HU-209): a esa terminal y a los organizadores.
    case 'terminal.desconectada': {
      const id = texto(payload, 'id');
      const tipo = texto(payload, 'tipo');
      const esa =
        (suscriptor.tipo === 'pantalla' && tipo === 'pantalla' && suscriptor.pantallaId === id) ||
        (suscriptor.tipo === 'mesa' && tipo === 'mesa' && suscriptor.mesaId === id);
      return esa || isEquipo(suscriptor, ORGANIZADORES)
        ? { evento: aviso.tipo, datos, ...(esa ? { cerrar: true } : {}) }
        : null;
    }

    // HU-M117: `canje.rechazado`, el celular no pudo confirmar porque falta un reto.
    case 'canje.confirmado':
    case 'canje.vencido':
    case 'canje.rechazado':
      return veLaMesa(suscriptor, texto(payload, 'mesaId')) ? { evento: aviso.tipo, datos } : null;

    case 'stock.bajo':
      return suscriptor.tipo === 'mesa' || isEquipo(suscriptor, ORGANIZADORES)
        ? { evento: aviso.tipo, datos }
        : null;

    case 'canje.anulado':
      return isEquipo(suscriptor, ORGANIZADORES) ? { evento: aviso.tipo, datos } : null;

    // El QR de asistente: solo a quien lo generó (HU-302).
    case 'acceso.vinculado':
      return suscriptor.tipo === 'equipo' && suscriptor.usuarioId === texto(payload, 'creadoPor')
        ? { evento: aviso.tipo, datos }
        : null;

    case 'asistencia.registrada':
    case 'asistencia.anulada':
      return isEquipo(suscriptor, [...PUERTA, 'financiador'])
        ? { evento: aviso.tipo, datos }
        : null;

    // HU-M204: la puerta y las alertas se refrescan; la persona ve la franja al momento. Solo ids.
    case 'asistente.sacado':
    case 'asistente.readmitido':
      if (suscriptor.tipo === 'asistente') {
        return suscriptor.asistenteId === texto(payload, 'asistenteId')
          ? { evento: aviso.tipo, datos: {} }
          : null;
      }
      return isEquipo(suscriptor, PUERTA) ? { evento: aviso.tipo, datos } : null;

    // El registrador ve solo los avisos *No fui yo* (API §4.7).
    case 'alerta.creada':
    case 'alerta.actualizada':
      return isEquipo(suscriptor, ORGANIZADORES) ||
        (isEquipo(suscriptor, ['registrador']) && texto(payload, 'tipo') === 'no_fui_yo')
        ? { evento: aviso.tipo, datos }
        : null;

    case 'lote.anclado':
    case 'lote.rechazado':
      return isEquipo(suscriptor, TODO_EL_EVENTO) ? { evento: aviso.tipo, datos } : null;

    case 'dispositivo.anulado':
      return suscriptor.tipo === 'asistente' &&
        suscriptor.dispositivoId === texto(payload, 'dispositivoId')
        ? { evento: aviso.tipo, datos, cerrar: true }
        : null;

    // HU-322: una foto nueva para revisar (los responsables de cada reto, en HU-323).
    case 'foto.recibida':
      // A todo el equipo, sin datos de la persona: cada uno vuelve a pedir *sus* pendientes
      // (los responsables solo ven sus retos, HU-323).
      return suscriptor.tipo === 'equipo'
        ? {
            evento: aviso.tipo,
            datos: { retoId: texto(payload, 'retoId') },
            agrupar: `fotos:${texto(payload, 'retoId')}`,
          }
        : null;

    // T-M403: ganó una ruta sin escanear nada: la app se lo muestra en cualquier pantalla.
    // HU-M409: `encuesta.cupo`, se sumaron cupos a una encuesta que ya había respondido.
    // HU-M418: le pidieron conectarse, aceptaron su pedido o el equipo anuló una. Solo ids.
    case 'ruta.completada':
    case 'conexion.solicitada':
    case 'conexion.aceptada':
    case 'conexion.anulada':
    case 'encuesta.cupo':
    case 'foto.revisada':
      return suscriptor.tipo === 'asistente' &&
        suscriptor.asistenteId === texto(payload, 'asistenteId')
        ? { evento: aviso.tipo, datos }
        : null;

    // HU-309: el contenido cambió; la app vuelve a pedir `/app/evento` (la caché ya se invalidó).
    case 'evento.contenido_actualizado':
      return suscriptor.tipo === 'asistente'
        ? { evento: 'contenido.actualizado', datos: {}, agrupar: 'contenido' }
        : null;

    // HU-M209: si subió el tope (HU-207, T-M201), las pantallas vuelven solas al QR.
    case 'reto.cambiado':
      if (suscriptor.tipo === 'pantalla') {
        return {
          evento: 'reto.cambiado',
          datos: { retoId: texto(payload, 'retoId') },
          agrupar: 'reto',
        };
      }
      return suscriptor.tipo === 'asistente'
        ? { evento: 'contenido.actualizado', datos: {}, agrupar: 'contenido' }
        : null;

    // HU-M407 §3 y HU-M409: se abrió o cerró la palabra clave, o se cerró la encuesta. Solo el id.
    case 'cuestionario.cambiado': {
      const datosReto = { retoId: texto(payload, 'retoId') };
      return suscriptor.tipo === 'mesa'
        ? null
        : { evento: aviso.tipo, datos: datosReto, agrupar: `cuestionario:${datosReto.retoId}` };
    }

    // T-M402: el reto entró en el contrato (o subió su tope): las pantallas vuelven solas al QR.
    case 'reto.registrado':
      return suscriptor.tipo === 'pantalla' || isEquipo(suscriptor, ORGANIZADORES)
        ? {
            evento: 'reto.registrado',
            datos: { retoId: texto(payload, 'retoId') },
            agrupar: 'reto_registrado',
          }
        : null;

    // HU-M209: un reto llegó a su tope. Un aviso (no una alerta) para D y C, y para el operador de
    // stand con pantallas en ese lugar; las pantallas del lugar refrescan su estado.
    case 'reto.agotado': {
      const delLugar = Array.isArray(payload['pantallas'])
        ? (payload['pantallas'] as unknown[]).filter((p): p is string => typeof p === 'string')
        : [];
      const datosAviso = {
        retoId: texto(payload, 'retoId'),
        nombre: texto(payload, 'nombre'),
        lugar: texto(payload, 'lugar'),
      };
      if (suscriptor.tipo === 'pantalla') {
        return delLugar.includes(suscriptor.pantallaId)
          ? { evento: aviso.tipo, datos: datosAviso }
          : null;
      }
      if (suscriptor.tipo !== 'equipo') return null;
      const leToca =
        ORGANIZADORES.includes(suscriptor.rol) ||
        (suscriptor.rol === 'operador_stand' &&
          delLugar.some((p) => suscriptor.pantallas.includes(p)));
      return leToca ? { evento: aviso.tipo, datos: datosAviso } : null;
    }

    // Lo del evento entero: a todos los canales. HU-401: `evento.cierre_proximo` es *"Los puntos
    // vencen a las 19:00"* (los datos traen la hora, `cierreAt`).
    case 'evento.abierto':
    case 'evento.pausado':
    case 'evento.reanudado':
    case 'evento.cerrado':
    case 'aviso.publicado':
    case 'evento.cierre_proximo':
      return { evento: aviso.tipo, datos };

    // HU-401 §4: el cierre quedó registrado en Stellar. Solo al equipo (la tarjeta del Resumen).
    case 'evento.sellado':
      return suscriptor.tipo === 'equipo' ? { evento: aviso.tipo, datos } : null;

    default:
      return null;
  }
}
