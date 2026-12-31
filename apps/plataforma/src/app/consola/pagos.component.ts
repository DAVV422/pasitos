import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import {
  formatMonto,
  getDiaBolivia,
  getTextoSaldo,
  METODOS_PAGO,
  NOMBRES_TIPO_PAGO,
  toCentavos,
  type MonedaPlan,
  type SaldoPago,
} from '@pasitos/dominio';
import { esquemaRegistrarPago } from '@pasitos/dominio/esquemas';
import {
  AvisosService,
  ConfirmacionService,
  getMensajeError,
  PanelLateralComponent,
  valorDe,
} from '@pasitos/panel';
import {
  AvisoComponent,
  BotonDirective,
  CampoComponent,
  ChipComponent,
  FechaDirective,
} from '@pasitos/ui';
import { ErrorApi } from '@pasitos/web-core';
import { usePermisosConsola } from './consola.layout';
import type { PagoFila } from './planes';
import { PlataformaApi } from './plataforma-api.service';

type Cobro = { readonly precioAcordado: string | null; readonly moneda: MonedaPlan | null };

/** El saldo y los pagos de una suscripción o de un extra: cada uno tiene los suyos (HU-M509 §2). */
@Component({
  selector: 'plt-pagos',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AvisoComponent,
    BotonDirective,
    CampoComponent,
    ChipComponent,
    FechaDirective,
    PanelLateralComponent,
  ],
  template: `
    <div class="mt-3 flex flex-col gap-2">
      <p data-testid="saldo">
        {{ textoSaldo() }}
        @if (falta(); as monto) {
          · <b>Falta {{ monto }}</b>
        }
      </p>
      @if (pagos().length > 0) {
        <details>
          <summary class="min-h-11 cursor-pointer font-bold">Pagos ({{ pagos().length }})</summary>
          <ul class="flex flex-col gap-3">
            @for (p of pagos(); track p.id) {
              <li class="flex flex-wrap items-center gap-2">
                <span>
                  {{ fecha(p.pagadoEl) }} · {{ nombresTipo[p.tipo] }}
                  @if (p.monto) {
                    · {{ textoMonto(p.monto, p.moneda) }}
                  }
                  @if (p.metodo) {
                    · {{ metodos[p.metodo] }}
                  }
                  @if (p.referencia) {
                    · {{ p.referencia }}
                  }
                  <span class="text-muted block text-secundario">
                    Registrado por {{ p.registradoPor }}
                    @if (p.motivo) {
                      · {{ p.motivo }}
                    }
                    @if (p.nota) {
                      · {{ p.nota }}
                    }
                    @if (p.anulado; as a) {
                      · Anulado por {{ a.por }}: {{ a.motivo }}
                    }
                  </span>
                </span>
                @if (p.anulado) {
                  <px-chip variante="atenuado">Anulado</px-chip>
                } @else if (permisos.puedeEscribir()) {
                  <button
                    type="button"
                    pxBoton="secundario"
                    [chico]="true"
                    [attr.aria-label]="
                      'Anular ' + nombresTipo[p.tipo] + ' del ' + fecha(p.pagadoEl)
                    "
                    (click)="annul(p)"
                  >
                    Anular
                  </button>
                }
              </li>
            }
          </ul>
        </details>
      }
      @if (permisos.puedeEscribir()) {
        <div class="flex flex-wrap gap-2">
          <button type="button" pxBoton="secundario" [chico]="true" (click)="open('pago')">
            Registrar pago
          </button>
          @if (hayPagado()) {
            <button type="button" pxBoton="secundario" [chico]="true" (click)="open('devolucion')">
              Devolver
            </button>
          }
          @if (falta()) {
            <button type="button" pxBoton="secundario" [chico]="true" (click)="settle()">
              Marcar como pagada
            </button>
          }
        </div>
      }
      @if (mensaje(); as texto) {
        <px-aviso variante="peligro">{{ texto }}</px-aviso>
      }
    </div>

    @if (permisos.puedeEscribir()) {
      <pnl-panel-lateral
        [titulo]="panel() === 'devolucion' ? 'Registrar una devolución' : 'Registrar un pago'"
        [abierto]="!!panel()"
        [guardando]="enviando()"
        textoGuardar="Registrar"
        (guardar)="submit()"
        (cerrado)="panel.set(null)"
      >
        @if (panel()) {
          <p class="text-muted text-secundario">
            {{ concepto() }}. Registrarlo no cambia la suscripción ni sus fechas.
          </p>
          <px-campo etiqueta="Monto" [error]="errores()['monto'] ?? null" #cp="pxCampo">
            <div class="flex flex-wrap gap-3">
              <input
                class="px-control max-w-44"
                name="monto"
                inputmode="decimal"
                autocomplete="off"
                [id]="cp.idControl"
                [attr.aria-describedby]="cp.idDescripcion"
                [value]="monto()"
                (input)="monto.set(valorDe($event))"
              />
              <select
                class="px-control max-w-28"
                name="moneda-pago"
                aria-label="Moneda"
                (change)="moneda.set(valorDe($event) === 'USD' ? 'USD' : 'BOB')"
              >
                <option value="BOB" [selected]="moneda() === 'BOB'">Bs</option>
                <option value="USD" [selected]="moneda() === 'USD'">USD</option>
              </select>
            </div>
          </px-campo>
          @if (acordado().moneda && acordado().moneda !== moneda()) {
            <px-aviso variante="info">
              Es otra moneda que la acordada: se muestra aparte y no se convierte.
            </px-aviso>
          }
          <px-campo etiqueta="Método" [error]="errores()['metodo'] ?? null" #ct="pxCampo">
            <select
              name="metodo"
              [id]="ct.idControl"
              [attr.aria-describedby]="ct.idDescripcion"
              (change)="metodo.set(valorDe($event))"
            >
              <option value="" [selected]="!metodo()">Elige cómo se pagó</option>
              @for (m of listaMetodos; track m[0]) {
                <option [value]="m[0]" [selected]="metodo() === m[0]">{{ m[1] }}</option>
              }
            </select>
          </px-campo>
          <px-campo etiqueta="Fecha" [error]="errores()['pagadoEl'] ?? null" #cf="pxCampo">
            <input
              name="pagado-el"
              [id]="cf.idControl"
              [attr.aria-describedby]="cf.idDescripcion"
              [pxFecha]="pagadoEl()"
              (fecha)="pagadoEl.set($event)"
            />
          </px-campo>
          <px-campo
            etiqueta="Referencia"
            ayuda="El número del comprobante. El dueño lo ve."
            [opcional]="true"
            [error]="errores()['referencia'] ?? null"
            #cr="pxCampo"
          >
            <input
              name="referencia"
              maxlength="120"
              autocomplete="off"
              [id]="cr.idControl"
              [attr.aria-describedby]="cr.idDescripcion"
              [value]="referencia()"
              (input)="referencia.set(valorDe($event))"
            />
          </px-campo>
          @if (panel() === 'devolucion') {
            <px-campo
              etiqueta="Motivo"
              ayuda="Interno: el dueño no lo ve."
              [error]="errores()['motivo'] ?? null"
              #cv="pxCampo"
            >
              <textarea
                name="motivo-devolucion"
                rows="3"
                maxlength="300"
                [id]="cv.idControl"
                [attr.aria-describedby]="cv.idDescripcion"
                [value]="motivo()"
                (input)="motivo.set(valorDe($event))"
              ></textarea>
            </px-campo>
          }
          <px-campo
            etiqueta="Nota"
            ayuda="Interna: el dueño no la ve."
            [opcional]="true"
            [error]="errores()['nota'] ?? null"
            #cn="pxCampo"
          >
            <input
              name="nota"
              maxlength="300"
              [id]="cn.idControl"
              [attr.aria-describedby]="cn.idDescripcion"
              [value]="nota()"
              (input)="nota.set(valorDe($event))"
            />
          </px-campo>
          @if (errorPanel(); as texto) {
            <px-aviso variante="peligro">{{ texto }}</px-aviso>
          }
        }
      </pnl-panel-lateral>
    }
  `,
})
export class PagosComponent {
  private readonly api = inject(PlataformaApi);
  private readonly avisos = inject(AvisosService);
  private readonly confirmacion = inject(ConfirmacionService);
  protected readonly permisos = usePermisosConsola();

  readonly suscripcionId = input.required<string>();
  /** Vacío: los de la suscripción. */
  readonly extraId = input<string | null>(null);
  readonly concepto = input.required<string>();
  readonly acordado = input.required<Cobro>();
  readonly pagos = input.required<readonly PagoFila[]>();
  readonly saldo = input.required<SaldoPago>();
  readonly cambio = output<void>();

  protected readonly panel = signal<'pago' | 'devolucion' | null>(null);
  protected readonly enviando = signal(false);
  protected readonly mensaje = signal<string | null>(null);
  protected readonly errorPanel = signal<string | null>(null);
  protected readonly errores = signal<Readonly<Record<string, string>>>({});
  protected readonly monto = signal('');
  protected readonly moneda = signal<MonedaPlan>('BOB');
  protected readonly metodo = signal('');
  protected readonly pagadoEl = signal('');
  protected readonly referencia = signal('');
  protected readonly motivo = signal('');
  protected readonly nota = signal('');
  /** Una por formulario abierto: reintentar no lo registra dos veces. */
  private clave = '';

  protected readonly metodos = METODOS_PAGO;
  protected readonly listaMetodos = Object.entries(METODOS_PAGO);
  protected readonly nombresTipo = NOMBRES_TIPO_PAGO;
  protected readonly textoMonto = formatMonto;
  protected readonly valorDe = valorDe;
  protected readonly fecha = (dia: string) => dia.split('-').reverse().join('/');

  protected readonly textoSaldo = computed(() => getTextoSaldo(this.acordado(), this.saldo()));
  protected readonly falta = computed(() => {
    const { pendiente } = this.saldo();
    const { moneda } = this.acordado();
    return pendiente && moneda && toCentavos(pendiente) > 0 ? formatMonto(pendiente, moneda) : null;
  });
  protected readonly hayPagado = computed(() =>
    this.saldo().pagado.some((p) => toCentavos(p.monto) > 0),
  );

  protected open(panel: 'pago' | 'devolucion'): void {
    const { pendiente } = this.saldo();
    this.clave = crypto.randomUUID();
    this.errores.set({});
    this.errorPanel.set(null);
    this.moneda.set(this.acordado().moneda ?? 'BOB');
    this.monto.set(panel === 'pago' && this.falta() ? (pendiente ?? '').replace('.', ',') : '');
    this.metodo.set('');
    this.pagadoEl.set(getDiaBolivia(new Date()));
    this.referencia.set('');
    this.motivo.set('');
    this.nota.set('');
    this.panel.set(panel);
  }

  protected async submit(aceptaRepetida = false): Promise<void> {
    const tipo = this.panel();
    if (!tipo || this.enviando()) return;
    const datos = esquemaRegistrarPago.safeParse({
      tipo,
      extraId: this.extraId(),
      monto: this.monto().trim(),
      moneda: this.moneda(),
      metodo: this.metodo(),
      pagadoEl: this.pagadoEl(),
      referencia: this.referencia().trim() || null,
      nota: this.nota().trim() || null,
      ...(tipo === 'devolucion' ? { motivo: this.motivo() } : { aceptaRepetida }),
    });
    if (!datos.success) {
      this.errores.set(
        Object.fromEntries(datos.error.issues.map((i) => [String(i.path[0]), i.message])),
      );
      return;
    }
    this.errores.set({});
    this.errorPanel.set(null);
    this.enviando.set(true);
    let repetida: string | null = null;
    try {
      await this.api.createPago(this.suscripcionId(), datos.data, this.clave);
      this.panel.set(null);
      this.avisos.ok(tipo === 'pago' ? 'Registramos el pago.' : 'Registramos la devolución.');
      this.cambio.emit();
    } catch (error) {
      if (error instanceof ErrorApi && error.code === 'REFERENCIA_REPETIDA') {
        repetida = error.detail;
      } else {
        const campos = error instanceof ErrorApi ? error.errors : [];
        this.errores.set(Object.fromEntries(campos.map((e) => [e.field, e.message])));
        this.errorPanel.set(campos.length > 0 ? null : getMensajeError(error));
      }
    } finally {
      this.enviando.set(false);
    }
    if (repetida === null) return;
    const igual = await this.confirmacion.confirm({
      titulo: '¿Registrarlo igual?',
      texto: repetida,
      aceptar: 'Registrar igual',
    });
    if (igual) await this.submit(true);
  }

  protected async settle(): Promise<void> {
    const motivo = await this.confirmacion.askMotivo({
      titulo: '¿Marcar como pagada?',
      texto: `Cierra el saldo sin registrar dinero. Quedaba ${this.falta() ?? ''}.`,
      aceptar: 'Marcar como pagada',
      minimo: 5,
      maximo: 300,
    });
    if (motivo === null) return;
    const clave = crypto.randomUUID();
    await this.run('Marcada como pagada.', () =>
      this.api.createPago(
        this.suscripcionId(),
        { tipo: 'saldado', extraId: this.extraId(), motivo },
        clave,
      ),
    );
  }

  protected async annul(pago: PagoFila): Promise<void> {
    const motivo = await this.confirmacion.askMotivo({
      titulo: '¿Anular este registro?',
      texto:
        'Es para un error de carga. Deja de contar y queda en la lista. Si le devolviste dinero al cliente, usa Devolver.',
      aceptar: 'Anular',
      peligro: true,
      minimo: 5,
      maximo: 300,
    });
    if (motivo === null) return;
    await this.run('Anulado.', () => this.api.annulPago(pago.id, motivo));
  }

  private async run(exito: string, paso: () => Promise<unknown>): Promise<void> {
    if (this.enviando()) return;
    this.enviando.set(true);
    this.mensaje.set(null);
    try {
      await paso();
      this.avisos.ok(exito);
      this.cambio.emit();
    } catch (error) {
      this.mensaje.set(getMensajeError(error));
    } finally {
      this.enviando.set(false);
    }
  }
}
