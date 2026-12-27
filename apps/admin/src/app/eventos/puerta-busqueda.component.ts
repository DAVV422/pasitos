import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { valorDe } from '@pasitos/panel';
import {
  AvisoComponent,
  BotonDirective,
  CampoComponent,
  ChipComponent,
  EstadoComponent,
  IconoComponent,
} from '@pasitos/ui';
import type { ResultadoBusqueda } from './puerta-api.service';
import { LETRAS_BUSQUEDA, type ModoPuerta } from './puerta-vista';

/** El inicio de *Puerta*: escanear, registrar a alguien nuevo o buscar por nombre. */
@Component({
  selector: 'adm-puerta-busqueda',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AvisoComponent,
    BotonDirective,
    CampoComponent,
    ChipComponent,
    EstadoComponent,
    IconoComponent,
  ],
  host: { class: 'contents' },
  template: `
    @if (modo() === 'inicio') {
      <div class="grid grid-cols-2 gap-3">
        <button pxBoton type="button" [grande]="true" (click)="modoElegido.emit('escanear')">
          <px-icono nombre="scan" [tamano]="32" />Escanear entrada
        </button>
        <button
          pxBoton="secundario"
          type="button"
          [grande]="true"
          (click)="modoElegido.emit('buscar')"
        >
          <px-icono nombre="search" [tamano]="32" />Buscar
        </button>
      </div>
    }
    @if (registroAbierto()) {
      <button pxBoton="secundario" type="button" (click)="modoElegido.emit('registrar')">
        <px-icono nombre="plus" [tamano]="18" />Registrar a alguien nuevo
      </button>
    }
    <px-campo #busqueda="pxCampo" etiqueta="Nombre, código o correo" ayuda="Desde la 3.ª letra.">
      <input
        [id]="busqueda.idControl"
        [attr.aria-describedby]="busqueda.idDescripcion"
        type="search"
        autocomplete="off"
        enterkeyhint="search"
        [value]="consulta()"
        (input)="consultar.emit(valorDe($event))"
        (focus)="modoElegido.emit('buscar')"
      />
    </px-campo>
    @if (modo() === 'buscar') {
      <button pxBoton="secundario" type="button" (click)="modoElegido.emit('escanear')">
        <px-icono nombre="scan" [tamano]="18" />Escanear entrada
      </button>
    }
    @if (buscando()) {
      <px-estado tipo="cargando" titulo="Buscando…" />
    } @else if (consulta().trim().length >= letras && resultados().length === 0) {
      <px-estado tipo="vacio" titulo="No encontramos a nadie con ese nombre." />
    } @else {
      <ul class="flex flex-col gap-2" aria-label="Resultados">
        @for (r of resultados(); track r.id) {
          <li>
            <button
              type="button"
              class="border-line bg-surface flex w-full items-center justify-between gap-3 rounded-xl border p-4 text-left"
              (click)="elegir.emit(r.id)"
            >
              <span class="flex flex-col">
                <b class="text-destacado">{{ r.nombre }}</b>
                <span class="text-muted text-secundario"
                  >{{ r.codigo }}{{ r.email ? ' · ' + r.email : '' }}</span
                >
              </span>
              @if (r.estado === 'presente') {
                <px-chip variante="ok">Presente</px-chip>
              }
            </button>
          </li>
        }
      </ul>
    }
    @if (error(); as e) {
      <px-aviso variante="peligro">{{ e }}</px-aviso>
    }
  `,
})
export class PuertaBusquedaComponent {
  readonly modo = input.required<ModoPuerta>();
  readonly consulta = input.required<string>();
  readonly resultados = input.required<readonly ResultadoBusqueda[]>();
  readonly buscando = input(false);
  /** HU-303: con el registro activo y cupo. */
  readonly registroAbierto = input(false);
  readonly error = input<string | null>(null);
  readonly modoElegido = output<ModoPuerta>();
  readonly consultar = output<string>();
  /** El id de la persona elegida. */
  readonly elegir = output<string>();

  protected readonly letras = LETRAS_BUSQUEDA;
  protected readonly valorDe = valorDe;
}
