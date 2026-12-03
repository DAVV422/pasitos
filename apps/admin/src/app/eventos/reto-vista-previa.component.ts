import { ChangeDetectionStrategy, Component, computed, input, signal } from '@angular/core';
import { getComoSeCompleta, type EnlaceReto } from '@pasitos/dominio';
import { PestanasComponent } from '@pasitos/panel';
import {
  ChipComponent,
  getIconoTipoReto,
  IconoComponent,
  RetoDescripcionComponent,
  type VarianteChip,
} from '@pasitos/ui';

/** Un reto tal como lo vería un asistente: sale del formulario (sin guardar) o de la lista. */
export interface RetoVistaPrevia {
  readonly nombre: string;
  readonly descripcion: string | null;
  readonly enlaces: readonly EnlaceReto[];
  readonly tipo: string;
  readonly puntos: number;
  /** El nombre del lugar. */
  readonly lugar: string | null;
  readonly instruccionFoto: string | null;
  readonly desde: string | null;
  readonly hasta: string | null;
  readonly sponsor: { readonly nombre: string; readonly logoUrl: string | null } | null;
  readonly grupo: { readonly nombre: string; readonly color: string } | null;
}

function formatHora(fecha: string, zona: string): string {
  return new Intl.DateTimeFormat('es-BO', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: zona,
  }).format(new Date(fecha));
}

function formatDiaYHora(fecha: string, zona: string): string {
  const dia = new Intl.DateTimeFormat('es-BO', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: zona,
  }).format(new Date(fecha));
  return `${dia} a las ${formatHora(fecha, zona)}`;
}

/**
 * *Ver como asistente* (mejora de UI, 03/12): el reto en un celular, en la lista de *Retos* y al
 * abrirlo. La descripción y los enlaces son el mismo componente que usa la app
 * (`px-reto-descripcion`); la tarjeta copia la de la app en su estado *disponible*
 * (`apps/app/src/app/retos/reto-tarjeta.component.ts`): si cambia allá, cambia aquí.
 */
@Component({
  selector: 'adm-reto-vista-previa',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ChipComponent, IconoComponent, PestanasComponent, RetoDescripcionComponent],
  template: `
    @let r = reto();
    <pnl-pestanas etiqueta="Pantalla de la app" [pestanas]="pestanas" [(activa)]="pantallaActiva">
      @let pantalla = pantallaActiva();
      <div class="flex justify-center pt-3">
        <div
          class="border-line-strong bg-bg flex w-[340px] max-w-full flex-col gap-4 rounded-[28px] border-4 px-5 pt-6 pb-8"
          [attr.data-testid]="'vista-previa-' + pantalla"
        >
          @if (pantalla === 'lista') {
            <h2 class="text-muted text-sm font-bold uppercase">Por hacer</h2>
          } @else {
            <span class="text-muted inline-flex min-h-11 items-center gap-1 font-semibold">
              <px-icono nombre="back" [tamano]="18" />Retos
            </span>
          }
          <article class="border-line bg-surface flex flex-col gap-2 rounded-xl border p-4">
            <div class="flex items-start justify-between gap-3">
              <h3 class="text-lg leading-snug font-bold">
                @if (pantalla === 'lista' && r.sponsor; as sponsor) {
                  <span class="text-muted mb-0.5 flex items-center gap-2 text-sm font-semibold">
                    @if (sponsor.logoUrl) {
                      <img
                        class="h-6 w-6 shrink-0 rounded object-contain"
                        [src]="sponsor.logoUrl"
                        alt=""
                        width="24"
                        height="24"
                      />
                    }
                    {{ sponsor.nombre }}
                  </span>
                }
                @if (pantalla === 'lista') {
                  <span class="hover:underline">{{ nombre() }}</span>
                } @else {
                  {{ nombre() }}
                }
              </h3>
              <span class="flex shrink-0 gap-1">
                @if (r.grupo; as grupo) {
                  <px-chip [variante]="$any(grupo.color)">{{ grupo.nombre }}</px-chip>
                }
                <px-chip [variante]="varianteChip">+{{ r.puntos }}</px-chip>
              </span>
            </div>
            @if (pantalla === 'lista' && r.descripcion) {
              <p class="line-clamp-2 break-words" data-testid="descripcion-tarjeta">
                {{ r.descripcion }}
              </p>
            }
            <p class="text-muted flex items-center gap-2 text-sm">
              <px-icono [nombre]="icono()" [tamano]="16" />{{ como() }}
            </p>
            @if (r.tipo === 'foto') {
              <span
                class="bg-pts-bg text-points mt-1 inline-flex min-h-11 items-center gap-1.5 self-start rounded-lg px-3.5 text-sm font-bold"
              >
                <px-icono nombre="image" [tamano]="18" />Sacar foto
              </span>
            }
            @if (r.tipo === 'qr') {
              <span
                class="bg-pts-bg text-points mt-1 inline-flex min-h-11 items-center gap-1.5 self-start rounded-lg px-3.5 text-sm font-bold"
              >
                <px-icono nombre="scan" [tamano]="18" />Escanear
              </span>
            }
          </article>
          @if (pantalla === 'detalle') {
            <px-reto-descripcion [descripcion]="r.descripcion" [enlaces]="r.enlaces" />
            <dl class="border-line bg-surface flex flex-col gap-3 rounded-xl border p-4">
              <div>
                <dt class="text-muted text-sm font-bold uppercase">Cómo se completa</dt>
                <dd>{{ como() }}</dd>
              </div>
              @if (r.lugar) {
                <div>
                  <dt class="text-muted text-sm font-bold uppercase">Dónde</dt>
                  <dd>
                    {{ r.lugar }} ·
                    <span class="text-points font-semibold underline">Ver en el mapa</span>
                  </dd>
                </div>
              }
              @if (horario(); as h) {
                <div>
                  <dt class="text-muted text-sm font-bold uppercase">Cuándo</dt>
                  <dd>{{ h }}</dd>
                </div>
              }
              @if (r.sponsor; as s) {
                <div>
                  <dt class="text-muted text-sm font-bold uppercase">Sponsor</dt>
                  <dd>
                    <span class="font-semibold underline">{{ s.nombre }}</span>
                  </dd>
                </div>
              }
            </dl>
          }
        </div>
      </div>
    </pnl-pestanas>
  `,
})
export class RetoVistaPreviaComponent {
  readonly reto = input.required<RetoVistaPrevia>();
  readonly zona = input('America/La_Paz');

  protected readonly pestanas: readonly { clave: 'detalle' | 'lista'; texto: string }[] = [
    { clave: 'detalle', texto: 'Al tocarlo' },
    { clave: 'lista', texto: 'En la lista' },
  ];
  /** Primero el detalle: es donde se lee la descripción. */
  protected readonly pantallaActiva = signal<'detalle' | 'lista'>('detalle');
  protected readonly varianteChip: VarianteChip = 'puntos';
  protected readonly nombre = computed(() => this.reto().nombre.trim() || 'Sin nombre todavía');
  protected readonly como = computed(() => getComoSeCompleta(this.reto()));
  protected readonly icono = computed(() => getIconoTipoReto(this.reto().tipo));
  protected readonly horario = computed(() => {
    const { desde, hasta } = this.reto();
    const zona = this.zona();
    if (desde && hasta)
      return `Del ${formatDiaYHora(desde, zona)} a las ${formatHora(hasta, zona)}`;
    if (desde) return `Desde el ${formatDiaYHora(desde, zona)}`;
    if (hasta) return `Hasta el ${formatDiaYHora(hasta, zona)}`;
    return null;
  });
}
