import { Injectable, signal } from '@angular/core';
import { ORDENES_RETOS, type OrdenRetos } from '@pasitos/dominio';

/** *Ver mejor* (mockup A17) y qué reto ver primero en *Inicio* (HU-M302). Viven en este navegador. */
export type Tema = 'claro' | 'oscuro';

const CLAVE = 'px_preferencias';

interface Guardadas {
  readonly tema?: Tema;
  readonly textoGrande?: boolean;
  readonly ordenRetos?: OrdenRetos;
  readonly avisoConectar?: boolean;
}

function read(): Guardadas {
  try {
    return JSON.parse(localStorage.getItem(CLAVE) ?? '{}') as Guardadas;
  } catch {
    return {};
  }
}

@Injectable({ providedIn: 'root' })
export class PreferenciasService {
  /** Tema claro por defecto (D36). */
  readonly tema = signal<Tema>(read().tema ?? 'claro');
  readonly textoGrande = signal(read().textoGrande ?? false);

  /** Por defecto, los que vencen antes. */
  readonly ordenRetos = signal<OrdenRetos>(
    ORDENES_RETOS.find((o) => o === read().ordenRetos) ?? 'vence',
  );

  /** HU-M418: ya leyó qué verá quien escanee su QR. */
  readonly avisoConectar = signal(read().avisoConectar ?? false);

  constructor() {
    this.apply();
  }

  setTema(tema: Tema): void {
    this.tema.set(tema);
    this.save();
  }

  setTextoGrande(grande: boolean): void {
    this.textoGrande.set(grande);
    this.save();
  }

  setOrdenRetos(orden: OrdenRetos): void {
    this.ordenRetos.set(orden);
    this.save();
  }

  closeAvisoConectar(): void {
    this.avisoConectar.set(true);
    this.save();
  }

  private save(): void {
    try {
      localStorage.setItem(
        CLAVE,
        JSON.stringify({
          tema: this.tema(),
          textoGrande: this.textoGrande(),
          ordenRetos: this.ordenRetos(),
          avisoConectar: this.avisoConectar(),
        }),
      );
    } catch {
      // Sin localStorage: vale hasta cerrar la pestaña.
    }
    this.apply();
  }

  private apply(): void {
    const raiz = document.documentElement;
    raiz.dataset['tema'] = this.tema();
    if (this.textoGrande()) raiz.dataset['texto'] = 'grande';
    else delete raiz.dataset['texto'];
  }
}
