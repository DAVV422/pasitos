import { ChangeDetectionStrategy, Component, computed, input, model } from '@angular/core';
import { hasQr, isModoPorFranja, MODOS_QR } from '@pasitos/dominio';
import { NOMBRES_MODO_QR, ROTACIONES_QR } from '@pasitos/dominio/esquemas';
import { SeccionComponent, valorDe } from '@pasitos/panel';
import { AvisoComponent, CampoComponent } from '@pasitos/ui';
import type { ContextoRetos, FormularioReto } from './retos-vista';

/** La parte del formulario que depende del tipo de reto: la foto, quiénes lo dan o el QR. */
@Component({
  selector: 'adm-reto-como-se-completa',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AvisoComponent, CampoComponent, SeccionComponent],
  host: { class: 'contents' },
  template: `
    @if (form().tipo === 'foto') {
      <pnl-seccion titulo="La foto">
        <px-campo
          etiqueta="Qué foto pedir"
          ayuda="Lo que ve la persona. Por ejemplo: Una foto tuya con la mascota del stand."
          [error]="errores()['instruccionFoto'] ?? null"
          #ff1="pxCampo"
        >
          <input
            [id]="ff1.idControl"
            [attr.aria-describedby]="ff1.idDescripcion"
            maxlength="200"
            [value]="form().instruccionFoto"
            (input)="set('instruccionFoto', valorDe($event))"
          />
        </px-campo>
        <px-campo etiqueta="Desde dónde" #ff2="pxCampo">
          <select
            [id]="ff2.idControl"
            (change)="setFoto('permiteGaleria', valorDe($event) === 'si')"
          >
            <option value="si" [selected]="form().permiteGaleria">Cámara o galería</option>
            <option value="no" [selected]="!form().permiteGaleria">Solo la cámara</option>
          </select>
        </px-campo>
        <px-campo etiqueta="Autorización de uso" #ff3="pxCampo">
          <select [id]="ff3.idControl" (change)="setFoto('autorizacionUso', $any(valorDe($event)))">
            <option value="opcional" [selected]="form().autorizacionUso === 'opcional'">
              Opcional: la persona elige
            </option>
            <option value="requerida" [selected]="form().autorizacionUso === 'requerida'">
              Requerida
            </option>
          </select>
        </px-campo>
        @if (form().autorizacionUso === 'requerida') {
          <px-aviso variante="advertencia">
            Quien no quiera que su foto se use en redes no podrá participar de este reto. Úsalo en
            retos pensados para difusión, y revisa el texto con alguien de lo legal.
          </px-aviso>
        }
        <px-campo
          etiqueta="Intentos"
          ayuda="Cuántas veces puede volver a mandarla si se la rechazan. De 1 a 10."
          [error]="errores()['intentosMax'] ?? null"
          #ff4="pxCampo"
        >
          <input
            [id]="ff4.idControl"
            [attr.aria-describedby]="ff4.idDescripcion"
            type="number"
            min="1"
            max="10"
            [value]="form().intentosMax"
            (input)="set('intentosMax', valorDe($event))"
          />
        </px-campo>
        <fieldset class="flex flex-col gap-2">
          <legend class="mb-1 font-semibold">Quiénes revisan</legend>
          <p class="text-muted text-secundario">
            Además del dueño y los coorganizadores. Ven solo las fotos de este reto.
          </p>
          @for (m of contexto().revisores; track m.id) {
            <label class="flex items-center gap-2">
              <input
                type="checkbox"
                [checked]="form().responsables.includes(m.id)"
                (change)="toggleResponsable(m.id)"
              />
              {{ m.nombre }}
            </label>
          } @empty {
            <p class="text-muted text-secundario">Invita a alguien en Equipo para asignarlo.</p>
          }
          @if (errores()['responsables']; as e) {
            <p class="text-danger text-secundario" role="alert">{{ e }}</p>
          }
        </fieldset>
      </pnl-seccion>
    }
    @if (form().tipo === 'otorgado') {
      <!-- HU-415: quiénes lo dan desde su celular, por ejemplo en el stand. -->
      <pnl-seccion titulo="Quiénes lo dan">
        <fieldset class="flex flex-col gap-2">
          <legend class="sr-only">Quiénes lo dan</legend>
          <p class="text-muted text-secundario">
            Además del dueño y los coorganizadores. Lo dan desde su celular en
            <b>Dar un reto</b>, escaneando Mi entrada de la persona. Ven solo este reto.
          </p>
          @for (m of dadores(); track m.id) {
            <label class="flex items-center gap-2">
              <input
                type="checkbox"
                [checked]="form().responsables.includes(m.id)"
                (change)="toggleResponsable(m.id)"
              />
              {{ m.nombre }}
            </label>
          } @empty {
            <p class="text-muted text-secundario">
              Invita en Equipo a quien atiende el stand (por ejemplo, como Operador de stand) para
              asignarlo.
            </p>
          }
          @if (errores()['responsables']; as e) {
            <p class="text-danger text-secundario" role="alert">{{ e }}</p>
          }
        </fieldset>
      </pnl-seccion>
    }
    @if (hasQr(form())) {
      <pnl-seccion titulo="El QR">
        <fieldset class="flex flex-col gap-2">
          <legend class="mb-1 font-semibold">Modo del QR</legend>
          <div class="pnl-opciones">
            @for (modo of modos; track modo) {
              <label class="pnl-opcion">
                <input
                  type="radio"
                  name="modo"
                  [checked]="form().modoQr === modo"
                  (change)="set('modoQr', modo)"
                />
                <span class="pnl-opcion__titulo">{{ modoTexto(modo).titulo }}</span>
                <span class="pnl-opcion__detalle">{{ modoTexto(modo).cuando }}</span>
              </label>
            }
          </div>
        </fieldset>
        @if (form().modoQr === 'usos_limitados') {
          <!-- HU-M402 -->
          <px-campo
            etiqueta="Cuántos entran por tanda"
            ayuda="De 1 a 1000. Una tanda nueva empieza con Generar otro o al reanudar. Si el reto se usa una sola vez, alcanza con el tope de participaciones."
            [error]="errores()['usosLimite'] ?? null"
            #fu="pxCampo"
          >
            <input
              [id]="fu.idControl"
              [attr.aria-describedby]="fu.idDescripcion"
              type="number"
              min="1"
              max="1000"
              data-testid="usos-limite"
              [value]="form().usosLimite"
              (input)="set('usosLimite', valorDe($event))"
            />
          </px-campo>
          <px-aviso>
            Si el lugar tiene varias pantallas, cada una lleva su propia cuenta: con 2 pantallas
            entran hasta el doble.
          </px-aviso>
        }
        @if (isModoPorFranja(form().modoQr)) {
          <px-campo etiqueta="Cambia cada" #f3="pxCampo">
            <select
              [id]="f3.idControl"
              [attr.aria-describedby]="f3.idDescripcion"
              (change)="set('rotacionSegundos', valorDe($event))"
            >
              @for (s of rotaciones; track s) {
                <option [value]="s" [selected]="form().rotacionSegundos === '' + s">
                  {{ s }} segundos
                </option>
              }
            </select>
          </px-campo>
        }
        <px-campo
          etiqueta="Lugar"
          ayuda="Las pantallas de este lugar muestran el QR."
          [error]="errores()['lugarId'] ?? null"
          #f4="pxCampo"
        >
          <select
            [id]="f4.idControl"
            [attr.aria-describedby]="f4.idDescripcion"
            (change)="set('lugarId', valorDe($event))"
          >
            <option value="">Elige un lugar</option>
            @for (l of contexto().lugares; track l.id) {
              <option [value]="l.id" [selected]="form().lugarId === l.id">
                {{ l['nombre'] }}
              </option>
            }
          </select>
        </px-campo>
      </pnl-seccion>
    }
  `,
})
export class RetoComoSeCompletaComponent {
  readonly form = model.required<FormularioReto>();
  readonly contexto = input.required<ContextoRetos>();
  readonly errores = input.required<Readonly<Record<string, string | null>>>();

  protected readonly hasQr = hasQr;
  protected readonly isModoPorFranja = isModoPorFranja;
  protected readonly modos = MODOS_QR;
  protected readonly rotaciones = ROTACIONES_QR;
  protected readonly valorDe = valorDe;
  /** HU-415: quienes pueden dar un reto otorgado (un financiador no da puntos). */
  protected readonly dadores = computed(() =>
    this.contexto().revisores.filter((m) => m.rol !== 'financiador'),
  );

  protected modoTexto(modo: (typeof MODOS_QR)[number]) {
    return NOMBRES_MODO_QR[modo];
  }

  protected set(campo: keyof FormularioReto, valor: string): void {
    this.form.set({ ...this.form(), [campo]: valor } as FormularioReto);
  }

  protected setFoto<K extends 'permiteGaleria' | 'autorizacionUso'>(
    campo: K,
    valor: FormularioReto[K],
  ): void {
    this.form.set({ ...this.form(), [campo]: valor });
  }

  protected toggleResponsable(id: string): void {
    const actuales = this.form().responsables;
    this.form.set({
      ...this.form(),
      responsables: actuales.includes(id) ? actuales.filter((r) => r !== id) : [...actuales, id],
    });
  }
}
