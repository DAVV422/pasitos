import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  signal,
} from '@angular/core';
import { ContextoEventoService, getMensajeError } from '@pasitos/panel';
import { BotonDirective, EncabezadoPaginaComponent } from '@pasitos/ui';
import { ErrorApi } from '@pasitos/web-core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { AccesoPuertaComponent } from './acceso-puerta.component';
import { EventoActualService } from './evento.layout';
import { PuertaAlertasComponent } from './puerta-alertas.component';
import {
  PuertaApi,
  type AlertaPuerta,
  type FichaPuerta,
  type LoQueSeHizo,
} from './puerta-api.service';
import { PuertaBuscadorService } from './puerta-buscador.service';
import { PuertaBusquedaComponent } from './puerta-busqueda.component';
import { PuertaEnVivoService } from './puerta-en-vivo.service';
import { PuertaEscanerComponent } from './puerta-escaner.component';
import { PuertaFichaComponent } from './puerta-ficha.component';
import { PuertaMotivoComponent } from './puerta-motivo.component';
import { type ModoPuerta } from './puerta-vista';
import { RegistroPuertaComponent } from './registro-puerta.component';
import { SacarDelEventoComponent, type PersonaASacar } from './sacar-del-evento.component';

const VOLVER_MS = 2_000;

/**
 * La vista **Puerta** (HU-301 §5, mockups PU1–PU3), pensada para el celular del registrador:
 * escanear *Mi entrada* o buscar por nombre, ver la ficha y marcar presente. La meta es de unos
 * 5 s por persona: después de marcar, vuelve sola a buscar.
 */
@Component({
  selector: 'adm-puerta-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    style: '--alto-control: 48px; --alto-boton: 52px; --radio-control: 12px',
  },
  providers: [PuertaBuscadorService, PuertaEnVivoService],
  imports: [
    AccesoPuertaComponent,
    BotonDirective,
    EncabezadoPaginaComponent,
    PuertaAlertasComponent,
    PuertaBusquedaComponent,
    PuertaEscanerComponent,
    PuertaFichaComponent,
    PuertaMotivoComponent,
    RegistroPuertaComponent,
    RouterLink,
    SacarDelEventoComponent,
  ],
  template: `
    <section class="mx-auto flex w-full max-w-md flex-col gap-4">
      <px-encabezado-pagina titulo="Puerta">
        @if (resumen(); as r) {
          <p class="text-muted text-secundario" aria-live="polite" data-testid="contador">
            <b class="text-text text-destacado">{{ r.presentes }}</b>
            {{ r.presentes === 1 ? 'presente' : 'presentes' }} de {{ r.total }}
          </p>
        }
      </px-encabezado-pagina>
      @if (verificaCi()) {
        <a pxBoton="secundario" routerLink="../carnets">Verificar carnet</a>
      }
      @if (autoregistro()) {
        <!-- HU-319: el QR rotativo asignado a esta persona. -->
        <a pxBoton="secundario" routerLink="activar">Activar cuentas con mi QR</a>
      }
      @if (alertas().length > 0) {
        <adm-puerta-alertas
          [alertas]="alertas()"
          [actualId]="alertaActual()?.id"
          [zona]="zona()"
          [puedeAjustar]="puedeDeshacer()"
          (atender)="attend($event)"
        />
      }
      @if (resumen()?.registrosRestantes !== null && resumen()?.registrosRestantes !== undefined) {
        <p class="text-muted text-secundario">
          Te quedan {{ resumen()?.registrosRestantes }} registros en la puerta.
        </p>
      }

      @switch (modo()) {
        @case ('registrar') {
          <adm-registro-puerta
            [eventoId]="eventoId()"
            [restantes]="resumen()?.registrosRestantes ?? null"
            (registrada)="onRegistrada($event)"
            (elegida)="open($event)"
            (cancelado)="reset()"
          />
        }
        @case ('acceso') {
          @if (ficha(); as f) {
            <adm-acceso-puerta
              [ficha]="f"
              [zonaHoraria]="zona()"
              [avisoVinculado]="avisoVinculado()"
              [alertaId]="revinculando()"
              (listo)="afterAcceso()"
            />
          }
        }
        @case ('ficha') {
          @if (ficha(); as f) {
            <adm-puerta-ficha
              [ficha]="f"
              [eventoId]="eventoId()"
              [zona]="zona()"
              [alerta]="alertaActual()"
              [loQueSeHizo]="loQueSeHizo()"
              [marcando]="marcando()"
              [error]="error()"
              [esRegistrador]="esRegistrador()"
              [puedeAjustar]="puedeDeshacer()"
              [puedeVerFotos]="puedeVerFotos()"
              (marcar)="register($event)"
              (deshacer)="deshaciendo.set(true)"
              (readmitir)="readmitiendo.set(true)"
              (sacar)="sacando.set($event)"
              (generarAcceso)="setModo('acceso')"
              (revincular)="revincular($event)"
              (descartar)="descartando.set(true)"
              (derivar)="derive($event)"
              (volver)="reset()"
            />
          }
        }
        @case ('escanear') {
          <adm-puerta-escaner
            [error]="error()"
            (leido)="onLeido($event)"
            (buscar)="setModo('buscar')"
            (cancelado)="reset()"
          />
        }
        @default {
          <adm-puerta-busqueda
            [modo]="modo()"
            [consulta]="buscador.consulta()"
            [resultados]="buscador.resultados()"
            [buscando]="buscador.buscando()"
            [registroAbierto]="registroAbierto()"
            [error]="error()"
            (modoElegido)="setModo($event)"
            (consultar)="buscador.setConsulta($event, error.set)"
            (elegir)="open($event)"
          />
        }
      }
    </section>

    <adm-puerta-motivo
      titulo="Descartar el aviso"
      accion="Descartar"
      etiqueta="Nota"
      ayuda="Por ejemplo: reconoce el cambio, era su tablet."
      [maximo]="500"
      [abierto]="descartando()"
      [(texto)]="nota"
      (aceptar)="discard()"
      (cerrado)="descartando.set(false)"
    />

    <adm-sacar-del-evento
      [persona]="sacando()"
      [eventoId]="eventoId()"
      [zonaHoraria]="zona()"
      (cerrado)="sacando.set(null)"
      (sacada)="onSacada()"
    />

    <adm-puerta-motivo
      titulo="Volver a admitir"
      accion="Volver a admitir"
      explicacion="Vuelve al estado que tenía y podrá participar otra vez. Los retos anulados no se devuelven: si corresponde, haz un ajuste."
      [cargando]="marcando()"
      [abierto]="readmitiendo()"
      [(texto)]="motivo"
      (aceptar)="readmitir()"
      (cerrado)="readmitiendo.set(false)"
    />

    <adm-puerta-motivo
      titulo="Deshacer el check-in"
      accion="Deshacer"
      explicacion="Se restan los puntos de bienvenida y la persona vuelve a «registrado»."
      [peligro]="true"
      [cargando]="marcando()"
      [abierto]="deshaciendo()"
      [(texto)]="motivo"
      (aceptar)="undo()"
      (cerrado)="deshaciendo.set(false)"
    />
  `,
})
export class PuertaPage {
  private readonly api = inject(PuertaApi);
  protected readonly buscador = inject(PuertaBuscadorService);
  private readonly enVivo = inject(PuertaEnVivoService);
  private readonly actual = inject(EventoActualService);
  private readonly contexto = inject(ContextoEventoService);

  protected readonly verificaCi = computed(
    () => this.actual.evento()?.reglas.verificacionCiActiva === true,
  );
  protected readonly autoregistro = computed(
    () => this.actual.evento()?.reglas.autoregistroActivo === true,
  );
  protected readonly modo = signal<ModoPuerta>('inicio');
  protected readonly resumen = this.enVivo.resumen;
  protected readonly ficha = signal<FichaPuerta | null>(null);
  protected readonly marcando = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly deshaciendo = signal(false);
  protected readonly motivo = signal('');
  /** HU-M204: sacar, volver a admitir y *Lo que se hizo*. */
  protected readonly sacando = signal<PersonaASacar | null>(null);
  protected readonly readmitiendo = signal(false);
  protected readonly loQueSeHizo = signal<readonly LoQueSeHizo[]>([]);
  protected readonly avisoVinculado = this.enVivo.avisoVinculado;
  /** HU-305: los *No fui yo* abiertos, el que se atiende y la nota al descartar. */
  protected readonly alertas = this.enVivo.alertas;
  protected readonly alertaActual = signal<AlertaPuerta | null>(null);
  protected readonly revinculando = signal<string | null>(null);
  protected readonly descartando = signal(false);
  protected readonly nota = signal('');
  protected readonly esRegistrador = computed(() => this.contexto.rol() === 'registrador');
  /** Cómo se llegó a la ficha: el método del check-in. */
  private metodo: 'escaneo_entrada' | 'busqueda' = 'busqueda';
  private volver: ReturnType<typeof setTimeout> | undefined;
  private leyendo = false;

  protected readonly puedeDeshacer = computed(() => this.contexto.canDo('puntos.ajustar'));
  /** HU-324: la sección *Fotos* de la ficha, para dueño y coorganizador. */
  protected readonly puedeVerFotos = computed(() => this.contexto.canDo('bitacora.read'));
  /** HU-303: con el registro activo y cupo. */
  protected readonly registroAbierto = computed(
    () =>
      this.actual.evento()?.reglas.registroPuertaActivo !== false &&
      this.resumen()?.registrosRestantes !== 0,
  );
  protected readonly eventoId = computed(() => this.actual.evento()?.id ?? '');
  protected readonly zona = computed(() => this.actual.evento()?.zonaHoraria ?? 'America/La_Paz');

  constructor() {
    // HU-318: *Ver persona* desde Alertas abre su ficha.
    const asistente = inject(ActivatedRoute).snapshot.queryParamMap.get('asistente');
    if (asistente) void this.open(asistente);
    // HU-M204: si otra persona del equipo la saca o la vuelve a admitir, la ficha se actualiza.
    this.enVivo.onSacadaOReadmitida((asistenteId) => {
      const ficha = this.ficha();
      if (ficha && asistenteId === ficha.id) void this.reloadFicha(ficha.id);
    });
    effect(() => {
      const id = this.ficha()?.id;
      this.loQueSeHizo.set([]);
      if (id) void this.loadLoQueSeHizo(id);
    });
    inject(DestroyRef).onDestroy(() => clearTimeout(this.volver));
  }

  protected setModo(modo: ModoPuerta): void {
    this.error.set(null);
    this.modo.set(modo);
    if (modo === 'buscar') {
      queueMicrotask(() =>
        document.querySelector<HTMLInputElement>('input[type="search"]')?.focus(),
      );
    }
  }

  protected reset(): void {
    clearTimeout(this.volver);
    this.alertaActual.set(null);
    this.revinculando.set(null);
    this.ficha.set(null);
    this.error.set(null);
    this.buscador.clear();
    this.modo.set('inicio');
  }

  /** Hace un paso y, si falla, deja el error a la vista. Devuelve si salió bien. */
  private async run(paso: () => Promise<unknown>): Promise<boolean> {
    try {
      await paso();
      return true;
    } catch (error) {
      this.error.set(getMensajeError(error));
      return false;
    }
  }

  protected async onLeido(texto: string): Promise<void> {
    if (this.leyendo) return;
    this.leyendo = true;
    this.error.set(null);
    await this.run(async () => {
      this.metodo = 'escaneo_entrada';
      this.ficha.set(await this.api.scanEntrada(this.eventoId(), texto));
      this.modo.set('ficha');
    });
    this.leyendo = false;
  }

  /** Tomar el aviso: se abre la ficha con el historial de dispositivos a la vista. */
  protected async attend(alerta: AlertaPuerta): Promise<void> {
    this.error.set(null);
    await this.run(async () => {
      await this.api.attendAlerta(alerta.id);
      this.alertaActual.set(alerta);
      if (alerta.asistente) {
        this.ficha.set(await this.api.getFicha(alerta.asistente.id));
        this.modo.set('ficha');
      }
    });
    void this.enVivo.loadAlertas();
  }

  /** Revincular: el acceso nuevo con el motivo ya elegido; el aviso se cierra al vincular. */
  protected async revincular(alerta: AlertaPuerta): Promise<void> {
    await this.run(async () => {
      await this.api.resolveAlerta(alerta.id, { resolucion: 'revincular' });
      this.revinculando.set(alerta.id);
      this.modo.set('acceso');
    });
  }

  protected async discard(): Promise<void> {
    const alerta = this.alertaActual();
    if (!alerta) return;
    const nota = this.nota().trim();
    const listo = await this.run(() =>
      this.api.resolveAlerta(alerta.id, { resolucion: 'descartar', nota }),
    );
    this.descartando.set(false);
    if (listo) {
      this.nota.set('');
      this.closeAlerta();
    }
  }

  protected async derive(alerta: AlertaPuerta): Promise<void> {
    if (await this.run(() => this.api.resolveAlerta(alerta.id, { resolucion: 'derivar' }))) {
      this.closeAlerta();
    }
  }

  private closeAlerta(): void {
    this.alertaActual.set(null);
    void this.enVivo.loadAlertas();
  }

  protected afterAcceso(): void {
    this.reset();
    void this.enVivo.loadAlertas();
  }

  /** La persona nueva ya está presente: su ficha, con *Generar QR de asistente* a mano. */
  protected onRegistrada(ficha: FichaPuerta): void {
    this.ficha.set(ficha);
    this.modo.set('ficha');
    void this.enVivo.loadResumen();
    queueMicrotask(() =>
      document.querySelector<HTMLElement>('[data-testid="generar-qr"]')?.focus(),
    );
  }

  protected async open(asistenteId: string): Promise<void> {
    this.error.set(null);
    await this.run(async () => {
      this.metodo = 'busqueda';
      this.ficha.set(await this.api.getFicha(asistenteId));
      this.modo.set('ficha');
    });
  }

  protected async register(ficha: FichaPuerta): Promise<void> {
    if (this.marcando()) return;
    this.marcando.set(true);
    this.error.set(null);
    try {
      const actualizada = await this.api.register(ficha.id, this.metodo);
      this.ficha.set(actualizada);
      this.enVivo.bumpPresentes(1);
      // Si ya tiene su celular vinculado, vuelve sola a buscar: la fila sigue.
      // Si no tiene celular vinculado, deja la ficha abierta para generar su QR de asistente.
      if (actualizada.dispositivo) {
        this.volver = setTimeout(() => this.reset(), VOLVER_MS);
      }
    } catch (error) {
      if (error instanceof ErrorApi && error.code === 'CHECK_IN_YA_HECHO') {
        this.ficha.set(await this.api.getFicha(ficha.id).catch(() => ficha));
      } else {
        this.error.set(getMensajeError(error));
      }
    } finally {
      this.marcando.set(false);
    }
  }

  protected async undo(): Promise<void> {
    await this.runConMotivo(async (id, motivo) => {
      this.ficha.set(await this.api.undo(id, motivo));
      this.enVivo.bumpPresentes(-1);
    });
    this.deshaciendo.set(false);
  }

  /** Lo que pide un motivo: si sale bien, el motivo se borra; si no, queda para reintentar. */
  private async runConMotivo(paso: (id: string, motivo: string) => Promise<void>): Promise<void> {
    const ficha = this.ficha();
    if (!ficha || this.marcando()) return;
    this.marcando.set(true);
    if (await this.run(() => paso(ficha.id, this.motivo().trim()))) this.motivo.set('');
    this.marcando.set(false);
  }

  protected async onSacada(): Promise<void> {
    this.sacando.set(null);
    const ficha = this.ficha();
    if (ficha) await this.reloadFicha(ficha.id);
  }

  protected async readmitir(): Promise<void> {
    await this.runConMotivo(async (id, motivo) => {
      await this.api.readmitir(this.eventoId(), id, motivo);
      this.readmitiendo.set(false);
      await this.reloadFicha(id);
    });
    this.readmitiendo.set(false);
  }

  private async reloadFicha(id: string): Promise<void> {
    await this.run(async () => this.ficha.set(await this.api.getFicha(id)));
  }

  private async loadLoQueSeHizo(id: string): Promise<void> {
    const items = await this.api.listLoQueSeHizo(this.eventoId(), id).catch(() => []);
    if (this.ficha()?.id === id) this.loQueSeHizo.set(items);
  }
}
