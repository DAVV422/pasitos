import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, type OnInit, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  ASISTENTES_CONTACTO,
  ESTADOS_SOLICITUD,
  TIPOS_COMUNIDAD,
  type EstadoSolicitud,
} from '@pasitos/dominio/esquemas';
import { FiltrosComponent, valorDe } from '@pasitos/panel';
import {
  AvisoComponent,
  BotonDirective,
  ChipComponent,
  EncabezadoPaginaComponent,
  EstadoComponent,
  type VarianteChip,
} from '@pasitos/ui';
import { ErrorApi } from '@pasitos/web-core';
import { PlataformaApi, type AprobacionesMes, type SolicitudFila } from './plataforma-api.service';

export const VARIANTES_SOLICITUD: Readonly<Record<EstadoSolicitud, VarianteChip>> = {
  pendiente: 'rosa',
  en_espera: 'turquesa',
  aprobada: 'ok',
  rechazada: 'atenuado',
};

const MES = new Intl.DateTimeFormat('es-BO', { timeZone: 'America/La_Paz', month: 'long' });

/** *"8 aprobadas en enero"* o, con un máximo, *"8 de 20 aprobadas en enero"* (HU-M515 §3.1). */
export function getTextoMes({ aprobadas, maximo }: AprobacionesMes, hoy = new Date()): string {
  const cuantas = maximo === null ? String(aprobadas) : `${String(aprobadas)} de ${String(maximo)}`;
  const aprobada = aprobadas === 1 && maximo === null ? 'aprobada' : 'aprobadas';
  return `${cuantas} ${aprobada} en ${MES.format(hoy)}`;
}

export const isMesLleno = ({ aprobadas, maximo }: AprobacionesMes) =>
  maximo !== null && aprobadas >= maximo;

/** La bandeja del plan Comunidad (HU-M515 §2): las que faltan atender primero. */
@Component({
  selector: 'plt-solicitudes-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AvisoComponent,
    BotonDirective,
    ChipComponent,
    DatePipe,
    EncabezadoPaginaComponent,
    EstadoComponent,
    FiltrosComponent,
    RouterLink,
  ],
  template: `
    <px-encabezado-pagina
      titulo="Solicitudes"
      descripcion="Las comunidades que piden el plan Comunidad desde el sitio. No llegan por correo: se revisan acá."
    />
    @if (mes(); as m) {
      <p class="font-bold" data-testid="mes">{{ textoMes(m) }}</p>
      @if (mesLleno(m)) {
        <px-aviso variante="advertencia">
          Se llegó al máximo del mes. Es un aviso: se puede aprobar igual.
        </px-aviso>
      }
    }
    <pnl-filtros>
      <select class="px-control sm:w-56" aria-label="Estado" (change)="setEstado(valorDe($event))">
        <option value="">Todas</option>
        @for (e of estados; track e[0]) {
          <option [value]="e[0]">{{ e[1] }}</option>
        }
      </select>
    </pnl-filtros>
    @switch (estado()) {
      @case ('cargando') {
        <px-estado tipo="cargando" />
      }
      @case ('error') {
        <px-estado tipo="error" titulo="No pudimos cargar las solicitudes" [traceId]="traceId()">
          <button type="button" pxBoton="secundario" (click)="load()">Reintentar</button>
        </px-estado>
      }
      @default {
        <ul class="flex flex-col gap-2" data-testid="solicitudes">
          @for (s of items(); track s.id) {
            <li>
              <a
                [routerLink]="['/solicitudes', s.id]"
                class="border-line bg-surface flex flex-wrap items-center justify-between gap-2 rounded-xl border p-4"
              >
                <span class="flex flex-col">
                  <span [class.font-bold]="s.estado === 'pendiente'">{{ s.nombre }}</span>
                  <span class="text-muted text-secundario">
                    {{ s.responsable ?? 'Datos borrados' }} · {{ tipos[s.tipo] }} ·
                    {{ asistentes[s.asistentesAprox] }}
                  </span>
                </span>
                <span class="flex flex-wrap items-center gap-2">
                  <span class="text-muted text-secundario">{{
                    s.createdAt | date: 'dd/MM/yyyy HH:mm'
                  }}</span>
                  @if (s.posibleDuplicada) {
                    <px-chip variante="violeta">Posible duplicada</px-chip>
                  }
                  @if (s.invitacion === 'vencida') {
                    <px-chip variante="peligro">Invitación vencida</px-chip>
                  }
                  <px-chip [variante]="variantes[s.estado]">{{ nombres[s.estado] }}</px-chip>
                </span>
              </a>
            </li>
          } @empty {
            <li>
              <px-estado tipo="vacio" titulo="No hay solicitudes">
                Llegan desde la página Comunidad del sitio.
              </px-estado>
            </li>
          }
        </ul>
        @if (cursor()) {
          <button type="button" pxBoton="secundario" (click)="load(true)">Cargar más</button>
        }
      }
    }
  `,
})
export class SolicitudesPage implements OnInit {
  private readonly api = inject(PlataformaApi);

  protected readonly valorDe = valorDe;
  protected readonly estados = Object.entries(ESTADOS_SOLICITUD);
  protected readonly nombres = ESTADOS_SOLICITUD;
  protected readonly variantes = VARIANTES_SOLICITUD;
  protected readonly tipos = TIPOS_COMUNIDAD;
  protected readonly asistentes = ASISTENTES_CONTACTO;
  protected readonly textoMes = getTextoMes;
  protected readonly mesLleno = isMesLleno;
  protected readonly estado = signal<'cargando' | 'error' | 'listo'>('cargando');
  protected readonly traceId = signal<string | null>(null);
  protected readonly items = signal<readonly SolicitudFila[]>([]);
  protected readonly cursor = signal<string | null>(null);
  protected readonly mes = signal<AprobacionesMes | null>(null);
  private filtro: string | null = null;

  ngOnInit(): void {
    void this.load();
  }

  protected async setEstado(valor: string): Promise<void> {
    this.filtro = valor || null;
    await this.load();
  }

  protected async load(mas = false): Promise<void> {
    if (!mas) this.estado.set('cargando');
    try {
      const pagina = await this.api.listSolicitudes({
        estado: this.filtro,
        cursor: mas ? this.cursor() : null,
      });
      this.items.set(mas ? [...this.items(), ...pagina.items] : pagina.items);
      this.cursor.set(pagina.pagination.nextCursor);
      this.mes.set(pagina.mes);
      this.estado.set('listo');
    } catch (error) {
      this.traceId.set(error instanceof ErrorApi ? error.traceId : null);
      this.estado.set('error');
    }
  }
}
