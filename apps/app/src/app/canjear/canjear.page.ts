import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  describeHorarioPremio,
  describeRequisito,
  getHorarioPremio,
  getRequisitoPendiente,
} from '@pasitos/dominio';
import {
  EncabezadoPaginaComponent,
  BotonDirective,
  ChipComponent,
  EstadoComponent,
  IconoComponent,
  PremioTarjetaComponent,
} from '@pasitos/ui';
import { listDefiniciones } from '../retos-vista';
import { SesionAsistente } from '../sesion-asistente';
import { getEnlaceRequisito } from './enlace-requisito';

/**
 * *Canjear* (HU-313 §3): el catálogo con el precio y *Quedan pocos* o *Agotado*, y **Escanear el
 * cobro** de la mesa. La definición viene de `/app/evento` y el stock, de `/app/estado`.
 */
@Component({
  selector: 'app-canjear-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col gap-5' },
  imports: [
    EncabezadoPaginaComponent,
    BotonDirective,
    ChipComponent,
    EstadoComponent,
    IconoComponent,
    PremioTarjetaComponent,
    RouterLink,
  ],
  template: `
    <div class="flex flex-col gap-2">
      <px-encabezado-pagina titulo="Canjear">
        @if (saldo() !== null) {
          <p class="text-muted text-secundario">
            Disponibles:
            <b class="text-points font-display text-lectura font-extrabold tabular-nums"
              >{{ saldo() }} {{ nombrePuntos() }}</b
            >
          </p>
        }
      </px-encabezado-pagina>
      <p class="text-muted leading-relaxed">
        Elige tu premio en la mesa de canje y escanea el QR de cobro que te muestren.
      </p>
    </div>

    <a pxBoton routerLink="/escanear" class="min-h-14 text-destacado whitespace-normal">
      <px-icono nombre="scan" [tamano]="22" />Escanear el cobro
    </a>

    @if (premios(); as lista) {
      @if (lista.length === 0) {
        <px-estado tipo="vacio" titulo="Todavía no hay premios." />
      } @else {
        <ul
          class="grid grid-cols-[repeat(auto-fill,minmax(min(100%,8rem),1fr))] gap-3.5 sm:gap-4 md:grid-cols-[repeat(auto-fill,minmax(min(100%,13rem),1fr))]"
        >
          @for (p of lista; track p.id) {
            <li>
              <!-- La misma pieza que *Ver como asistente* en el catálogo del panel. -->
              <px-premio-tarjeta
                [premio]="p"
                [nombrePuntos]="nombrePuntos()"
                [attr.data-testid]="'premio-' + p.id"
              >
                @if (p.pideReto; as pide) {
                  <!-- HU-M117: lo que le falta; lleva al reto. Se va solo al cumplirlo. -->
                  <a
                    pxPideReto
                    [routerLink]="pide.enlace.ruta"
                    [queryParams]="pide.enlace.query"
                    class="text-left"
                    data-testid="pide-reto"
                  >
                    <px-chip variante="atenuado">{{ pide.texto }}</px-chip>
                  </a>
                }
              </px-premio-tarjeta>
            </li>
          }
        </ul>
      }
    } @else {
      <px-estado tipo="cargando" />
    }
  `,
})
export class CanjearPage {
  private readonly sesion = inject(SesionAsistente);
  protected readonly saldo = computed(() => this.sesion.estado()?.saldo ?? null);
  private readonly ahora = signal(new Date());
  protected readonly nombrePuntos = computed(
    () => this.sesion.estado()?.evento.nombrePuntos ?? 'puntos',
  );
  protected readonly premios = computed(() => {
    const evento = this.sesion.evento();
    if (!evento) return null;
    const saldo = this.saldo();
    const cerrado = this.sesion.estado()?.evento.estado === 'cerrado';
    const zona = this.sesion.estado()?.evento.zonaHoraria ?? 'America/La_Paz';
    const stock = new Map((this.sesion.estado()?.premios ?? []).map((p) => [p.id, p]));
    // HU-M117: los retos que la persona ya cumplió (el servidor lo vuelve a mirar al confirmar).
    const cumplidos = new Set(
      (this.sesion.estado()?.retos ?? []).filter((r) => r.completadas > 0).map((r) => r.id),
    );
    const sponsors = new Map(evento.sponsors.map((s) => [s.id, s.nombre]));
    // HU-M404: los que pide un premio y la persona todavía no descubrió no vienen con nombre.
    const conocidos = listDefiniciones(this.sesion.estado(), evento);
    const ids = new Set(conocidos.map((r) => r.id));
    const definiciones = [
      ...conocidos,
      ...evento.premios
        .flatMap((p) => (p.requisito?.tipo === 'retos' ? p.requisito.retoIds : []))
        .filter((id) => !ids.has(id))
        .map((id) => ({ id, nombre: '', sponsorId: null, oculto: true })),
    ];
    return evento.premios.map((p) => {
      const s = stock.get(p.id);
      // Con el evento cerrado o el premio vencido ya no sirve decir cuánto falta.
      const vencido = getHorarioPremio(p, this.ahora()) === 'ya_no';
      const suSaldo = cerrado || vencido ? null : saldo;
      const falta = suSaldo !== null ? Math.max(p.puntos - suSaldo, 0) : 0;
      const pendiente = getRequisitoPendiente(
        p.requisito ?? { tipo: 'ninguno' },
        cumplidos,
        definiciones,
      );
      const sponsorDelPremio = p.sponsorId ? (sponsors.get(p.sponsorId) ?? null) : null;
      const sponsorDelRequisito =
        p.requisito?.tipo === 'reto_del_sponsor' ? p.requisito.sponsorId : null;
      return {
        ...p,
        agotado: s ? s.disponible === 0 : false,
        pocos: s?.pocos ?? false,
        falta,
        saldo: suSaldo,
        horario: describeHorarioPremio(p, this.ahora(), zona),
        sponsor: sponsorDelPremio,
        pideReto: pendiente
          ? {
              texto: describeRequisito(pendiente, {
                sponsor: sponsorDelRequisito ? (sponsors.get(sponsorDelRequisito) ?? null) : null,
                chip: true,
              }),
              enlace: getEnlaceRequisito(
                pendiente.faltan.filter((r) => ids.has(r.id)),
                sponsorDelRequisito,
              ),
            }
          : null,
      };
    });
  });

  constructor() {
    // HU-413: el horario de los premios cambia con la hora, sin recargar.
    const reloj = setInterval(() => this.ahora.set(new Date()), 30_000);
    inject(DestroyRef).onDestroy(() => clearInterval(reloj));
  }
}
