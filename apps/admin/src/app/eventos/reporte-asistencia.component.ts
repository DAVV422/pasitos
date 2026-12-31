import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import {
  getEmbudo,
  getFranjasVista,
  getHastaElFinal,
  TEXTOS_REPORTE,
  type DatosReporte,
} from '@pasitos/dominio';
import { TarjetaComponent } from '@pasitos/ui';
import { BarrasReporteComponent, type Barra } from './barras-reporte.component';
import { getBarrasForma, getBarrasHora, toBarras } from './reporte-vista';

/** Quiénes vinieron: asistencia, personas activas por hora y embudo de participación. */
@Component({
  selector: 'adm-reporte-asistencia',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BarrasReporteComponent, TarjetaComponent],
  host: { class: 'contents' },
  template: `
    @let d = datos();
    <px-tarjeta>
      <h2 class="mb-2 text-destacado font-bold">Asistencia</h2>
      <dl class="mb-3 grid grid-cols-2 gap-1 text-secundario">
        <dt class="text-muted">Invitados</dt>
        <dd class="tabular-nums">{{ d.asistencia.invitados }}</dd>
        <dt class="text-muted">Presentes de la lista</dt>
        <dd class="tabular-nums">{{ d.asistencia.presentesDeLista }}</dd>
        <dt class="text-muted">Personas activas</dt>
        <dd class="tabular-nums">{{ d.asistencia.activos }}</dd>
      </dl>
      @if (d.asistencia.porForma.length > 0) {
        <h3 class="mb-1 font-bold">Cómo entraron</h3>
        <adm-barras-reporte [barras]="porForma()" />
      }
      @if (hastaElFinal(); as final) {
        <div class="mt-3" data-testid="hasta-el-final">
          <h3 class="mb-1 font-bold">{{ textos.hastaElFinal }}</h3>
          <p class="text-secundario">
            <b>{{ final.numero }}</b> {{ final.texto }}
          </p>
          @if (final.cierre; as cierre) {
            <p class="text-secundario">{{ cierre }}</p>
          }
          <p class="text-muted mt-1 text-etiqueta">{{ textos.notaHastaElFinal }}</p>
        </div>
      }
      @if (d.asistencia.porRegistrador; as registradores) {
        @if (registradores.length > 0) {
          <h3 class="mt-3 mb-1 font-bold">Registros en la puerta</h3>
          <adm-barras-reporte [barras]="toBarras(registradores, 'total')" />
        }
      }
    </px-tarjeta>

    @if (d.asistencia.franjas; as franjas) {
      <px-tarjeta>
        <h2 class="mb-2 text-destacado font-bold">Personas activas por hora</h2>
        @if (franjasVista().pico; as pico) {
          <p class="mb-2 text-secundario font-semibold">{{ pico }}</p>
        }
        <adm-barras-reporte [barras]="porHora()" />
        <p class="text-muted mt-3 text-etiqueta">{{ franjasVista().nota }}</p>
        @if (d.asistencia.retencion; as ret) {
          <p class="mt-3 text-secundario" data-testid="retencion">
            Primera hora: <b>{{ ret.primeraHora }}</b> · última hora:
            <b>{{ ret.ultimaHora }}</b> personas activas.
          </p>
          @if (ret.apertura && ret.cierre) {
            <p class="text-muted text-secundario">
              {{ ret.apertura.titulo }}: {{ ret.apertura.participantes }} · {{ ret.cierre.titulo }}:
              {{ ret.cierre.participantes }}
            </p>
          }
        }
      </px-tarjeta>
    }

    @if (embudo(); as emb) {
      <px-tarjeta data-testid="embudo">
        <h2 class="mb-2 text-destacado font-bold">Embudo de participación</h2>
        <adm-barras-reporte [barras]="barrasEmbudo()" />
        @if (emb.notaPuerta) {
          <p class="text-muted mt-2 text-etiqueta">{{ emb.notaPuerta }}</p>
        }
        <p class="text-muted mt-1 text-etiqueta">{{ emb.nota }}</p>
      </px-tarjeta>
    }
  `,
})
export class ReporteAsistenciaComponent {
  readonly datos = input.required<DatosReporte>();
  readonly zona = input.required<string>();

  protected readonly toBarras = toBarras;
  protected readonly textos = TEXTOS_REPORTE;
  protected readonly hastaElFinal = computed(() => getHastaElFinal(this.datos()));
  protected readonly porForma = computed(() => getBarrasForma(this.datos()));
  protected readonly franjasVista = computed(() => getFranjasVista(this.datos(), this.zona()));
  protected readonly porHora = computed(() => getBarrasHora(this.franjasVista()));
  protected readonly embudo = computed(() => getEmbudo(this.datos()));
  protected readonly barrasEmbudo = computed<Barra[]>(
    () =>
      this.embudo()?.etapas.map((e) => ({
        nombre: e.etiqueta,
        valor: e.valor,
        valorTexto: e.texto,
      })) ?? [],
  );
}
