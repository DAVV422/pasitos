import {
  describeHorarioPremio,
  describePideRequisito,
  describeRequisito,
  getRequisitoPendiente,
  toRequisitoPremio,
  type TipoRequisito,
} from '@pasitos/dominio';
import { getUrlArchivo } from '@pasitos/panel';
import type { PremioTarjeta } from '@pasitos/ui';
import type { FilaContenido, PremioPanel, RetoPanel } from './eventos-api.service';
import type { GrupoPanel } from './grupos-api.service';

/** Las reglas de vista del catálogo (T-M309): funciones puras, sin Angular ni API. */

export interface FormularioPremio {
  nombre: string;
  descripcion: string;
  imagenArchivoId: string | null;
  puntos: string;
  stockTotal: string;
  maxPorPersona: string;
  grupoId: string;
  /** T-M105: vacío = del organizador. */
  sponsorId: string;
  /** HU-M117: qué pide para canjearlo. */
  requisito: TipoRequisito;
  retosRequeridos: readonly string[];
  requiereCi: boolean;
  /** HU-413: `AAAA-MM-DDTHH:mm` en hora de Bolivia, o vacío. */
  desde: string;
  hasta: string;
}

/** `2026-11-21T19:00:00Z` → `2026-11-21T15:00` (hora de Bolivia, como el resto del panel). */
export function toLocal(iso: string | null): string {
  return iso ? new Date(new Date(iso).getTime() - 4 * 3_600_000).toISOString().slice(0, 16) : '';
}
export function toIso(local: string): string | null {
  return local ? new Date(`${local}:00-04:00`).toISOString() : null;
}

export const VACIO: FormularioPremio = {
  nombre: '',
  descripcion: '',
  imagenArchivoId: null,
  puntos: '100',
  stockTotal: '20',
  maxPorPersona: '',
  grupoId: '',
  sponsorId: '',
  requisito: 'ninguno',
  retosRequeridos: [],
  requiereCi: false,
  desde: '',
  hasta: '',
};

export const CAMPOS = [
  'nombre',
  'descripcion',
  'puntos',
  'stockTotal',
  'maxPorPersona',
  'grupoId',
  'sponsorId',
  'requisito',
  'retosRequeridos',
  'disponibleDesde',
  'disponibleHasta',
] as const;

/** Lo que el formulario y la lista necesitan para nombrar grupos, sponsors y retos. */
export interface ContextoCatalogo {
  readonly grupos: readonly GrupoPanel[];
  readonly sponsors: readonly FilaContenido[];
  readonly retos: readonly RetoPanel[];
}

export function getNombreGrupo(grupos: readonly GrupoPanel[], id: string | null): string | null {
  return id ? (grupos.find((g) => g.id === id)?.nombre ?? null) : null;
}

export function getNombreSponsor(
  sponsors: readonly FilaContenido[],
  id: string | null,
): string | null {
  const sponsor = id ? sponsors.find((s) => s.id === id) : undefined;
  return sponsor ? String(sponsor['nombre']) : null;
}

export function toFormulario(premio: PremioPanel | null): FormularioPremio {
  return premio
    ? {
        nombre: premio.nombre,
        descripcion: premio.descripcion ?? '',
        imagenArchivoId: premio.imagenArchivoId,
        puntos: String(premio.puntos),
        stockTotal: String(premio.stockTotal),
        maxPorPersona: premio.maxPorPersona === null ? '' : String(premio.maxPorPersona),
        grupoId: premio.grupoId ?? '',
        sponsorId: premio.sponsorId ?? '',
        requisito: premio.requisito ?? 'ninguno',
        retosRequeridos: premio.retosRequeridos ?? [],
        requiereCi: premio.requiereCi,
        desde: toLocal(premio.disponibleDesde),
        hasta: toLocal(premio.disponibleHasta),
      }
    : VACIO;
}

export function toDatosPremio(f: FormularioPremio) {
  return {
    nombre: f.nombre.trim(),
    descripcion: f.descripcion,
    imagenArchivoId: f.imagenArchivoId,
    puntos: Number(f.puntos),
    stockTotal: Number(f.stockTotal),
    maxPorPersona: f.maxPorPersona.trim() === '' ? null : Number(f.maxPorPersona),
    grupoId: f.grupoId || null,
    sponsorId: f.sponsorId || null,
    requisito: f.requisito,
    retosRequeridos: f.requisito === 'retos' ? f.retosRequeridos : [],
    requiereCi: f.requiereCi,
    disponibleDesde: toIso(f.desde),
    disponibleHasta: toIso(f.hasta),
  };
}
export type DatosPremioPanel = ReturnType<typeof toDatosPremio>;

/** HU-M117: lo que conviene saber de los retos elegidos (no impide guardar). */
export function getAvisosRequisito(
  f: FormularioPremio,
  { retos, grupos }: ContextoCatalogo,
): readonly string[] {
  if (f.requisito !== 'retos') return [];
  const elegidos = retos.filter((r) => f.retosRequeridos.includes(r.id));
  const avisos: string[] = [];
  for (const reto of elegidos) {
    if (reto.grupoId && reto.grupoId !== (f.grupoId || null)) {
      avisos.push(
        `Solo las personas del grupo ${getNombreGrupo(grupos, reto.grupoId) ?? 'del reto'} pueden cumplir «${reto.nombre}»: el resto no va a poder canjear este premio.`,
      );
    }
  }
  if (elegidos.some((r) => r.tipo === 'foto')) {
    avisos.push('El reto se cumple cuando se aprueba la foto: puede tardar.');
  }
  return avisos;
}

/** HU-M117: el chip de lo que pide, para alguien que todavía no lo cumplió. */
export function describePideFormulario(
  f: FormularioPremio,
  { retos, sponsors }: ContextoCatalogo,
): string | null {
  const sponsorId = f.sponsorId || null;
  const pendiente = getRequisitoPendiente(
    toRequisitoPremio(f.requisito, sponsorId, f.retosRequeridos),
    new Set(),
    retos,
  );
  return pendiente
    ? describeRequisito(pendiente, { sponsor: getNombreSponsor(sponsors, sponsorId), chip: true })
    : null;
}

/** El premio del formulario tal como sale en *Canjear*, ahora, sin guardar. */
export function toVistaPremio(
  f: FormularioPremio,
  contexto: ContextoCatalogo,
  zonaHoraria: string,
): PremioTarjeta {
  const grupo = contexto.grupos.find((g) => g.id === f.grupoId) ?? null;
  const max = Number(f.maxPorPersona);
  return {
    nombre: f.nombre.trim() || 'Sin nombre todavía',
    imagenUrl: f.imagenArchivoId ? getUrlArchivo(f.imagenArchivoId) : null,
    puntos: Number(f.puntos) || 0,
    sponsor: getNombreSponsor(contexto.sponsors, f.sponsorId || null),
    falta: 0,
    pideReto: describePideFormulario(f, contexto),
    grupo: grupo ? { nombre: grupo.nombre, color: grupo.color } : null,
    horario: describeHorarioPremio(
      { disponibleDesde: toIso(f.desde), disponibleHasta: toIso(f.hasta) },
      new Date(),
      zonaHoraria,
    ),
    agotado: false,
    pocos: false,
    maxPorPersona: f.maxPorPersona.trim() !== '' && max > 0 ? max : null,
    requiereCi: f.requiereCi,
  };
}

/** HU-M117: *"Pide un reto de Marca Tres"* o *"Pide: Selfie en el stand"*, bajo el nombre. */
export function describePidePremio(
  premio: PremioPanel,
  { retos, sponsors }: Pick<ContextoCatalogo, 'retos' | 'sponsors'>,
): string | null {
  const requisito = toRequisitoPremio(
    premio.requisito ?? 'ninguno',
    premio.sponsorId,
    premio.retosRequeridos ?? [],
  );
  return describePideRequisito(requisito, {
    sponsor: getNombreSponsor(sponsors, premio.sponsorId),
    retos: new Map(retos.map((r) => [r.id, r.nombre])),
  });
}

/** HU-M210: hay algo que descargar si alguien lo canjeó o si el premio pide un reto. */
export function hasListaSorteo(premio: PremioPanel): boolean {
  return premio.stockEntregado > 0 || (premio.requisito ?? 'ninguno') !== 'ninguno';
}

/** HU-413: *"Desde el 21/11 15:00"*, *"Hasta las 18:00"* o *"De 15:00 a 18:00 · 21/11"*. */
export function describeHorarioCanje(premio: PremioPanel, zonaHoraria: string): string {
  const formato = (iso: string, opciones: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat('es-BO', {
      timeZone: zonaHoraria,
      hourCycle: 'h23',
      ...opciones,
    }).format(new Date(iso));
  const hora = { hour: '2-digit', minute: '2-digit' } as const;
  const dia = { day: '2-digit', month: '2-digit' } as const;
  const { disponibleDesde: desde, disponibleHasta: hasta } = premio;
  if (desde && hasta) {
    return `Se canjea de ${formato(desde, hora)} a ${formato(hasta, hora)} · ${formato(desde, dia)}`;
  }
  if (desde) return `Se canjea desde el ${formato(desde, { ...dia, ...hora })}`;
  return hasta ? `Se canjea hasta el ${formato(hasta, { ...dia, ...hora })}` : '';
}
