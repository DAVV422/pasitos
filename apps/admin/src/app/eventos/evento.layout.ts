import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  Injectable,
  signal,
} from '@angular/core';
import { Router, RouterOutlet, type CanActivateFn } from '@angular/router';
import { canDo, type AccionEvento } from '@pasitos/dominio';
import { ContextoEventoService, LayoutComponent, type ItemMenu } from '@pasitos/panel';
import { AvisoComponent } from '@pasitos/ui';
import { AlertasAbiertasService } from './alertas-api.service';
import { FotosPendientesService } from './fotos-api.service';
import { EventosApi, type EventoDetalle } from './eventos-api.service';

/** El evento abierto en el panel. Fija el rol en `ContextoEventoService` (HU-204 §5). */
@Injectable({ providedIn: 'root' })
export class EventoActualService {
  private readonly api = inject(EventosApi);
  private readonly contexto = inject(ContextoEventoService);
  readonly evento = signal<EventoDetalle | null>(null);

  async load(id: string): Promise<EventoDetalle> {
    const evento = await this.api.getEvento(id);
    this.set(evento);
    return evento;
  }

  set(evento: EventoDetalle): void {
    this.evento.set(evento);
    this.contexto.set(evento.id, evento.miRol);
  }
}

/** Carga el evento antes de sus pantallas; sin rol en él, el API responde 404 y vuelve a la lista. */
export const eventoGuard: CanActivateFn = async (ruta) => {
  const id = ruta.paramMap.get('id') ?? '';
  try {
    await inject(EventoActualService).load(id);
    return true;
  } catch {
    return false;
  }
};

/**
 * HU-M115: el financiador limitado a un sponsor no ve Resumen en vivo; entra directo a su reporte
 * (si el evento ya cerró) o al aviso de espera en `/eventos/:id/reporte`.
 */
export const resumenSponsorGuard: CanActivateFn = () => {
  const evento = inject(EventoActualService).evento();
  if (!evento?.miSponsorAlcance) return true;
  const router = inject(Router);
  return evento.estado === 'cerrado'
    ? router.createUrlTree(['/eventos', evento.id, 'reporte', 'sponsor', evento.miSponsorAlcance])
    : router.createUrlTree(['/eventos', evento.id, 'reporte']);
};

/** Lo que se usa de pie el día del evento: arriba del menú en el celular (UI/UX §6.1). */
const RAPIDOS: ReadonlySet<string> = new Set([
  'puerta',
  'alertas',
  'fotos/revisar',
  'dar-retos',
  'carnets',
  'mis-pantallas',
]);

/**
 * Menú del evento según el rol, en grupos (Fase 2 de UI): cada HU suma sus pantallas.
 * Un grupo sin ninguna opción para el rol no aparece.
 */
const MENU_EVENTO: readonly (ItemMenu & { accion: AccionEvento })[] = [
  { ruta: '', texto: 'Resumen', grupo: 'Evento', exacto: true, accion: 'evento.read' },
  { ruta: 'configuracion', texto: 'Configuración', grupo: 'Evento', accion: 'evento.update' },
  { ruta: 'bitacora', texto: 'Bitácora', grupo: 'Evento', accion: 'bitacora.read' },
  { ruta: 'alertas', texto: 'Alertas', grupo: 'Evento', accion: 'bitacora.read' },
  // HU-401: al final del grupo, solo para el dueño.
  { ruta: 'cierre', texto: 'Cerrar el evento', grupo: 'Evento', accion: 'evento.close' },
  // HU-402: con el evento cerrado.
  { ruta: 'reporte', texto: 'Reporte', grupo: 'Evento', accion: 'reporte.read' },
  { ruta: 'lugares', texto: 'Lugares', grupo: 'Contenido', accion: 'contenido.read' },
  // HU-414.
  { ruta: 'mapa', texto: 'Mapa', grupo: 'Contenido', accion: 'contenido.read' },
  { ruta: 'agenda', texto: 'Agenda', grupo: 'Contenido', accion: 'contenido.read' },
  { ruta: 'sponsors', texto: 'Sponsors', grupo: 'Contenido', accion: 'contenido.read' },
  { ruta: 'preguntas', texto: 'Preguntas', grupo: 'Contenido', accion: 'contenido.read' },
  { ruta: 'retos', texto: 'Retos', grupo: 'Juego', accion: 'contenido.read' },
  // HU-323: aparece si a la persona le toca revisar (lo dice el servidor).
  { ruta: 'fotos/revisar', texto: 'Fotos por revisar', grupo: 'Juego', accion: 'evento.read' },
  // HU-324: todas las fotos, para quien revisa.
  { ruta: 'fotos', texto: 'Fotos', grupo: 'Juego', exacto: true, accion: 'evento.read' },
  { ruta: 'catalogo', texto: 'Catálogo', grupo: 'Juego', accion: 'contenido.read' },
  { ruta: 'ajustes', texto: 'Ajustes', grupo: 'Juego', accion: 'puntos.ajustar' },
  // HU-415: D y C, y los responsables de algún reto otorgado (`miDaRetos`).
  { ruta: 'dar-retos', texto: 'Dar un reto', grupo: 'Juego', accion: 'evento.read' },
  { ruta: 'pantallas', texto: 'Pantallas', grupo: 'Dispositivos', accion: 'terminales.read' },
  { ruta: 'mesas', texto: 'Mesas', grupo: 'Dispositivos', accion: 'terminales.read' },
  {
    ruta: 'mis-pantallas',
    texto: 'Mis pantallas',
    grupo: 'Dispositivos',
    accion: 'pantallas.control',
  },
  { ruta: 'puerta', texto: 'Puerta', grupo: 'Personas', accion: 'puerta.use' },
  { ruta: 'invitados', texto: 'Invitados', grupo: 'Personas', accion: 'invitados.update' },
  { ruta: 'qr-registro', texto: 'QR de registro', grupo: 'Personas', accion: 'qr_registro.read' },
  { ruta: 'carnets', texto: 'Verificar carnet', grupo: 'Personas', accion: 'ci.verify' },
  { ruta: 'equipo', texto: 'Equipo', grupo: 'Personas', accion: 'equipo.read' },
];

/** Lo que solo existe con el evento cerrado. */
const SOLO_CON_EVENTO_CERRADO: ReadonlySet<string> = new Set(['reporte']);

/** Lo que solo sirve con el evento abierto: con el evento cerrado, sale del menú. */
const SOLO_CON_EVENTO_ABIERTO: ReadonlySet<string> = new Set([
  'cierre',
  'puerta',
  'ajustes',
  'dar-retos',
  'fotos/revisar',
  'mis-pantallas',
  'carnets',
  'qr-registro',
]);

@Component({
  selector: 'adm-evento-layout',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AvisoComponent, LayoutComponent, RouterOutlet],
  template: `
    <pnl-layout
      [contexto]="actual.evento()?.nombre ?? 'Evento'"
      [volver]="{ ruta: '/eventos', texto: 'Mis eventos' }"
      [menu]="menu()"
    >
      @if (actual.evento()?.estado === 'cerrado') {
        <!-- HU-401 §5.1: el resto del panel queda en solo lectura. -->
        <px-aviso variante="info" data-testid="evento-cerrado"
          >El evento está cerrado: se puede consultar, pero ya no cambia.</px-aviso
        >
      }
      <router-outlet />
    </pnl-layout>
  `,
})
export class EventoLayout {
  protected readonly actual = inject(EventoActualService);
  private readonly alertas = inject(AlertasAbiertasService);
  private readonly fotos = inject(FotosPendientesService);
  private readonly destroy = inject(DestroyRef);

  constructor() {
    // HU-318: el contador de alertas y el aviso al llegar una, para dueño y coorganizador.
    effect(() => {
      const evento = this.actual.evento();
      if (evento && canDo(evento.miRol, 'bitacora.read'))
        this.alertas.watch(evento.id, this.destroy);
      // HU-M209: el operador de stand se entera de un reto agotado de su lugar.
      else if (evento?.miRol === 'operador_stand')
        this.alertas.watch(evento.id, this.destroy, false);
      // HU-323: las fotos por revisar, para quien revisa (D, C o responsable de un reto).
      // HU-M115: un financiador limitado a un sponsor no accede a fotos ni alertas.
      if (evento && !evento.miSponsorAlcance) this.fotos.watch(evento.id, this.destroy);
    });
  }

  protected readonly menu = computed(() => {
    const evento = this.actual.evento();
    if (!evento) {
      return [];
    }
    const cerrado = evento.estado === 'cerrado';
    // HU-M115: financiador limitado a un sponsor ve solo Información y su Reporte.
    if (evento.miSponsorAlcance) {
      return [
        { texto: 'Información', ruta: `/eventos/${evento.id}/sponsors`, grupo: 'Evento' },
        {
          texto: 'Reporte',
          ruta: cerrado
            ? `/eventos/${evento.id}/reporte/sponsor/${evento.miSponsorAlcance}`
            : `/eventos/${evento.id}/reporte`,
          grupo: 'Evento',
        },
      ];
    }
    const abiertas = this.alertas.abiertas();
    const fotos = this.fotos.pendientes();
    return MENU_EVENTO.filter(
      (item) =>
        canDo(evento.miRol, item.accion) &&
        // Cerrado, lo que solo sirve para operar el día del evento ya no aparece (HU-401 §5.1).
        !(cerrado && SOLO_CON_EVENTO_ABIERTO.has(item.ruta)) &&
        !(!cerrado && SOLO_CON_EVENTO_CERRADO.has(item.ruta)) &&
        (!item.ruta.startsWith('fotos') || fotos?.puedeRevisar === true) &&
        (item.ruta !== 'dar-retos' || evento.miDaRetos === true),
    ).map((item): ItemMenu => ({
      texto: item.texto,
      ruta: `/eventos/${evento.id}${item.ruta ? `/${item.ruta}` : ''}`,
      ...(item.grupo ? { grupo: item.grupo } : {}),
      ...(item.exacto ? { exacto: true } : {}),
      ...(!cerrado && RAPIDOS.has(item.ruta) ? { rapido: true } : {}),
      ...(item.ruta === 'alertas' && abiertas > 0 ? { contador: abiertas } : {}),
      ...(item.ruta === 'fotos/revisar' && (fotos?.total ?? 0) > 0
        ? { contador: fotos?.total ?? 0 }
        : {}),
    }));
  });
}
