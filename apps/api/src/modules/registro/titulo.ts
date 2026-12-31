/**
 * Un título largo en un cartel o un PDF: lo reparte en líneas parejas, entre palabras, y achica la
 * letra según cuántas líneas hagan falta. Nunca lo recorta.
 */
export interface TituloAjustado {
  readonly lineas: readonly string[];
  readonly tamano: number;
  /** De la base de una línea a la de la siguiente. */
  readonly interlineado: number;
}

/** Anchos de Helvetica Bold, en milésimas del tamaño de la letra (métricas de Adobe). */
const ANCHOS: Readonly<Record<number, string>> = {
  278: " ,./\\Iijl'|",
  333: '!()-:;`ft[]·',
  389: '*r',
  500: '"z{}',
  556: '#$0123456789_J?aceksvxy–',
  611: 'FLTZbdghnopqu¿¡<>=+~',
  667: 'EPSVXY',
  722: '&ABCDHKNRU',
  778: 'GOQw',
  833: 'M',
  889: '%m',
  944: 'W',
};
const ANCHO_POR_LETRA = new Map(
  Object.entries(ANCHOS).flatMap(([ancho, letras]) =>
    [...letras].map((letra) => [letra, Number(ancho) / 1000] as const),
  ),
);

/** El ancho en negrita, en veces el tamaño de la letra. Las tildes no lo cambian. */
export function getAnchoTexto(texto: string): number {
  return [...texto.normalize('NFD').replaceAll(/\p{Mn}/gu, '')].reduce(
    (suma, letra) => suma + (ANCHO_POR_LETRA.get(letra) ?? 1),
    0,
  );
}

/** Un guion suelto se queda al final de su línea: no empieza la siguiente. */
function getPalabras(texto: string): string[] {
  return texto
    .trim()
    .split(/\s+/)
    .reduce<string[]>((palabras, palabra) => {
      const anterior = palabras.at(-1);
      if (anterior !== undefined && /^[-–—·|]$/.test(palabra)) {
        palabras[palabras.length - 1] = `${anterior} ${palabra}`;
      } else palabras.push(palabra);
      return palabras;
    }, []);
}

/** Una palabra más ancha que la línea no se puede repartir: se parte. */
function splitPalabra(palabra: string, maximo: number): string[] {
  const partes: string[] = [];
  let actual = '';
  for (const letra of palabra) {
    if (actual && getAnchoTexto(actual + letra) > maximo) {
      partes.push(actual);
      actual = '';
    }
    actual += letra;
  }
  return actual ? [...partes, actual] : partes;
}

/** El reparto en `cantidad` líneas con la más ancha lo más corta posible. */
function splitParejo(palabras: readonly string[], cantidad: number): string[] {
  if (cantidad === 1 || palabras.length <= 1) return [palabras.join(' ')];
  let mejor: string[] = [];
  let menor = Infinity;
  for (let corte = 1; corte <= palabras.length; corte++) {
    const primera = palabras.slice(0, corte).join(' ');
    const resto = corte < palabras.length ? splitParejo(palabras.slice(corte), cantidad - 1) : [];
    const ancho = Math.max(getAnchoTexto(primera), ...resto.map(getAnchoTexto));
    if (ancho < menor) {
      menor = ancho;
      mejor = [primera, ...resto];
    }
  }
  return mejor;
}

/**
 * `tamanos`: el de una línea, el de dos y así. Usa las menos líneas posibles; si no entra ni con la
 * última, sigue achicando. `factor`: cuánto más ancha es la letra que Helvetica Bold.
 */
export function fitTitulo(
  texto: string,
  anchoMaximo: number,
  tamanos: readonly number[],
  factor = 1,
): TituloAjustado {
  const chico = tamanos.at(-1) ?? 12;
  const build = (lineas: readonly string[], tamano: number): TituloAjustado => ({
    lineas,
    tamano,
    interlineado: Math.round(tamano * 1.2),
  });
  const palabras = getPalabras(texto).flatMap((p) =>
    splitPalabra(p, anchoMaximo / (chico * factor)),
  );
  let lineas: string[] = [];
  for (const [i, tamano] of tamanos.entries()) {
    lineas = splitParejo(palabras, i + 1);
    if (Math.max(...lineas.map(getAnchoTexto)) * tamano * factor <= anchoMaximo) {
      return build(lineas, tamano);
    }
  }
  const ancho = Math.max(...lineas.map(getAnchoTexto)) * factor;
  return build(lineas, Math.floor((anchoMaximo / ancho) * 10) / 10);
}
