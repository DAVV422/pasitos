import type { DefinicionReto, EstadoApp, EstadoRetoApp, EventoApp } from './asistente-api.service';

/** Un reto como lo ve la persona: su definición (`/app/evento`) y su estado (`/app/estado`). */
export interface RetoVista extends DefinicionReto {
  readonly estadoPersona: EstadoRetoApp;
  /** HU-M116: el sponsor del reto, para mostrarlo en su tarjeta. */
  readonly sponsor?: { readonly nombre: string; readonly logoUrl: string | null } | null;
  /** De su cuestionario, para decir cómo se completa y si tiene QR. */
  readonly variante?: string | null;
  readonly candadoQr?: boolean;
  /** Los nombres de a quién escanear (HU-M420). */
  readonly personas?: readonly string[];
}

/** Los retos del evento y los ocultos que la persona ya descubrió (HU-M405). */
export function listDefiniciones(
  estado: EstadoApp | null,
  evento: EventoApp | null,
): readonly DefinicionReto[] {
  const retos = evento?.retos ?? [];
  const ids = new Set(retos.map((r) => r.id));
  return [...retos, ...(estado?.retosDescubiertos ?? []).filter((r) => !ids.has(r.id))];
}

/**
 * Los retos visibles con su estado, en el orden del evento. Solo los que vienen en el estado: el
 * servidor ya filtra los de otros grupos (HU-325).
 */
export function getRetosVista(estado: EstadoApp | null, evento: EventoApp | null): RetoVista[] {
  if (!estado || !evento) return [];
  const porId = new Map(estado.retos.map((reto) => [reto.id, reto]));
  const sponsors = new Map(evento.sponsors.map((s) => [s.id, s]));
  return listDefiniciones(estado, evento).flatMap((definicion) => {
    const estadoPersona = porId.get(definicion.id);
    const sponsor = definicion.sponsorId ? sponsors.get(definicion.sponsorId) : undefined;
    return estadoPersona
      ? [
          {
            ...definicion,
            estadoPersona,
            sponsor: sponsor ? { nombre: sponsor.nombre, logoUrl: sponsor.logoUrl } : null,
            variante: definicion.cuestionario?.variante ?? null,
            candadoQr: definicion.cuestionario?.candadoQr ?? false,
            personas: definicion.persona?.personas.map((p) => p.nombre) ?? [],
          },
        ]
      : [];
  });
}

/** HU-M418: los retos de conexión que se ven ahora; sin ninguno, no hay *Conectar*. */
export function getRetosConexion(
  estado: EstadoApp | null,
  evento: EventoApp | null,
): readonly RetoVista[] {
  return getRetosVista(estado, evento).filter(
    (r) => r.tipo === 'conexion' && ACTIVOS.has(r.estadoPersona.estado),
  );
}

/** Completado también: puede seguir ayudando a otras personas. */
const ACTIVOS: ReadonlySet<string> = new Set(['disponible', 'completado', 'agotado']);

/** Mandó la foto y el equipo todavía no la revisó: no le queda nada por hacer en ese reto. */
export function isFotoEnRevision(reto: RetoVista): boolean {
  const { estado, foto } = reto.estadoPersona;
  return estado === 'disponible' && (foto?.estado === 'recibida' || foto?.estado === 'en_revision');
}

/** HU-M409: ya respondió la encuesta, aunque no haya sumado. */
export function isEncuestaRespondida(reto: RetoVista): boolean {
  const { estado, cuestionario } = reto.estadoPersona;
  return (estado === 'disponible' || estado === 'agotado') && cuestionario?.respondida === true;
}

/** Usó todos los intentos de un cuestionario: no le queda nada por hacer. */
export function isSinIntentos(reto: RetoVista): boolean {
  const { estado, cuestionario } = reto.estadoPersona;
  return (
    estado === 'disponible' &&
    !!cuestionario &&
    reto.variante !== 'encuesta' &&
    cuestionario.intentosRestantes === 0
  );
}

/** En orden: aceptó un reto antes de su turno y ya no la puede completar. */
function isRutaPerdida(reto: RetoVista): boolean {
  return reto.estadoPersona.estado === 'disponible' && reto.estadoPersona.ruta?.perdida === true;
}

/** Los grupos de la pantalla *Retos* (mockup A2). */
export function groupRetos(retos: readonly RetoVista[]) {
  return {
    porHacer: retos.filter(
      (r) =>
        r.estadoPersona.estado === 'disponible' &&
        !isFotoEnRevision(r) &&
        !isRutaPerdida(r) &&
        !isEncuestaRespondida(r) &&
        !isSinIntentos(r),
    ),
    enRevision: retos.filter(isFotoEnRevision),
    masTarde: retos.filter((r) => r.estadoPersona.estado === 'desde'),
    completados: retos.filter(
      (r) => r.estadoPersona.estado === 'completado' || isEncuestaRespondida(r),
    ),
    // HU-M203: un reto anulado no vuelve a *Por hacer*: va con los cerrados.
    cerrados: retos.filter(
      (r) =>
        isRutaPerdida(r) ||
        isSinIntentos(r) ||
        (r.estadoPersona.estado === 'agotado' && !isEncuestaRespondida(r)) ||
        r.estadoPersona.estado === 'desactivado' ||
        r.estadoPersona.estado === 'anulado',
    ),
  };
}

/** Por qué no se puede escanear ni canjear ahora; `null` si se puede. */
export function getMotivoSinAccion(estado: EstadoApp | null, sinConexion: boolean): string | null {
  if (estado?.sacado === true) return 'Ya no participas en este evento';
  if (sinConexion) return 'Necesitas conexión';
  switch (estado?.evento.estado) {
    case 'en_curso':
      return null;
    case 'pausado':
      return 'El evento está en pausa';
    case 'cerrado':
      return 'El evento terminó';
    default:
      return 'El evento todavía no empezó';
  }
}

/** Cómo se completa: la misma frase que la vista previa del panel (`@pasitos/dominio`). */
export { getComoSeCompleta } from '@pasitos/dominio';
