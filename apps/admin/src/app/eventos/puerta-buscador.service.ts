import { DestroyRef, inject, Injectable, signal } from '@angular/core';
import { getMensajeError } from '@pasitos/panel';
import { EventoActualService } from './evento.layout';
import { PuertaApi, type ResultadoBusqueda } from './puerta-api.service';
import { LETRAS_BUSQUEDA } from './puerta-vista';

const ESPERA_BUSQUEDA_MS = 250;

/** La búsqueda de *Puerta*: espera a que se deje de escribir y descarta lo que llega tarde. */
@Injectable()
export class PuertaBuscadorService {
  private readonly api = inject(PuertaApi);
  private readonly actual = inject(EventoActualService);
  private espera: ReturnType<typeof setTimeout> | undefined;

  readonly consulta = signal('');
  readonly resultados = signal<readonly ResultadoBusqueda[]>([]);
  readonly buscando = signal(false);

  constructor() {
    inject(DestroyRef).onDestroy(() => clearTimeout(this.espera));
  }

  /** `alFallar` recibe el texto del error, para mostrarlo en la página. */
  setConsulta(valor: string, alFallar: (texto: string) => void): void {
    this.consulta.set(valor);
    clearTimeout(this.espera);
    const q = valor.trim();
    if (q.length < LETRAS_BUSQUEDA) {
      this.resultados.set([]);
      return;
    }
    this.espera = setTimeout(() => void this.search(q, alFallar), ESPERA_BUSQUEDA_MS);
  }

  clear(): void {
    this.consulta.set('');
    this.resultados.set([]);
  }

  private async search(q: string, alFallar: (texto: string) => void): Promise<void> {
    this.buscando.set(true);
    try {
      const resultados = await this.api.search(this.actual.evento()?.id ?? '', q);
      if (this.consulta().trim() === q) this.resultados.set(resultados);
    } catch (error) {
      alFallar(getMensajeError(error));
    } finally {
      this.buscando.set(false);
    }
  }
}
