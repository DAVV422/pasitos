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
import { FranjaSuscripcionComponent } from '../plan/franja-suscripcion.component';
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

  /** Vuelve a contar lo usado del plan. Sin límites no pregunta: no hay nada que contar. */
  async refreshUso(): Promise<void> {
    const evento = this.evento();
    if (!evento?.limites || Object.values(evento.limites).every((l) => l === null)) return;
    const nuevo = await this.api.getEvento(evento.id).catch(() => null);
    if (nuevo && this.evento()?.id === nuevo.id) this.evento.set(nuevo);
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
 * Menú del evento según el rol, por momento (cada HU suma sus pantallas): lo que se arma antes, lo
 * que se usa con el evento en marcha y lo que se revisa al final. Un grupo sin ninguna opción para
 * el rol no aparece.
 */
const PREPARAR = 'Preparar';
const EN_VIVO = 'En vivo';
const CERRAR = 'Cerrar';

const MENU_EVENTO: readonly (ItemMenu & {
  accion: AccionEvento;
  /** HU-M516: con qué acción la abre Pasitos, si al equipo se le pide poder editar. */
  lecturaPasitos?: AccionEvento;
})[] = [
  { ruta: '', texto: 'Resumen', exacto: true, accion: 'evento.read' },
  {
    ruta: 'configuracion',
    texto: 'Configuración',
    grupo: PREPARAR,
    accion: 'evento.update',
    lecturaPasitos: 'evento.read',
  },
  { ruta: 'equipo', texto: 'Equipo', grupo: PREPARAR, accion: 'equipo.read' },
  {
    ruta: 'invitados',
    texto: 'Invitados',
    grupo: PREPARAR,
    accion: 'invitados.update',
    lecturaPasitos: 'invitados.read',
  },
  { ruta: 'qr-registro', texto: 'QR de registro', grupo: PREPARAR, accion: 'qr_registro.read' },
  { ruta: 'lugares', texto: 'Lugares', grupo: PREPARAR, accion: 'contenido.read' },
  // HU-414.
  { ruta: 'mapa', texto: 'Mapa', grupo: PREPARAR, accion: 'contenido.read' },
  { ruta: 'agenda', texto: 'Agenda', grupo: PREPARAR, accion: 'contenido.read' },
  // HU-M421.
  { ruta: 'personas', texto: 'Personas', grupo: PREPARAR, accion: 'contenido.read' },
  { ruta: 'sponsors', texto: 'Organizaciones', grupo: PREPARAR, accion: 'contenido.read' },
  { ruta: 'preguntas', texto: 'Preguntas', grupo: PREPARAR, accion: 'contenido.read' },
  { ruta: 'retos', texto: 'Retos', grupo: PREPARAR, accion: 'contenido.read' },
  { ruta: 'catalogo', texto: 'Catálogo', grupo: PREPARAR, accion: 'contenido.read' },
  { ruta: 'pantallas', texto: 'Pantallas', grupo: PREPARAR, accion: 'terminales.read' },
  { ruta: 'mesas', texto: 'Mesas', grupo: PREPARAR, accion: 'terminales.read' },
  { ruta: 'puerta', texto: 'Puerta', grupo: EN_VIVO, accion: 'puerta.use' },
  { ruta: 'alertas', texto: 'Alertas', grupo: EN_VIVO, accion: 'bitacora.read' },
  // HU-323: aparece si a la persona le toca revisar (lo dice el servidor).
  { ruta: 'fotos/revisar', texto: 'Fotos por revisar', grupo: EN_VIVO, accion: 'evento.read' },
  // HU-415: D y C, y los responsables de algún reto otorgado (`miDaRetos`).
  { ruta: 'dar-retos', texto: 'Dar un reto', grupo: EN_VIVO, accion: 'evento.read' },
  { ruta: 'carnets', texto: 'Verificar carnet', grupo: EN_VIVO, accion: 'ci.verify' },
  { ruta: 'mis-pantallas', texto: 'Mis pantallas', grupo: EN_VIVO, accion: 'pantallas.control' },
  { ruta: 'ajustes', texto: 'Ajustes', grupo: EN_VIVO, accion: 'puntos.ajustar' },
  // HU-401: solo para el dueño.
  { ruta: 'cierre', texto: 'Cerrar el evento', grupo: CERRAR, accion: 'evento.close' },
  // HU-402: con el evento cerrado.
  { ruta: 'reporte', texto: 'Reporte', grupo: CERRAR, accion: 'reporte.read' },
  // HU-324: todas las fotos, para quien revisa.
  { ruta: 'fotos', texto: 'Fotos', grupo: CERRAR, exacto: true, accion: 'evento.read' },
  { ruta: 'bitacora', texto: 'Bitácora', grupo: CERRAR, accion: 'bitacora.read' },
];

/** El grupo que toca según el estado del evento: el que el menú muestra abierto. */
function getMomento(estado: string | undefined): string {
  if (estado === 'cerrado') return CERRAR;
  return estado === 'en_curso' || estado === 'pausado' ? EN_VIVO : PREPARAR;
}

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
  imports: [AvisoComponent, FranjaSuscripcionComponent, LayoutComponent, RouterOutlet],
  template: `
    <pnl-layout
      [contexto]="actual.evento()?.nombre ?? 'Evento'"
      [volver]="esPasitos() ? null : { ruta: '/eventos', texto: 'Mis eventos' }"
      [menu]="menu()"
      [grupoActual]="momento()"
    >
      @if (esPasitos()) {
        <!-- HU-M516: fija arriba, para no confundirlo con un evento propio. -->
        <div class="pnl-franja-pasitos" role="status" data-testid="franja-pasitos">
          <span>Estás viendo este evento como Pasitos · Solo lectura</span>
          <a class="underline" [href]="'/plataforma/eventos/' + actual.evento()?.id">Salir</a>
        </div>
      }
      @if (actual.evento()?.estado === 'cerrado') {
        <!-- HU-401 §5.1: el resto del panel queda en solo lectura. -->
        <px-aviso variante="info" data-testid="evento-cerrado"
          >El evento está cerrado: se puede consultar, pero ya no cambia.</px-aviso
        >
      }
      @if (actual.evento(); as evento) {
        @if (evento.suscripcion; as franja) {
          <adm-franja-suscripcion
            [franja]="franja"
            [organizacionId]="evento.organizacionId"
            [esDueno]="evento.miRol === 'dueno'"
          />
        }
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
      // HU-M516: Pasitos mira sin canal en vivo; el Resumen se actualiza solo cada minuto.
      if (evento?.miRol === 'pasitos') return;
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

  protected readonly esPasitos = computed(() => this.actual.evento()?.miRol === 'pasitos');
  protected readonly momento = computed(() => getMomento(this.actual.evento()?.estado));

  protected readonly menu = computed(() => {
    const evento = this.actual.evento();
    if (!evento) {
      return [];
    }
    const cerrado = evento.estado === 'cerrado';
    const pasitos = evento.miRol === 'pasitos';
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
        canDo(evento.miRol, (pasitos ? item.lecturaPasitos : undefined) ?? item.accion) &&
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
