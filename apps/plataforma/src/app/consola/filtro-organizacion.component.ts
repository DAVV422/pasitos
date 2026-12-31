import {
  ChangeDetectionStrategy,
  Component,
  inject,
  input,
  type OnDestroy,
  type OnInit,
  output,
  signal,
} from '@angular/core';
import { valorDe } from '@pasitos/panel';
import { PlataformaApi, type OrganizacionFila } from './plataforma-api.service';

const ESPERA_MS = 300;

/** Filtrar por organización en una lista de la consola: se escribe y se elige de las sugerencias. */
@Component({
  selector: 'plt-filtro-organizacion',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'contents' },
  template: `
    <input
      type="search"
      class="md:min-w-64"
      list="organizaciones-filtro"
      aria-label="Organización"
      placeholder="Todas las organizaciones"
      autocomplete="off"
      [value]="texto()"
      (input)="search(valorDe($event))"
    />
    <datalist id="organizaciones-filtro">
      @for (o of organizaciones(); track o.id) {
        <option [value]="getTexto(o)"></option>
      }
    </datalist>
  `,
})
export class FiltroOrganizacionComponent implements OnInit, OnDestroy {
  private readonly api = inject(PlataformaApi);

  /** La que ya venía elegida (en la URL): se muestra cuál es. */
  readonly inicial = input<string | null>(null);
  readonly elegida = output<string | null>();

  protected readonly texto = signal('');
  protected readonly organizaciones = signal<readonly OrganizacionFila[]>([]);
  protected readonly valorDe = valorDe;
  private espera: ReturnType<typeof setTimeout> | undefined;

  ngOnInit(): void {
    void this.load();
    void this.loadInicial();
  }

  ngOnDestroy(): void {
    clearTimeout(this.espera);
  }

  protected getTexto(o: { readonly nombre: string; readonly slug: string }): string {
    return `${o.nombre} (${o.slug})`;
  }

  /** Al elegir una de la lista (o vaciar el campo) se filtra; mientras escribe, se buscan. */
  protected search(texto: string): void {
    this.texto.set(texto);
    clearTimeout(this.espera);
    const elegida = this.organizaciones().find((o) => this.getTexto(o) === texto);
    if (elegida || texto === '') {
      this.elegida.emit(elegida?.id ?? null);
      return;
    }
    this.espera = setTimeout(() => void this.load(texto), ESPERA_MS);
  }

  private async load(texto = ''): Promise<void> {
    // Si falla, el filtro queda sin sugerencias; la lista sigue andando.
    const pagina = await this.api.listOrganizaciones({ q: texto.trim() }).catch(() => null);
    if (pagina) this.organizaciones.set(pagina.items);
  }

  private async loadInicial(): Promise<void> {
    const id = this.inicial();
    if (!id) return;
    const organizacion = await this.api.getOrganizacion(id).catch(() => null);
    if (organizacion && this.texto() === '') this.texto.set(this.getTexto(organizacion));
  }
}
