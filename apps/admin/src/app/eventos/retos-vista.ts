import {
  describeRuta,
  findSponsorEnNombre,
  hasQr,
  hasResponsables,
  resolveRuta,
  type ModoQr,
  type RetoConCupo,
  type RolEvento,
  type RutaConfigurada,
  type TipoCreable,
  type TipoReglaRuta,
} from '@pasitos/dominio';
import { getUrlArchivo } from '@pasitos/panel';
import type { ConfigRutaPanel, FilaContenido, RetoPanel } from './eventos-api.service';
import type { GrupoPanel } from './grupos-api.service';
import type { RetoVistaPrevia } from './reto-vista-previa.component';

/** Las reglas de vista de los retos en el panel (T-M309): funciones puras, sin Angular ni API. */

/** HU-M116: un reto que nombra a un sponsor sin tenerlo asignado. */
export interface RetoSinAsignar {
  readonly reto: RetoPanel;
  readonly sponsor: { readonly id: string; readonly nombre: string };
}

/** Quien puede revisar las fotos de un reto o darlo. */
export interface ResponsablePosible {
  readonly id: string;
  readonly nombre: string;
  readonly rol: RolEvento;
}

export interface ContextoRetos {
  readonly lugares: readonly FilaContenido[];
  readonly sponsors: readonly FilaContenido[];
  readonly grupos: readonly GrupoPanel[];
  /** HU-322: el equipo que puede revisar fotos (los miembros que aceptaron). */
  readonly revisores: readonly ResponsablePosible[];
  /** HU-M404: los del evento, para armar una ruta. */
  readonly retos: readonly RetoPanel[];
}

export interface FormularioRuta {
  regla: TipoReglaRuta;
  retos: readonly { readonly retoId: string; readonly obligatorio: boolean }[];
  sponsorId: string;
  lugarIds: readonly string[];
  tipos: readonly string[];
  minimo: string;
  enOrden: boolean;
}

export interface EnlaceForm {
  url: string;
  etiqueta: string;
}

export interface FormularioReto {
  nombre: string;
  descripcion: string;
  enlaces: readonly EnlaceForm[];
  tipo: TipoCreable;
  modoQr: ModoQr;
  rotacionSegundos: string;
  // HU-M402 y HU-M403.
  usosLimite: string;
  codigoCorto: boolean;
  puntos: string;
  topeTotal: string;
  vecesPorPersona: string;
  lugarId: string;
  desde: string;
  hasta: string;
  sponsorId: string;
  grupoId: string;
  // HU-322: la foto.
  instruccionFoto: string;
  permiteGaleria: boolean;
  autorizacionUso: 'opcional' | 'requerida';
  intentosMax: string;
  responsables: readonly string[];
  // HU-M404.
  oculto: boolean;
  /** Solo al crear: después se activa con su botón. */
  activo: boolean;
  ruta: FormularioRuta;
}

export const RUTA_VACIA: FormularioRuta = {
  regla: 'seleccion',
  retos: [],
  sponsorId: '',
  lugarIds: [],
  tipos: [],
  minimo: '',
  enOrden: false,
};

export const VACIO: FormularioReto = {
  nombre: '',
  descripcion: '',
  enlaces: [],
  tipo: 'qr',
  modoQr: 'por_tiempo',
  rotacionSegundos: '30',
  usosLimite: '10',
  codigoCorto: false,
  puntos: '10',
  topeTotal: '100',
  vecesPorPersona: '1',
  lugarId: '',
  desde: '',
  hasta: '',
  sponsorId: '',
  grupoId: '',
  instruccionFoto: '',
  permiteGaleria: true,
  autorizacionUso: 'opcional',
  intentosMax: '3',
  responsables: [],
  oculto: false,
  activo: false,
  ruta: RUTA_VACIA,
};

export function toLocal(iso: string | null): string {
  return iso ? new Date(new Date(iso).getTime() - 4 * 3_600_000).toISOString().slice(0, 16) : '';
}
export function toIso(local: string): string | null {
  return local ? new Date(`${local}:00-04:00`).toISOString() : null;
}

function toFormularioRuta(config: ConfigRutaPanel | null): FormularioRuta {
  return config
    ? {
        regla: config.regla,
        retos: config.retos,
        sponsorId: config.filtro.sponsorId ?? '',
        lugarIds: config.filtro.lugarIds,
        tipos: config.filtro.tipos,
        minimo: config.minimo === null ? '' : String(config.minimo),
        enOrden: config.enOrden,
      }
    : RUTA_VACIA;
}

/** El formulario de una ruta como lo entiende la regla del dominio. */
export function toRutaConfigurada(f: FormularioRuta): RutaConfigurada {
  return {
    regla: f.regla,
    minimo: f.minimo === '' ? null : Number(f.minimo),
    enOrden: f.enOrden,
    filtro: { sponsorId: f.sponsorId || null, lugarIds: f.lugarIds, tipos: f.tipos },
    items: f.retos.map((r) => ({ ...r, obligatorio: f.regla !== 'seleccion' || r.obligatorio })),
  };
}

export function toRetoConCupo(r: RetoPanel): RetoConCupo {
  return { ...r, oculto: r.oculto ?? false };
}

/** *"Se cumple con estos 6 retos."*, para la lista. Vacío si no es una ruta. */
export function describeRutaPanel(reto: RetoPanel, retos: readonly RetoPanel[]): string {
  if (!reto.config) return '';
  const nombres = new Map(retos.map((r) => [r.id, r.nombre]));
  const regla = resolveRuta(
    toRutaConfigurada(toFormularioRuta(reto.config)),
    retos.map(toRetoConCupo),
    new Set(reto.grupoId ? [reto.grupoId] : []),
    { inactivos: true },
  );
  return describeRuta(regla, (id) => nombres.get(id) ?? null);
}

/** HU-M404 §4: los retos inactivos que se activan junto con la ruta. */
export function listSeActivanCon(reto: RetoPanel, retos: readonly RetoPanel[]): string[] {
  const ids = new Set(reto.config?.retos.map((r) => r.retoId));
  return retos.filter((r) => ids.has(r.id) && r.estado !== 'activo').map((r) => r.nombre);
}

export function toFormularioReto(reto: RetoPanel | null): FormularioReto {
  return reto
    ? {
        nombre: reto.nombre,
        descripcion: reto.descripcion ?? '',
        enlaces: (reto.enlaces ?? []).map((e) => ({
          url: e.url,
          etiqueta: e.etiqueta ?? '',
        })),
        tipo: reto.tipo === 'verificacion_ci' ? 'otorgado' : reto.tipo,
        modoQr: reto.modoQr,
        rotacionSegundos: String(reto.rotacionSegundos),
        usosLimite: String(reto.usosLimite ?? VACIO.usosLimite),
        codigoCorto: reto.codigoCorto ?? false,
        puntos: String(reto.puntos),
        topeTotal: String(reto.topeTotal),
        vecesPorPersona: String(reto.vecesPorPersona),
        lugarId: reto.lugarId ?? '',
        desde: toLocal(reto.disponibleDesde),
        hasta: toLocal(reto.disponibleHasta),
        sponsorId: reto.sponsorId ?? '',
        grupoId: reto.grupoId ?? '',
        instruccionFoto: reto.instruccionFoto ?? '',
        permiteGaleria: reto.permiteGaleria ?? true,
        autorizacionUso: reto.autorizacionUso ?? 'opcional',
        intentosMax: String(reto.intentosMax ?? 3),
        responsables: reto.responsables ?? [],
        oculto: reto.oculto ?? false,
        activo: reto.estado === 'activo',
        ruta: toFormularioRuta(reto.config ?? null),
      }
    : VACIO;
}

/** HU-M403: el código para escribir solo va con el QR *por tiempo*. */
export function hasCodigoCorto(f: Pick<FormularioReto, 'tipo' | 'modoQr'>): boolean {
  return hasQr(f) && f.modoQr === 'por_tiempo';
}

export function toDatosReto(f: FormularioReto) {
  return {
    nombre: f.nombre.trim(),
    descripcion: f.descripcion,
    enlaces: f.enlaces
      .filter((e) => e.url.trim().length > 0 || e.etiqueta.trim().length > 0)
      .map((e) => ({
        url: e.url.trim(),
        etiqueta: e.etiqueta.trim() || null,
      })),
    tipo: f.tipo,
    modoQr: f.modoQr,
    rotacionSegundos: Number(f.rotacionSegundos),
    usosLimite: f.modoQr === 'usos_limitados' ? Number(f.usosLimite) : null,
    codigoCorto: hasCodigoCorto(f) && f.codigoCorto,
    puntos: Number(f.puntos),
    topeTotal: Number(f.topeTotal),
    vecesPorPersona: Number(f.vecesPorPersona),
    lugarId: hasQr(f) ? f.lugarId || null : null,
    disponibleDesde: toIso(f.desde),
    disponibleHasta: toIso(f.hasta),
    sponsorId: f.sponsorId || null,
    grupoId: f.grupoId || null,
    ...(f.tipo === 'foto'
      ? {
          instruccionFoto: f.instruccionFoto.trim() || null,
          permiteGaleria: f.permiteGaleria,
          autorizacionUso: f.autorizacionUso,
          intentosMax: Number(f.intentosMax),
        }
      : {}),
    ...(hasResponsables(f.tipo) ? { responsables: f.responsables } : {}),
    oculto: f.tipo !== 'ruta' && f.oculto,
    config:
      f.tipo === 'ruta'
        ? {
            regla: f.ruta.regla,
            retos: f.ruta.retos.map((r) => ({
              retoId: r.retoId,
              // Sin mínimo hay que completarlos todos: marcar obligatorios no cambia nada.
              obligatorio: f.ruta.regla === 'seleccion' && f.ruta.minimo !== '' && r.obligatorio,
            })),
            filtro: {
              sponsorId: f.ruta.sponsorId || null,
              lugarIds: f.ruta.lugarIds,
              tipos: f.ruta.tipos,
            },
            minimo: f.ruta.regla === 'todos' || f.ruta.minimo === '' ? null : Number(f.ruta.minimo),
            enOrden: f.ruta.enOrden,
          }
        : null,
  };
}
export type DatosRetoPanel = ReturnType<typeof toDatosReto>;

/** HU-M116: `{ id, nombre }` de cada sponsor, para buscarlo en los nombres. */
export function toSponsorsPorNombre(sponsors: readonly FilaContenido[]) {
  return sponsors.map((s) => ({ id: s.id, nombre: String(s['nombre']) }));
}

/** Los retos sin sponsor cuyo nombre nombra a uno (el del carnet se configura en otra parte). */
export function findSinAsignar(
  retos: readonly RetoPanel[],
  sponsors: readonly FilaContenido[],
): readonly RetoSinAsignar[] {
  const porNombre = toSponsorsPorNombre(sponsors);
  return retos.flatMap((reto) => {
    if (reto.sponsorId || reto.tipo === 'verificacion_ci') return [];
    const sponsor = findSponsorEnNombre(reto.nombre, porNombre);
    return sponsor ? [{ reto, sponsor }] : [];
  });
}

function toVistaPrevia(
  datos: {
    nombre: string;
    descripcion: string | null;
    enlaces: RetoVistaPrevia['enlaces'];
    tipo: string;
    puntos: number;
    lugarId: string | null;
    instruccionFoto: string | null;
    desde: string | null;
    hasta: string | null;
    sponsorId: string | null;
    grupoId: string | null;
  },
  { lugares, sponsors, grupos }: ContextoRetos,
): RetoVistaPrevia {
  const lugar = lugares.find((l) => l.id === datos.lugarId);
  const sponsor = sponsors.find((s) => s.id === datos.sponsorId);
  const logo = sponsor?.['logoArchivoId'];
  const grupo = grupos.find((g) => g.id === datos.grupoId);
  return {
    nombre: datos.nombre,
    descripcion: datos.descripcion,
    enlaces: datos.enlaces,
    tipo: datos.tipo,
    puntos: datos.puntos,
    lugar: lugar ? String(lugar['nombre'] ?? '') : null,
    instruccionFoto: datos.instruccionFoto,
    desde: datos.desde,
    hasta: datos.hasta,
    sponsor: sponsor
      ? {
          nombre: String(sponsor['nombre'] ?? ''),
          logoUrl: typeof logo === 'string' ? getUrlArchivo(logo, '400') : null,
        }
      : null,
    grupo: grupo ? { nombre: grupo.nombre, color: grupo.color } : null,
  };
}

/**
 * El formulario tal como lo vería un asistente: con lo escrito, sin guardar (los enlaces sin URL no
 * salen).
 */
export function toVistaFormulario(f: FormularioReto, contexto: ContextoRetos): RetoVistaPrevia {
  return toVistaPrevia(
    {
      nombre: f.nombre,
      descripcion: f.descripcion.trim() || null,
      enlaces: f.enlaces
        .filter((e) => e.url.trim().startsWith('https://'))
        .map((e) => ({ url: e.url.trim(), etiqueta: e.etiqueta.trim() || null })),
      tipo: f.tipo,
      puntos: Number(f.puntos) || 0,
      lugarId: hasQr(f) ? f.lugarId || null : null,
      instruccionFoto: f.instruccionFoto.trim() || null,
      desde: toIso(f.desde),
      hasta: toIso(f.hasta),
      sponsorId: f.sponsorId || null,
      grupoId: f.grupoId || null,
    },
    contexto,
  );
}

/** El reto guardado, como sale en la app. */
export function toVistaReto(reto: RetoPanel, contexto: ContextoRetos): RetoVistaPrevia {
  return toVistaPrevia(
    {
      nombre: reto.nombre,
      descripcion: reto.descripcion,
      enlaces: reto.enlaces ?? [],
      tipo: reto.tipo,
      puntos: reto.puntos,
      lugarId: reto.lugarId,
      instruccionFoto: reto.instruccionFoto ?? null,
      desde: reto.disponibleDesde,
      hasta: reto.disponibleHasta,
      sponsorId: reto.sponsorId,
      grupoId: reto.grupoId,
    },
    contexto,
  );
}
