import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { getEnlaceWhatsapp } from '@pasitos/dominio';
import { AvisoComponent, BotonDirective, ChipComponent, IconoComponent } from '@pasitos/ui';
import { FotosAsistenteComponent } from './fotos-asistente.component';
import type { AlertaPuerta, FichaPuerta, LoQueSeHizo } from './puerta-api.service';
import { PuertaAvisoComponent } from './puerta-aviso.component';
import {
  describeMetodo,
  formatCelularFicha,
  formatFechaPuerta,
  formatHoraPuerta,
  getNombreEstado,
} from './puerta-vista';
import type { PersonaASacar } from './sacar-del-evento.component';

/** La ficha de una persona en la puerta (HU-301 §5): quién es, su estado y qué se puede hacer. */
@Component({
  selector: 'adm-puerta-ficha',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AvisoComponent,
    BotonDirective,
    ChipComponent,
    FotosAsistenteComponent,
    IconoComponent,
    PuertaAvisoComponent,
    RouterLink,
  ],
  host: { class: 'contents' },
  template: `
    @let f = ficha();
    <article class="border-line bg-surface flex flex-col gap-4 rounded-xl border p-5">
      <div>
        <p class="text-muted text-secundario">{{ f.codigo }}</p>
        <h2 class="font-display text-titulo leading-tight font-extrabold" data-testid="nombre">
          {{ f.nombre }}
        </h2>
        @if (f.email) {
          <p class="text-muted">{{ f.email }}</p>
        }
        @if (f.celular) {
          <p class="text-muted flex flex-wrap items-center gap-x-3" data-testid="celular-ficha">
            {{ mostrarCelular(f.celular) }}
            @if (f.celular.startsWith('+')) {
              <!-- HU-411: el número completo solo le llega a D y C. -->
              <a class="underline" [href]="whatsapp(f.celular)" target="_blank" rel="noopener"
                >WhatsApp</a
              >
              <a class="underline" [href]="'tel:' + f.celular">Llamar</a>
            }
          </p>
        }
      </div>
      <div class="flex flex-wrap gap-2">
        @if (f.sacado) {
          <px-chip variante="peligro" data-testid="chip-sacada">Sacada del evento</px-chip>
        } @else {
          <px-chip [variante]="f.estado === 'presente' ? 'ok' : 'atenuado'">{{
            nombreEstado(f.estado)
          }}</px-chip>
        }
        @for (grupo of f.grupos; track grupo) {
          <px-chip variante="puntos">{{ grupo }}</px-chip>
        }
      </div>
      @if (f.dispositivo; as d) {
        <p class="text-secundario" data-testid="dispositivo">
          <b>Dispositivo actual:</b> {{ d.modelo }} · desde el {{ fecha(d.desde) }} ·
          {{ describeMetodo(d.metodo) }}
        </p>
      }
      @if (alerta(); as a) {
        <adm-puerta-aviso
          [alerta]="a"
          [esRegistrador]="esRegistrador()"
          (revincular)="revincular.emit(a)"
          (descartar)="descartar.emit()"
          (derivar)="derivar.emit(a)"
        />
      }
      @if (f.historial.length > 0) {
        <details class="text-secundario" [open]="alerta() !== null">
          <summary class="cursor-pointer font-semibold">
            Historial de vinculaciones ({{ f.historial.length }})
          </summary>
          <ul class="mt-2 flex flex-col gap-1">
            @for (h of f.historial; track h.anuladaAt) {
              <li class="text-muted">
                {{ h.modelo }} · {{ describeMetodo(h.metodo) }} · anulado el
                {{ fecha(h.anuladaAt) }}
                @if (h.motivo) {
                  · {{ h.motivo }}
                }
              </li>
            }
          </ul>
        </details>
      }
      @if (puedeVerFotos()) {
        <adm-fotos-asistente [asistenteId]="f.id" />
      }
      @if (f.checkIn; as c) {
        <px-aviso variante="ok"
          >Presente desde las {{ hora(c.at) }}
          @if (c.por) {
            · lo marcó {{ c.por }}
          }
        </px-aviso>
        @if (puedeAjustar()) {
          <button pxBoton="secundario" type="button" (click)="deshacer.emit()">
            Deshacer el check-in
          </button>
        }
      } @else if (f.sacado; as s) {
        <!-- HU-M204 §3: en lugar de *Generar acceso nuevo*, el motivo y volver a admitir. -->
        <px-aviso variante="peligro" data-testid="aviso-sacada">
          Fue sacada del evento el {{ fecha(s.at) }}{{ s.por ? ' por ' + s.por : '' }}:
          {{ s.motivo }}
        </px-aviso>
        @if (puedeAjustar()) {
          <button
            pxBoton="secundario"
            type="button"
            data-testid="readmitir"
            (click)="readmitir.emit()"
          >
            Volver a admitir
          </button>
        } @else {
          <p class="text-muted text-secundario">
            Fue sacada del evento. Pide a un coorganizador que la vuelva a admitir.
          </p>
        }
      } @else if (f.estado === 'cancelado') {
        <px-aviso variante="peligro">Esta persona ya no está en la lista.</px-aviso>
      } @else {
        <button
          pxBoton
          type="button"
          class="min-h-16 text-seccion"
          [cargando]="marcando()"
          (click)="marcar.emit(f)"
        >
          <px-icono nombre="check" [tamano]="24" />Marcar presente
        </button>
      }
      @if (f.estado !== 'cancelado') {
        <div class="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <button
            pxBoton="secundario"
            type="button"
            data-testid="generar-qr"
            (click)="generarAcceso.emit()"
          >
            <px-icono nombre="scan" [tamano]="18" />{{
              f.dispositivo ? 'Generar acceso nuevo' : 'Generar QR de asistente'
            }}
          </button>
          <a
            pxBoton="secundario"
            [routerLink]="['/eventos', eventoId(), 'puerta', 'tarjeta', f.id]"
          >
            <px-icono nombre="ticket" [tamano]="18" />Imprimir tarjeta
          </a>
        </div>
      }
      @if (!f.sacado && puedeAjustar()) {
        <button
          pxBoton="secundario"
          type="button"
          data-testid="abrir-sacar"
          (click)="sacar.emit({ id: f.id, nombre: f.nombre })"
        >
          Sacar del evento
        </button>
      }
      @if (loQueSeHizo().length > 0) {
        <!-- HU-M204 §6: lo que el equipo hizo con ella, del más nuevo al más viejo. -->
        <section class="flex flex-col gap-2 text-secundario" aria-labelledby="lo-que-se-hizo">
          <h3 id="lo-que-se-hizo" class="font-semibold">Lo que se hizo</h3>
          <ul class="flex flex-col gap-2" data-testid="lo-que-se-hizo">
            @for (h of loQueSeHizo(); track $index) {
              <li>
                <p>
                  <b>{{ h.titulo }}</b> · {{ fecha(h.at) }}{{ h.por ? ' · ' + h.por : '' }}
                </p>
                @if (h.detalle) {
                  <p class="text-muted">{{ h.detalle }}</p>
                }
              </li>
            }
          </ul>
        </section>
      }
      @if (error(); as e) {
        <px-aviso variante="peligro">{{ e }}</px-aviso>
      }
    </article>
    <button pxBoton="secundario" type="button" (click)="volver.emit()">
      <px-icono nombre="back" [tamano]="18" />Volver
    </button>
  `,
})
export class PuertaFichaComponent {
  readonly ficha = input.required<FichaPuerta>();
  readonly eventoId = input.required<string>();
  readonly zona = input.required<string>();
  /** El *No fui yo* que se atiende con esta ficha. */
  readonly alerta = input<AlertaPuerta | null>(null);
  readonly loQueSeHizo = input<readonly LoQueSeHizo[]>([]);
  readonly marcando = input(false);
  readonly error = input<string | null>(null);
  readonly esRegistrador = input(false);
  /** Deshacer el check-in, sacar y volver a admitir. */
  readonly puedeAjustar = input(false);
  readonly puedeVerFotos = input(false);

  readonly marcar = output<FichaPuerta>();
  readonly deshacer = output();
  readonly readmitir = output();
  readonly sacar = output<PersonaASacar>();
  readonly generarAcceso = output();
  readonly revincular = output<AlertaPuerta>();
  readonly descartar = output();
  readonly derivar = output<AlertaPuerta>();
  readonly volver = output();

  protected readonly whatsapp = getEnlaceWhatsapp;
  protected readonly mostrarCelular = formatCelularFicha;
  protected readonly nombreEstado = getNombreEstado;
  protected readonly describeMetodo = describeMetodo;

  protected hora(iso: string): string {
    return formatHoraPuerta(iso, this.zona());
  }

  protected fecha(iso: string): string {
    return formatFechaPuerta(iso, this.zona());
  }
}
