import { ChangeDetectionStrategy, Component, computed, input, model } from '@angular/core';
import {
  NOMBRES_VARIANTE,
  VARIANTES_CUESTIONARIO,
  type VarianteCuestionario,
} from '@pasitos/dominio';
import { SeccionComponent, valorDe } from '@pasitos/panel';
import { AvisoComponent, CampoComponent } from '@pasitos/ui';
import {
  hasCandado,
  type ContextoRetos,
  type FormularioCuestionario,
  type FormularioReto,
} from './retos-vista';

const TIEMPOS = [
  { valor: '', texto: 'Sin límite' },
  { valor: '30', texto: '30 segundos' },
  { valor: '60', texto: '1 minuto' },
  { valor: '120', texto: '2 minutos' },
  { valor: '180', texto: '3 minutos' },
  { valor: '300', texto: '5 minutos' },
  { valor: '600', texto: '10 minutos' },
  { valor: '900', texto: '15 minutos' },
] as const;
const ESPERAS = [
  { valor: '0', texto: 'Sin espera' },
  { valor: '30', texto: '30 segundos' },
  { valor: '60', texto: '1 minuto' },
  { valor: '120', texto: '2 minutos' },
  { valor: '300', texto: '5 minutos' },
  { valor: '600', texto: '10 minutos' },
] as const;
/** Desde aquí conviene el candado en una palabra clave (HU-M407 §4). */
const PUNTOS_SIN_CANDADO = 50;

/**
 * Qué se responde y cómo (HU-M407 a HU-M409), con el candado de presencia (T-M405). Las palabras y
 * las preguntas se escriben aparte, después de guardar.
 */
@Component({
  selector: 'adm-reto-cuestionario',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AvisoComponent, CampoComponent, SeccionComponent],
  host: { class: 'contents' },
  template: `
    @let c = datos();
    <pnl-seccion titulo="Qué responde la persona">
      <fieldset class="flex flex-col gap-2">
        <legend class="sr-only">Qué responde la persona</legend>
        <div class="pnl-opciones">
          @for (v of variantes; track v) {
            <label class="pnl-opcion">
              <input
                type="radio"
                name="variante"
                [checked]="c.variante === v"
                (change)="setVariante(v)"
              />
              <span class="pnl-opcion__titulo">{{ nombres[v].titulo }}</span>
              <span class="pnl-opcion__detalle">{{ nombres[v].cuando }}</span>
            </label>
          }
        </div>
      </fieldset>
      <px-aviso>
        {{ c.variante === 'clave' ? 'La palabra se escribe' : 'Las preguntas se escriben' }}
        después de guardar. Mientras tanto el reto queda inactivo.
      </px-aviso>

      @if (c.variante === 'encuesta') {
        <label class="flex items-start gap-2">
          <input
            type="checkbox"
            class="mt-1"
            data-testid="encuesta-anonima"
            aria-describedby="ayuda-anonima"
            [checked]="c.anonima"
            (change)="set({ anonima: !c.anonima })"
          />
          <span>
            <span class="font-semibold">Anónima</span>
            <span id="ayuda-anonima" class="text-muted block text-secundario">
              Nadie del equipo ve quién respondió qué. Los resultados se ven recién cuando cierras
              la encuesta; antes, solo cuántas respuestas van. Cerrarla es definitivo. No se puede
              quitar después de la primera respuesta.
            </span>
          </span>
        </label>
        @if (errores()['cuestionario.anonima']; as e) {
          <p class="text-danger text-secundario" role="alert">{{ e }}</p>
        }
      } @else {
        <div class="grid gap-4 @sm:grid-cols-2">
          <px-campo
            etiqueta="Intentos"
            ayuda="De 1 a 10."
            [error]="errores()['intentosMax'] ?? null"
            #ci="pxCampo"
          >
            <input
              [id]="ci.idControl"
              [attr.aria-describedby]="ci.idDescripcion"
              type="number"
              min="1"
              max="10"
              [value]="form().intentosMax"
              (input)="form.set({ ...form(), intentosMax: valorDe($event) })"
            />
          </px-campo>
          <px-campo etiqueta="Espera entre intentos" #ce="pxCampo">
            <select [id]="ce.idControl" (change)="set({ esperaEntreIntentos: valorDe($event) })">
              @for (e of esperas; track e.valor) {
                <option [value]="e.valor" [selected]="c.esperaEntreIntentos === e.valor">
                  {{ e.texto }}
                </option>
              }
            </select>
          </px-campo>
        </div>
      }

      @if (c.variante === 'evaluado') {
        <div class="grid gap-4 @sm:grid-cols-2">
          <px-campo
            etiqueta="Preguntas por intento"
            [opcional]="true"
            ayuda="Salen al azar de las que escribas. Vacío: todas."
            [error]="errores()['cuestionario.preguntasPorIntento'] ?? null"
            #cp="pxCampo"
          >
            <input
              [id]="cp.idControl"
              [attr.aria-describedby]="cp.idDescripcion"
              type="number"
              min="1"
              max="20"
              data-testid="preguntas-por-intento"
              [value]="c.preguntasPorIntento"
              (input)="set({ preguntasPorIntento: valorDe($event) })"
            />
          </px-campo>
          <px-campo
            etiqueta="Correctas para ganar"
            [opcional]="true"
            ayuda="Vacío: tiene que acertar todas."
            [error]="errores()['cuestionario.minimoCorrectas'] ?? null"
            #cm="pxCampo"
          >
            <input
              [id]="cm.idControl"
              [attr.aria-describedby]="cm.idDescripcion"
              type="number"
              min="1"
              max="20"
              data-testid="minimo-correctas"
              [value]="c.minimoCorrectas"
              (input)="set({ minimoCorrectas: valorDe($event) })"
            />
          </px-campo>
        </div>
        <px-campo
          etiqueta="Tiempo límite"
          ayuda="Corre desde que toca Empezar. Quien lo necesite puede pedir el doble."
          #ct="pxCampo"
        >
          <select
            [id]="ct.idControl"
            [attr.aria-describedby]="ct.idDescripcion"
            (change)="set({ tiempoLimite: valorDe($event) })"
          >
            @for (t of tiempos; track t.valor) {
              <option [value]="t.valor" [selected]="c.tiempoLimite === t.valor">
                {{ t.texto }}
              </option>
            }
          </select>
        </px-campo>
        <label class="flex items-start gap-2">
          <input
            type="checkbox"
            class="mt-1"
            aria-describedby="ayuda-correctas"
            [checked]="c.mostrarCorrectas"
            (change)="set({ mostrarCorrectas: !c.mostrarCorrectas })"
          />
          <span>
            <span class="font-semibold">Mostrar las respuestas correctas al terminar</span>
            <span id="ayuda-correctas" class="text-muted block text-secundario">
              Las ve quien respondió, cuando termina el horario del reto o el evento.
            </span>
          </span>
        </label>
      }
    </pnl-seccion>

    <pnl-seccion titulo="Dónde se responde">
      <label class="flex items-start gap-2">
        <input
          type="checkbox"
          class="mt-1"
          data-testid="candado-qr"
          aria-describedby="ayuda-candado"
          [checked]="c.candadoQr"
          (change)="set({ candadoQr: !c.candadoQr })"
        />
        <span>
          <span class="font-semibold">Pedir que escaneen el QR del lugar</span>
          <span id="ayuda-candado" class="text-muted block text-secundario">
            Para responder hay que estar ahí: el QR cambia cada pocos segundos y una foto no sirve.
            Sin marcarlo, se responde desde cualquier lugar.
          </span>
        </span>
      </label>
      @if (c.candadoQr) {
        <fieldset class="flex flex-col gap-2">
          <legend class="mb-1 font-semibold">Tiempo para responder después de escanear</legend>
          <label class="flex min-h-11 items-center gap-2">
            <input
              type="radio"
              name="tiempo-candado"
              [checked]="!c.sinLimiteCandado"
              (change)="set({ sinLimiteCandado: false })"
            />
            Unos minutos
          </label>
          @if (!c.sinLimiteCandado) {
            <px-campo
              etiqueta="Minutos"
              ayuda="De 1 a 60."
              [error]="errores()['cuestionario.minutosParaResponder'] ?? null"
              #cq="pxCampo"
            >
              <input
                [id]="cq.idControl"
                [attr.aria-describedby]="cq.idDescripcion"
                type="number"
                min="1"
                max="60"
                data-testid="minutos-candado"
                [value]="c.minutosParaResponder"
                (input)="set({ minutosParaResponder: valorDe($event) })"
              />
            </px-campo>
          }
          <label class="flex min-h-11 items-center gap-2">
            <input
              type="radio"
              name="tiempo-candado"
              data-testid="candado-sin-limite"
              [checked]="c.sinLimiteCandado"
              (change)="set({ sinLimiteCandado: true })"
            />
            Sin límite, hasta que termine el reto
          </label>
        </fieldset>
        @if (c.sinLimiteCandado) {
          <px-aviso variante="advertencia">
            Después de escanear, se podrá responder desde otro lugar.
          </px-aviso>
        }
      } @else if (circula()) {
        <px-aviso variante="advertencia" data-testid="aviso-whatsapp">
          La palabra puede circular por WhatsApp. Te conviene pedir que escaneen el QR.
        </px-aviso>
      }
      @if (c.variante === 'clave') {
        <label class="flex items-start gap-2">
          <input
            type="checkbox"
            class="mt-1"
            data-testid="abre-operador"
            aria-describedby="ayuda-operador"
            [checked]="c.abreOperador"
            (change)="set({ abreOperador: !c.abreOperador })"
          />
          <span>
            <span class="font-semibold">La abre el operador</span>
            <span id="ayuda-operador" class="text-muted block text-secundario">
              Se puede escribir recién cuando alguien la abre en Mis pantallas, por 5 minutos.
              @if (c.candadoQr) {
                El QR también aparece recién ahí.
              }
            </span>
          </span>
        </label>
      }
      <px-campo
        etiqueta="Lugar"
        [opcional]="!pideLugar()"
        [ayuda]="
          pideLugar()
            ? 'Las pantallas de este lugar ' +
              (c.candadoQr ? 'muestran el QR.' : 'avisan cuándo escribir la palabra.')
            : 'Para que la app diga dónde es.'
        "
        [error]="errores()['lugarId'] ?? null"
        #cl="pxCampo"
      >
        <select
          [id]="cl.idControl"
          [attr.aria-describedby]="cl.idDescripcion"
          data-testid="lugar-cuestionario"
          (change)="form.set({ ...form(), lugarId: valorDe($event) })"
        >
          <option value="">{{ pideLugar() ? 'Elige un lugar' : 'Ninguno' }}</option>
          @for (l of contexto().lugares; track l.id) {
            <option [value]="l.id" [selected]="form().lugarId === l.id">{{ l['nombre'] }}</option>
          }
        </select>
      </px-campo>
    </pnl-seccion>
  `,
})
export class RetoCuestionarioComponent {
  readonly form = model.required<FormularioReto>();
  readonly contexto = input.required<ContextoRetos>();
  readonly errores = input.required<Readonly<Record<string, string | null>>>();

  protected readonly variantes = VARIANTES_CUESTIONARIO;
  protected readonly nombres = NOMBRES_VARIANTE;
  protected readonly valorDe = valorDe;
  protected readonly datos = computed(() => this.form().cuestionario);
  protected readonly tiempos = TIEMPOS;
  protected readonly esperas = ESPERAS;
  protected readonly pideLugar = computed(
    () =>
      hasCandado(this.form()) || (this.datos().variante === 'clave' && this.datos().abreOperador),
  );
  protected readonly circula = computed(
    () => this.datos().variante === 'clave' && Number(this.form().puntos) > PUNTOS_SIN_CANDADO,
  );

  protected set(cambios: Partial<FormularioCuestionario>): void {
    this.form.set({ ...this.form(), cuestionario: { ...this.datos(), ...cambios } });
  }

  protected setVariante(variante: VarianteCuestionario): void {
    this.set({ variante });
  }
}
