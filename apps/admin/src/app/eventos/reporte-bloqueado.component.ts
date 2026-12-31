import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import {
  MODULOS_DESBLOQUEO,
  SECCIONES_BLOQUEADAS,
  type DesbloqueoEvento,
  type ModuloPlan,
  type PlazoModulo,
} from '@pasitos/dominio';
import { BotonDirective, ChipComponent, TarjetaComponent } from '@pasitos/ui';
import { BarrasReporteComponent } from './barras-reporte.component';
import { formatFechaDia } from './reporte-vista';

/**
 * Lo que este evento no tiene (HU-M513 §5): qué responde cada parte, con un ejemplo inventado, y cómo
 * abrirlo (HU-M514). El dueño usa una cortesía o lo pide; a los demás les dice con quién hablar.
 */
@Component({
  selector: 'adm-reporte-bloqueado',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BarrasReporteComponent, BotonDirective, ChipComponent, TarjetaComponent],
  host: { class: 'contents' },
  template: `
    <section class="flex flex-col gap-4" data-testid="bloqueado" aria-labelledby="bloqueado-titulo">
      <px-tarjeta>
        <h2 id="bloqueado-titulo" class="mb-1 text-destacado font-bold">
          El reporte completo de este evento
        </h2>
        @if (terminoEl(); as fecha) {
          <p>El acceso terminó el {{ fecha }}. No se borró nada: si se amplía, todo vuelve.</p>
        }
        @if (desbloqueo(); as d) {
          <p class="text-muted text-secundario">
            Los datos ya están guardados. Al desbloquearlo se abren estas partes, solo en este
            evento.
          </p>
          <div class="mt-3 flex flex-wrap items-center gap-2">
            @if (d.cortesias > 0) {
              <button type="button" pxBoton [cargando]="guardando()" (click)="desbloquear.emit()">
                Usar mi cortesía
              </button>
            }
            <button
              type="button"
              [pxBoton]="d.cortesias > 0 ? 'secundario' : 'primario'"
              [deshabilitado]="guardando()"
              (click)="pedir.emit()"
            >
              Pedirlo a Pasitos
            </button>
            @if (d.cortesias > 0) {
              <span class="text-muted text-secundario">
                {{ d.cortesias === 1 ? 'Te queda 1.' : 'Te quedan ' + d.cortesias + '.' }}
              </span>
            }
          </div>
        } @else {
          <p class="text-muted text-secundario">
            Para ver estas partes, habla con el organizador del evento.
          </p>
        }
      </px-tarjeta>
      <div class="grid gap-4 lg:grid-cols-2">
        @for (s of secciones(); track s.titulo) {
          <px-tarjeta>
            <div class="mb-1 flex flex-wrap items-center justify-between gap-2">
              <h3 class="font-bold">{{ s.titulo }}</h3>
              <px-chip variante="atenuado">Ejemplo</px-chip>
            </div>
            <p class="mb-3 text-secundario">{{ s.pregunta }}</p>
            <div class="opacity-60">
              <adm-barras-reporte [barras]="s.ejemplo" />
            </div>
            <p class="text-muted mt-2 text-etiqueta">Números inventados, no son de tu evento.</p>
          </px-tarjeta>
        }
      </div>
    </section>
  `,
})
export class ReporteBloqueadoComponent {
  readonly faltantes = input.required<readonly ModuloPlan[]>();
  readonly plazos = input.required<readonly PlazoModulo[]>();
  /** Solo le llega al dueño. */
  readonly desbloqueo = input.required<DesbloqueoEvento | null>();
  readonly guardando = input(false);
  readonly desbloquear = output();
  readonly pedir = output();

  protected readonly secciones = computed(() =>
    SECCIONES_BLOQUEADAS.filter((s) => this.faltantes().includes(s.modulo)),
  );
  protected readonly terminoEl = computed(() => {
    const terminados = this.plazos().filter(
      (p) => !p.vigente && MODULOS_DESBLOQUEO.some((m) => m === p.modulo),
    );
    const ultimo = terminados
      .map((p) => p.hasta)
      .sort()
      .at(-1);
    return ultimo ? formatFechaDia(ultimo) : null;
  });
}
