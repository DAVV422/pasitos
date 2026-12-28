import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  input,
  type OnInit,
  output,
  signal,
} from '@angular/core';
import type { Respuesta } from '@pasitos/dominio';
import { AvisoComponent, BotonDirective, PreguntaComponent } from '@pasitos/ui';
import { ErrorApi } from '@pasitos/web-core';
import {
  AsistenteApi,
  type EncuestaAbierta,
  type ResultadoEncuesta,
} from '../asistente-api.service';
import { isConRespuesta, loadBorrador, saveBorrador, setRespuesta } from './borradores';
import { EnvioService } from './envio.service';

/** La encuesta (HU-M409): todas las preguntas en una página, con las obligatorias marcadas. */
@Component({
  selector: 'app-cuestionario-encuesta',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AvisoComponent, BotonDirective, PreguntaComponent],
  template: `
    <div class="flex flex-col gap-6">
      @if (!encuesta().daPuntos) {
        <px-aviso data-testid="encuesta-sin-puntos">
          Ya no da puntos, pero tu opinión nos sirve. Si se suman cupos, te los damos por orden de
          llegada.
        </px-aviso>
      }
      @for (p of encuesta().preguntas; track p.id) {
        <px-pregunta
          [pregunta]="p"
          [marcaObligatoria]="true"
          [avisaDatos]="true"
          [respuesta]="respuestaDe(p.id)"
          [error]="conFalta().has(p.id) ? 'Falta responder esta pregunta.' : null"
          (cambio)="answer($event)"
        />
      }
      @if (faltaEnviar()) {
        <px-aviso variante="advertencia" role="status">
          Falta enviar tu respuesta: no hay conexión. Se manda sola cuando vuelva la señal. No
          cierres esta pantalla.
        </px-aviso>
      }
      @if (error(); as e) {
        <px-aviso variante="peligro" role="alert">{{ e }}</px-aviso>
      }
      <button
        type="button"
        pxBoton
        class="min-h-14"
        data-testid="enviar-encuesta"
        [cargando]="enviando()"
        (click)="send()"
      >
        Enviar respuestas
      </button>
    </div>
  `,
})
export class CuestionarioEncuestaComponent implements OnInit {
  private readonly api = inject(AsistenteApi);
  private readonly envio = inject(EnvioService);
  readonly retoId = input.required<string>();
  readonly encuesta = input.required<EncuestaAbierta>();
  readonly aceptaPerderRuta = input(false);
  readonly terminada = output<ResultadoEncuesta>();
  readonly rechazada = output<ErrorApi>();

  protected readonly respuestas = signal<readonly Respuesta[]>([]);
  protected readonly conFalta = signal<ReadonlySet<string>>(new Set());
  protected readonly enviando = signal(false);
  protected readonly faltaEnviar = signal(false);
  protected readonly error = signal<string | null>(null);
  private readonly corte = new AbortController();
  private readonly desde = Date.now();

  constructor() {
    inject(DestroyRef).onDestroy(() => this.corte.abort());
  }

  async ngOnInit(): Promise<void> {
    const { respuestas } = await loadBorrador(this.retoId());
    if (this.respuestas().length === 0) this.respuestas.set(respuestas);
  }

  protected respuestaDe(preguntaId: string): Respuesta | null {
    return this.respuestas().find((r) => r.preguntaId === preguntaId) ?? null;
  }

  protected answer(respuesta: Respuesta): void {
    this.respuestas.update((r) => setRespuesta(r, respuesta));
    if (this.conFalta().has(respuesta.preguntaId)) {
      this.conFalta.update((f) => new Set([...f].filter((id) => id !== respuesta.preguntaId)));
    }
    void saveBorrador(this.retoId(), { respuestas: this.respuestas(), clave: null });
  }

  protected async send(): Promise<void> {
    if (this.enviando()) return;
    this.error.set(null);
    const preguntas = this.encuesta().preguntas;
    const faltan = preguntas.filter(
      (p) => p.obligatoria && !isConRespuesta(this.respuestaDe(p.id) ?? undefined),
    );
    this.conFalta.set(new Set(faltan.map((p) => p.id)));
    if (faltan.length > 0) {
      this.error.set(
        faltan.length === 1
          ? 'Falta 1 pregunta obligatoria.'
          : `Faltan ${faltan.length} preguntas obligatorias.`,
      );
      return;
    }
    this.enviando.set(true);
    // Un borrador viejo puede tener preguntas que el equipo ya quitó.
    const vigentes = new Set(preguntas.map((p) => p.id));
    const datos = {
      respuestas: this.respuestas().filter((r) => vigentes.has(r.preguntaId) && isConRespuesta(r)),
      segundos: Math.min(86_400, Math.round((Date.now() - this.desde) / 1000)),
      aceptaPerderRuta: this.aceptaPerderRuta(),
    };
    try {
      const resultado = await this.envio.sendHastaConfirmar(
        (clave) => this.api.submitEncuesta(this.retoId(), datos, clave),
        crypto.randomUUID(),
        (falta) => this.faltaEnviar.set(falta),
        this.corte.signal,
      );
      await saveBorrador(this.retoId(), null);
      this.terminada.emit(resultado);
    } catch (error) {
      if (this.corte.signal.aborted) return;
      this.enviando.set(false);
      if (error instanceof ErrorApi && error.code !== 'VALIDACION') {
        this.rechazada.emit(error);
        return;
      }
      this.error.set(error instanceof ErrorApi ? error.detail : 'No pudimos enviar tu respuesta.');
    }
  }
}
