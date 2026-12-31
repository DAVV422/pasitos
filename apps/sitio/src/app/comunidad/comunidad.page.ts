import { ChangeDetectionStrategy, Component, type OnInit, signal } from '@angular/core';
import { BotonDirective } from '@pasitos/ui';
import { ASISTENTES, submitFormulario, TURNSTILE_LLAVE_SITIO } from '../landing/contacto';
import { ALCANCE, COMPROMISOS, ENTRADAS, EVENTOS, TIPOS } from './textos';

/**
 * El plan Comunidad (HU-M515): los compromisos y la solicitud. Liviana como el formulario de contacto:
 * los campos son HTML y al enviar se leen del propio formulario.
 */
@Component({
  selector: 'sit-comunidad-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BotonDirective],
  host: { class: 'mx-auto flex w-full max-w-3xl flex-col gap-10' },
  template: `
    <header class="flex flex-col gap-3">
      <h1 class="text-titulo font-extrabold tracking-tight">Plan Comunidad</h1>
      <p class="text-destacado leading-relaxed">
        El plan Comunidad ofrece Pasitos <b>sin costo</b> a organizaciones que realizan eventos sin
        fines de lucro. Pasitos cubre los gastos de uso de la plataforma y, a cambio, la
        organización asume los siguientes compromisos.
      </p>
      <div class="flex">
        <a pxBoton="secundario" href="/comunidad#solicitud">Ir a la solicitud</a>
      </div>
    </header>

    <section class="flex flex-col gap-4" aria-labelledby="compromisos">
      <h2 id="compromisos" class="text-seccion font-extrabold">Compromisos del plan Comunidad</h2>
      <ol class="flex list-decimal flex-col gap-4 pl-5">
        @for (c of compromisos; track c.titulo) {
          <li class="leading-relaxed">
            <b>{{ c.titulo }}.</b> {{ c.texto }}
          </li>
        }
        <li class="leading-relaxed">
          <b>Protección de datos.</b> La organización registra únicamente a personas que se
          inscribieron o aceptaron participar, y utiliza sus datos solo para los fines del evento,
          conforme a los <a href="/terminos" class="underline">Términos</a> y a la
          <a href="/privacidad" class="underline">Política de privacidad</a> de Pasitos.
        </li>
      </ol>
    </section>

    <section class="flex flex-col gap-4" aria-labelledby="alcance">
      <h2 id="alcance" class="text-seccion font-extrabold">Alcance y vigencia</h2>
      <ul class="flex list-disc flex-col gap-3 pl-5">
        @for (a of alcance; track a.titulo) {
          <li class="leading-relaxed">
            <b>{{ a.titulo }}</b> {{ a.texto }}
          </li>
        }
      </ul>
    </section>

    <section
      id="solicitud"
      class="border-line bg-surface flex scroll-mt-14 flex-col gap-4 rounded-2xl border p-5 sm:p-6"
      aria-labelledby="titulo-solicitud"
    >
      <h2 id="titulo-solicitud" class="text-seccion font-extrabold">Solicitar el plan Comunidad</h2>
      @if (enviado()) {
        <p class="text-success text-destacado font-bold" role="status" data-testid="enviada">
          Recibimos tu solicitud. La revisaremos y te responderemos por correo lo más pronto
          posible. Si no encuentras nuestra respuesta, revisa la carpeta de correo no deseado.
        </p>
      } @else {
        <form class="flex flex-col gap-4" (submit)="send($event)" data-testid="comunidad-form">
          <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <label class="flex flex-col gap-1 sm:col-span-2"
              ><b class="text-secundario">Nombre de la organización</b>
              <input
                class="px-control"
                name="nombre"
                required
                minlength="2"
                maxlength="120"
                autocomplete="organization"
              />
              <span class="text-danger text-secundario">{{ errores()['nombre'] }}</span>
            </label>
            <label class="flex flex-col gap-1 sm:col-span-2"
              ><b class="text-secundario">Enlace a sus redes o a su página</b>
              <input
                class="px-control"
                name="enlace"
                required
                maxlength="300"
                inputmode="url"
                autocapitalize="none"
                placeholder="instagram.com/tu-comunidad"
              />
              <span class="text-danger text-secundario">{{ errores()['enlace'] }}</span>
            </label>
            <label class="flex flex-col gap-1"
              ><b class="text-secundario">Tu nombre</b>
              <input
                class="px-control"
                name="responsable"
                required
                minlength="2"
                maxlength="80"
                autocomplete="name"
              />
              <span class="text-danger text-secundario">{{ errores()['responsable'] }}</span>
            </label>
            <label class="flex flex-col gap-1"
              ><b class="text-secundario">Tu correo</b>
              <input
                class="px-control"
                name="email"
                type="email"
                required
                maxlength="254"
                autocomplete="email"
              />
              <span class="text-danger text-secundario">{{ errores()['email'] }}</span>
            </label>
            @for (s of selectores; track s.nombre) {
              <label class="flex flex-col gap-1"
                ><b class="text-secundario">{{ s.etiqueta }}</b>
                <select class="px-control mt-auto" [attr.name]="s.nombre" required>
                  <option value="">Elige uno</option>
                  @for (o of s.opciones; track o.valor) {
                    <option [value]="o.valor">{{ o.texto }}</option>
                  }
                </select>
                <span class="text-danger text-secundario">{{ errores()[s.nombre] }}</span>
              </label>
            }
          </div>
          <label class="flex flex-col gap-1"
            ><b class="text-secundario"
              >Comentario <span class="text-muted font-normal">(opcional)</span></b
            >
            <textarea class="px-control" name="comentario" maxlength="2000" rows="4"></textarea>
            <span class="text-danger text-secundario">{{ errores()['comentario'] }}</span>
          </label>
          <!-- La trampa: fuera de la vista de las personas; los robots la llenan. -->
          <input
            name="sitioWeb"
            class="sit-trampa"
            tabindex="-1"
            autocomplete="off"
            aria-hidden="true"
          />
          <label class="flex items-start gap-2">
            <input
              type="checkbox"
              name="aceptaCompromisos"
              required
              class="mt-1 h-5 w-5 shrink-0"
            />
            <span
              >Declaro que represento a esta organización y acepto los compromisos del plan
              Comunidad.</span
            >
          </label>
          <label class="flex items-start gap-2">
            <input type="checkbox" name="aceptaPrivacidad" required class="mt-1 h-5 w-5 shrink-0" />
            <span
              >Leí la
              <a href="/privacidad" target="_blank" rel="noopener" class="underline"
                >Política de privacidad</a
              >
              y acepto el uso de estos datos para gestionar la solicitud.</span
            >
          </label>
          <div id="sit-turnstile"></div>
          @if (error(); as e) {
            <p class="text-danger" role="alert">{{ e }}</p>
          }
          <div>
            <button type="submit" pxBoton class="w-full sm:w-auto" [cargando]="enviando()">
              Enviar la solicitud
            </button>
          </div>
        </form>
      }
    </section>
  `,
  styles: `
    .sit-trampa {
      position: absolute;
      left: -9999px;
    }
  `,
})
export class ComunidadPage implements OnInit {
  protected readonly compromisos = COMPROMISOS;
  protected readonly alcance = ALCANCE;
  protected readonly selectores = [
    { nombre: 'tipo', etiqueta: 'Tipo de organización', opciones: TIPOS },
    { nombre: 'entrada', etiqueta: 'La entrada a tus eventos', opciones: ENTRADAS },
    { nombre: 'asistentesAprox', etiqueta: 'Asistentes por evento', opciones: ASISTENTES },
    { nombre: 'eventosAnio', etiqueta: 'Eventos al año', opciones: EVENTOS },
  ];
  protected readonly enviando = signal(false);
  protected readonly enviado = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly errores = signal<Readonly<Record<string, string>>>({});

  ngOnInit(): void {
    if (TURNSTILE_LLAVE_SITIO && typeof document !== 'undefined') {
      void import('../landing/turnstile-widget').then((m) =>
        m.renderTurnstile(TURNSTILE_LLAVE_SITIO),
      );
    }
  }

  protected async send(evento: Event): Promise<void> {
    evento.preventDefault();
    const formulario = evento.target as HTMLFormElement;
    if (this.enviando() || !formulario.reportValidity()) return;
    this.enviando.set(true);
    this.error.set(null);
    this.errores.set({});
    const resultado = await submitFormulario('solicitudes-comunidad', formulario);
    this.enviando.set(false);
    this.enviado.set(resultado.ok);
    this.errores.set(resultado.campos ?? {});
    this.error.set(resultado.mensaje ?? null);
  }
}
