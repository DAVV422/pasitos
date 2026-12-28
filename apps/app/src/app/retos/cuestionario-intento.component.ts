import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  type ElementRef,
  inject,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import type { Respuesta } from '@pasitos/dominio';
import { AvisoComponent, BotonDirective, PreguntaComponent } from '@pasitos/ui';
import { ErrorApi } from '@pasitos/web-core';
import { AsistenteApi, type IntentoApp, type ResultadoIntento } from '../asistente-api.service';
import { isConRespuesta, loadBorrador, saveBorrador, setRespuesta } from './borradores';
import { EnvioService } from './envio.service';

/** Con más tiempo que esto, contar los segundos no ayuda (el final del evento, por ejemplo). */
const MUESTRA_TIEMPO_S = 3_600;
const ULTIMOS_S = 30;

/** *"1:05"*. */
export function formatTiempo(segundos: number): string {
  return `${Math.floor(segundos / 60)}:${String(segundos % 60).padStart(2, '0')}`;
}

/**
 * Un intento de las preguntas (HU-M408 §4): una por pantalla, con el progreso y el tiempo. Lo
 * respondido queda en el celular hasta que el servidor confirma; al terminar el tiempo se envía
 * solo. El tiempo lo decide el servidor.
 */
@Component({
  selector: 'app-cuestionario-intento',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AvisoComponent, BotonDirective, PreguntaComponent],
  template: `
    @if (enviando()) {
      <div class="flex flex-col gap-3" role="status" data-testid="enviando-respuestas">
        @if (faltaEnviar()) {
          <px-aviso variante="advertencia">
            Falta enviar tus respuestas: no hay conexión. Están guardadas y se mandan solas cuando
            vuelva la señal. No cierres esta pantalla.
          </px-aviso>
        } @else {
          <p class="font-semibold">Enviando tus respuestas…</p>
        }
      </div>
    } @else if (pregunta(); as p) {
      <div class="flex flex-col gap-4">
        <div class="flex items-center justify-between gap-3">
          <p #progreso tabindex="-1" class="font-bold" data-testid="progreso-preguntas">
            {{ indice() + 1 }} de {{ intento().preguntas.length }}
          </p>
          @if (restan(); as s) {
            <p class="tabular-nums" [class.text-danger]="s <= ultimos" data-testid="tiempo">
              <span class="sr-only">Te quedan</span> <b>{{ tiempo(s) }}</b>
            </p>
          }
        </div>
        <div class="bg-track h-2 w-full overflow-hidden rounded-full" aria-hidden="true">
          <div
            class="bg-points-fill h-full rounded-full"
            [style.width.%]="(100 * (indice() + 1)) / intento().preguntas.length"
          ></div>
        </div>
        <px-pregunta [pregunta]="p" [respuesta]="respuestaDe(p.id)" (cambio)="answer($event)" />
        @if (error(); as e) {
          <px-aviso variante="peligro" role="alert">{{ e }}</px-aviso>
        }
        @if (ultima() && faltan() > 0) {
          <p class="text-muted text-secundario" data-testid="faltan-preguntas">
            {{ faltan() === 1 ? 'Te falta 1 pregunta.' : 'Te faltan ' + faltan() + ' preguntas.' }}
            Puedes volver atrás o enviar así.
          </p>
        }
        <div class="grid grid-cols-2 gap-2">
          <button
            type="button"
            pxBoton="secundario"
            [deshabilitado]="indice() === 0"
            (click)="go(-1)"
          >
            Anterior
          </button>
          @if (ultima()) {
            <button type="button" pxBoton data-testid="enviar-intento" (click)="send()">
              Enviar
            </button>
          } @else {
            <button type="button" pxBoton data-testid="siguiente-pregunta" (click)="go(1)">
              Siguiente
            </button>
          }
        </div>
      </div>
    }
    <!-- Solo a la mitad y en los últimos 30 segundos: cada segundo no deja escuchar la pregunta. -->
    <p class="sr-only" role="status" data-testid="anuncio-tiempo">{{ anuncio() }}</p>
  `,
})
export class CuestionarioIntentoComponent {
  private readonly api = inject(AsistenteApi);
  private readonly envio = inject(EnvioService);
  readonly intento = input.required<IntentoApp>();
  readonly terminado = output<ResultadoIntento>();
  /** El servidor no lo aceptó y no se puede reintentar (el intento ya terminó, se pausó). */
  readonly rechazado = output<ErrorApi>();

  protected readonly indice = signal(0);
  protected readonly respuestas = signal<readonly Respuesta[]>([]);
  protected readonly enviando = signal(false);
  protected readonly faltaEnviar = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly anuncio = signal('');
  private readonly ahora = signal(Date.now());
  private readonly corte = new AbortController();
  private readonly progreso = viewChild<ElementRef<HTMLElement>>('progreso');

  protected readonly ultimos = ULTIMOS_S;
  protected readonly tiempo = formatTiempo;
  /** Con lo que dijo el servidor al abrirlo: cambiar la hora del celular antes no cambia nada. */
  private readonly finAt = computed(() => {
    const { segundosRestantes } = this.intento();
    return segundosRestantes === null ? null : Date.now() + segundosRestantes * 1000;
  });
  private readonly segundos = computed(() => {
    const fin = this.finAt();
    if (fin === null) return null;
    const s = Math.max(0, Math.ceil((fin - this.ahora()) / 1000));
    return Math.min(s, this.intento().segundosRestantes ?? s);
  });
  protected readonly restan = computed(() => {
    const s = this.segundos();
    return s !== null && s <= MUESTRA_TIEMPO_S ? s : null;
  });
  protected readonly pregunta = computed(() => this.intento().preguntas[this.indice()] ?? null);
  protected readonly ultima = computed(() => this.indice() === this.intento().preguntas.length - 1);
  protected readonly faltan = computed(
    () =>
      this.intento().preguntas.filter((p) => !isConRespuesta(this.respuestaDe(p.id) ?? undefined))
        .length,
  );

  constructor() {
    const reloj = setInterval(() => this.tick(), 1_000);
    inject(DestroyRef).onDestroy(() => {
      clearInterval(reloj);
      this.corte.abort();
    });
    effect(() => {
      const { intentoId } = this.intento();
      untracked(() => void this.resume(intentoId));
    });
  }

  protected respuestaDe(preguntaId: string): Respuesta | null {
    return this.respuestas().find((r) => r.preguntaId === preguntaId) ?? null;
  }

  protected answer(respuesta: Respuesta): void {
    this.respuestas.update((r) => setRespuesta(r, respuesta));
    void saveBorrador(this.intento().intentoId, { respuestas: this.respuestas(), clave: null });
  }

  protected go(pasos: 1 | -1): void {
    this.indice.update((i) => i + pasos);
    this.error.set(null);
    // El lector de pantalla sigue desde la pregunta nueva, no desde el botón.
    setTimeout(() => this.progreso()?.nativeElement.focus());
  }

  protected async send(claveAnterior: string | null = null): Promise<void> {
    if (this.enviando()) return;
    this.enviando.set(true);
    this.error.set(null);
    const { intentoId } = this.intento();
    const clave = claveAnterior ?? crypto.randomUUID();
    const respuestas = this.respuestas().filter((r) => isConRespuesta(r));
    await saveBorrador(intentoId, { respuestas: this.respuestas(), clave });
    try {
      const resultado = await this.envio.sendHastaConfirmar(
        (k) => this.api.submitIntento(intentoId, respuestas, k),
        clave,
        (falta) => this.faltaEnviar.set(falta),
        this.corte.signal,
      );
      await saveBorrador(intentoId, null);
      this.terminado.emit(resultado);
    } catch (error) {
      if (this.corte.signal.aborted) return;
      this.enviando.set(false);
      if (error instanceof ErrorApi && error.code !== 'VALIDACION') {
        this.rechazado.emit(error);
        return;
      }
      this.error.set(
        error instanceof ErrorApi ? error.detail : 'No pudimos enviar tus respuestas.',
      );
    }
  }

  /** Lo que ya había respondido; si quedó a medio enviar, se manda lo mismo con la misma clave. */
  private async resume(intentoId: string): Promise<void> {
    const borrador = await loadBorrador(intentoId);
    if (this.respuestas().length === 0) this.respuestas.set(borrador.respuestas);
    if (borrador.clave) await this.send(borrador.clave);
  }

  private tick(): void {
    const antes = this.segundos();
    this.ahora.set(Date.now());
    const s = this.segundos();
    if (s === null || antes === null || this.enviando()) return;
    const mitad = Math.floor((this.intento().segundosRestantes ?? 0) / 2);
    if (mitad > ULTIMOS_S && mitad <= MUESTRA_TIEMPO_S && antes > mitad && s <= mitad) {
      this.anuncio.set(`Va la mitad del tiempo. Te quedan ${formatTiempo(s)} minutos.`);
    }
    if (antes > ULTIMOS_S && s <= ULTIMOS_S) this.anuncio.set(`Te quedan ${s} segundos.`);
    if (antes > 0 && s === 0) void this.send();
  }
}
