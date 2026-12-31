import {
  formatMiles,
  formatValorReto,
  getAgrupadoVista,
  getBalancePuntos,
  getDescripcionRetos,
  getEmbudo,
  getHastaElFinal,
  getFranjasVista,
  getNumerosGrandes,
  getPremiosVista,
  getTituloPuntos,
  TEXTOS_REPORTE,
  type DatosReporte,
  type ModoHorasExportar,
  type StellarReporte,
} from '@pasitos/dominio';
import type { ImagenPdf } from '../../registro/imprimible';
import { drawLogoPdf } from './imagen';
import { ANCHO, buildTitulo, MARGEN, type Lienzo } from './lienzo';
import type { Bloque, PiePagina } from './pagina';

export interface OpcionesPdfReporte {
  readonly horas?: ModoHorasExportar;
  readonly logo?: ImagenPdf | null;
}

function formatFechaLarga(iso: string, zona: string): string {
  return new Intl.DateTimeFormat('es-BO', {
    timeZone: zona,
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date(iso));
}

function formatFechaCorta(iso: string, zona: string): string {
  return new Intl.DateTimeFormat('es-BO', {
    timeZone: zona,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(new Date(iso));
}

function formatDiaMes(iso: string, zona: string): string {
  return new Intl.DateTimeFormat('es-BO', {
    timeZone: zona,
    day: '2-digit',
    month: '2-digit',
  }).format(new Date(iso));
}

function formatHora(iso: string, zona: string): string {
  return new Intl.DateTimeFormat('es-BO', {
    timeZone: zona,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(new Date(iso));
}

/** Horario del evento y fecha de generación (HU-M107 §1). */
export function formatHorarioYGenerado(datos: DatosReporte): string {
  const zona = datos.evento.zonaHoraria;
  const diaInicio = formatDiaMes(datos.evento.inicioAt, zona);
  const diaFin = formatDiaMes(datos.evento.finAt, zona);
  const horaInicio = formatHora(datos.evento.inicioAt, zona);
  const horaFin = formatHora(datos.evento.finAt, zona);
  const horario =
    diaInicio === diaFin
      ? `De ${horaInicio} a ${horaFin}`
      : `Del ${diaInicio} ${horaInicio} al ${diaFin} ${horaFin}`;
  return `${horario} · Reporte generado el ${formatFechaCorta(datos.generadoAt, zona)}`;
}

function formatAjusteConSigno(valor: number): string {
  const abs = formatMiles(Math.abs(valor));
  return valor > 0 ? `+${abs}` : `-${abs}`;
}

const LADO_LOGO = 48;

function buildBloqueEncabezado(datos: DatosReporte, opciones: OpcionesPdfReporte): Bloque {
  const zona = datos.evento.zonaHoraria;
  const esPrueba = datos.evento.tipo === 'prueba';
  const avisoUsoInterno = opciones.horas === 'mostrar';
  const conLogo = Boolean(opciones.logo);
  const anchoTexto = ANCHO - 2 * MARGEN - (conLogo ? LADO_LOGO + 10 : 0);
  const titulo = buildTitulo(datos.evento.nombre, anchoTexto, [20, 16]);
  const altoTotal =
    titulo.extra +
    18 +
    14 +
    13 +
    (esPrueba ? 14 : 0) +
    (avisoUsoInterno ? 14 : 0) +
    (datos.pequeno ? 14 : 0) +
    8;

  return {
    clave: 'encabezado',
    filas: { total: 0, minimo: 0 },
    alto: () => altoTotal,
    dibujar(lienzo, yInicial) {
      const partes: string[] = [];
      let y = yInicial;

      if (opciones.logo) {
        partes.push(
          drawLogoPdf(lienzo.ancho - lienzo.margen, yInicial + 16, LADO_LOGO, opciones.logo),
        );
      }

      partes.push(lienzo.gris(0), ...titulo.dibujar(lienzo.margen, y));
      y -= titulo.extra + 18;
      const subtitulo = [
        datos.evento.organizacion,
        formatFechaLarga(datos.evento.inicioAt, zona),
        datos.evento.lugar,
      ]
        .filter(Boolean)
        .join(' · ');
      partes.push(
        lienzo.gris(0.3),
        lienzo.texto(lienzo.margen, y, 10, lienzo.cortar(subtitulo, 10, anchoTexto)),
      );
      y -= 14;
      partes.push(
        lienzo.gris(0.3),
        lienzo.texto(
          lienzo.margen,
          y,
          9,
          lienzo.cortar(formatHorarioYGenerado(datos), 9, anchoTexto),
        ),
      );
      y -= 13;
      if (esPrueba) {
        partes.push(
          lienzo.gris(0),
          lienzo.texto(lienzo.margen, y, 10, TEXTOS_REPORTE.eventoDePrueba, true),
        );
        y -= 14;
      }
      if (avisoUsoInterno) {
        partes.push(
          lienzo.gris(0),
          lienzo.texto(lienzo.margen, y, 9, TEXTOS_REPORTE.usoInternoHoras, true),
        );
        y -= 14;
      }
      if (datos.pequeno) {
        partes.push(
          lienzo.gris(0.3),
          lienzo.texto(lienzo.margen, y, 9, TEXTOS_REPORTE.avisoEventoPequeno),
        );
      }
      return partes;
    },
  };
}

function buildBloqueNumeros(datos: DatosReporte): Bloque {
  const grandes = getNumerosGrandes(datos);

  return {
    clave: 'numeros',
    filas: { total: 0, minimo: 0 },
    alto: () => 68,
    dibujar(lienzo, y) {
      const partes: string[] = [];
      const anchoCaja = (lienzo.ancho - 2 * lienzo.margen - 3 * 10) / 4;
      grandes.forEach((numero, i) => {
        const x = lienzo.margen + i * (anchoCaja + 10);
        partes.push(
          ...lienzo.caja(x, y - 52, anchoCaja, 52, 0.8),
          lienzo.gris(0),
          lienzo.texto(x + 8, y - 26, 20, numero.valor, true),
          lienzo.gris(0.3),
          lienzo.texto(x + 8, y - 44, 9, lienzo.cortar(numero.etiqueta, 9, anchoCaja - 8)),
        );
      });
      return partes;
    },
  };
}

function formatMas(resto: number, singular: string, plural: string, hayDetalle: boolean): string {
  const base = `y ${resto} ${resto === 1 ? singular : plural} más`;
  return hayDetalle ? `${base} (la lista completa, en la página 2)` : base;
}

function buildBloqueRetos(datos: DatosReporte): Bloque {
  const retos = datos.participacion.porReto;
  const total = retos.length;
  const descripcion = getDescripcionRetos(datos);

  return {
    clave: 'retos',
    filas: { total, minimo: Math.min(total, 5) },
    prioridad: 1,
    alto: (visibles) => 14 + 14 + visibles * 14 + (total > visibles ? 14 : 0) + 8,
    dibujar(lienzo, yInicial, visibles, hayDetalle = false) {
      const partes: string[] = [];
      let y = yInicial;
      const visiblesLista = retos.slice(0, visibles);
      const resto = Math.max(0, total - visiblesLista.length);

      partes.push(
        lienzo.gris(0),
        lienzo.texto(lienzo.margen, y, 12, TEXTOS_REPORTE.participacionesPorReto, true),
      );
      y -= 14;
      partes.push(
        lienzo.gris(0.3),
        lienzo.texto(
          lienzo.margen,
          y,
          8,
          lienzo.cortar(descripcion, 8, lienzo.ancho - 2 * lienzo.margen),
        ),
      );
      y -= 14;

      const max = Math.max(1, ...visiblesLista.map((r) => r.participaciones));
      const anchoNombre = 170;
      const xBarra = lienzo.margen + anchoNombre + 5;
      const anchoValor = 110;
      const anchoBarra = lienzo.ancho - lienzo.margen - xBarra - anchoValor;

      for (const reto of visiblesLista) {
        const nombreTexto = reto.grupo ? `${reto.nombre} · Solo ${reto.grupo}` : reto.nombre;
        const { texto: valorTexto, sello } = formatValorReto(reto, datos);
        partes.push(
          lienzo.gris(0),
          lienzo.texto(lienzo.margen, y, 9, lienzo.cortar(nombreTexto, 9, anchoNombre)),
          ...lienzo.barra(xBarra, y - 1, (reto.participaciones / max) * anchoBarra, 9, 0.45),
        );
        const xValor = xBarra + anchoBarra + 6;
        if (sello) {
          const combinado = `${valorTexto}  ${sello}`;
          const cabe = combinado.length * 4.5 <= anchoValor - 4;
          const textoFinal = cabe ? valorTexto : formatMiles(reto.participaciones);
          const xSello = xValor + (textoFinal.length + 1) * 4.5;
          partes.push(
            lienzo.gris(0),
            lienzo.texto(xValor, y, 9, textoFinal),
            lienzo.texto(xSello, y, 9, sello, true),
          );
        } else {
          partes.push(
            lienzo.gris(0),
            lienzo.texto(xValor, y, 9, lienzo.cortar(valorTexto, 9, anchoValor - 4)),
          );
        }
        y -= 14;
      }

      if (resto > 0) {
        partes.push(
          lienzo.gris(0.3),
          lienzo.texto(lienzo.margen, y, 9, formatMas(resto, 'reto', 'retos', hayDetalle)),
        );
      }
      return partes;
    },
    detalle() {
      return {
        clave: 'retos',
        titulo: TEXTOS_REPORTE.participacionesPorReto,
        filas: retos.map((r) => {
          const { texto, sello } = formatValorReto(r, datos);
          return {
            nombre: r.grupo ? `${r.nombre} · Solo ${r.grupo}` : r.nombre,
            valor: texto,
            sello,
          };
        }),
      };
    },
  };
}

function buildBloqueAgrupado(
  datos: DatosReporte,
  tipo: 'sponsor' | 'lugar',
  prioridad: number,
  opcional: boolean,
): Bloque {
  const fuente = tipo === 'sponsor' ? datos.participacion.porSponsor : datos.participacion.porLugar;
  const vista = getAgrupadoVista(
    fuente,
    datos.asistencia.presentes,
    datos.participacion.porReto,
    tipo,
  );
  const total = vista.filas.length;
  const { titulo, singular, plural } = vista;
  const clave = tipo === 'sponsor' ? 'sponsors' : 'lugares';

  return {
    clave,
    filas: { total, minimo: Math.min(total, 3) },
    prioridad,
    opcional,
    alto: (visibles) =>
      16 + visibles * 14 + (total > visibles ? 14 : 0) + (vista.notaSinAgrupar ? 12 : 0) + 8,
    dibujar(lienzo, yInicial, visibles, hayDetalle = false) {
      const partes: string[] = [];
      let y = yInicial;
      const lista = vista.filas.slice(0, visibles);
      const resto = Math.max(0, total - lista.length);

      partes.push(lienzo.gris(0), lienzo.texto(lienzo.margen, y, 12, titulo, true));
      y -= 16;

      const max = Math.max(1, ...lista.map((f) => f.valor));
      const anchoNombre = 170;
      const xBarra = lienzo.margen + anchoNombre + 5;
      const anchoValor = 95;
      const anchoBarra = lienzo.ancho - lienzo.margen - xBarra - anchoValor;

      for (const fila of lista) {
        partes.push(
          lienzo.gris(0),
          lienzo.texto(lienzo.margen, y, 9, lienzo.cortar(fila.etiqueta, 9, anchoNombre)),
          ...lienzo.barra(xBarra, y - 1, (fila.valor / max) * anchoBarra, 9, 0.45),
          lienzo.gris(0),
          lienzo.texto(
            xBarra + anchoBarra + 6,
            y,
            9,
            lienzo.cortar(`${formatMiles(fila.valor)}${fila.detallePdf}`, 9, anchoValor - 4),
          ),
        );
        y -= 14;
      }

      if (resto > 0) {
        partes.push(
          lienzo.gris(0.3),
          lienzo.texto(lienzo.margen, y, 9, formatMas(resto, singular, plural, hayDetalle)),
        );
        y -= 14;
      }
      if (vista.notaSinAgrupar) {
        partes.push(lienzo.gris(0.3), lienzo.texto(lienzo.margen, y, 8, vista.notaSinAgrupar));
      }
      return partes;
    },
    detalle() {
      return {
        clave,
        titulo,
        filas: vista.filas.map((f) => ({
          nombre: f.etiqueta,
          valor: `${formatMiles(f.valor)}${f.detalle}`,
        })),
      };
    },
  };
}

/** Horas como columnas de alto fijo (118 puntos, HU-M107 §2). */
function buildBloqueFranjasColumnas(datos: DatosReporte): Bloque {
  const vista = getFranjasVista(datos, datos.evento.zonaHoraria);
  const lista = vista.franjas.slice(0, 24);
  const hayReservada = lista.some((f) => f.activos === null);
  const nota = hayReservada ? '<5: menos de 5 personas, no se muestra por privacidad.' : vista.nota;

  return {
    clave: 'franjas',
    filas: { total: 0, minimo: 0 },
    alto: () => 118,
    dibujar(lienzo, yInicial) {
      const partes: string[] = [];
      let y = yInicial;
      const anchoUtil = lienzo.ancho - 2 * lienzo.margen;

      partes.push(
        lienzo.gris(0),
        lienzo.texto(lienzo.margen, y, 12, TEXTOS_REPORTE.personasActivasPorHora, true),
      );
      y -= 16;
      if (vista.pico) {
        partes.push(
          lienzo.gris(0.3),
          lienzo.texto(lienzo.margen, y, 8, lienzo.cortar(vista.pico, 8, anchoUtil)),
        );
      }
      y -= 12;

      // Con estas medidas quedan 20 puntos entre la nota y el título de abajo.
      const altoZonaColumnas = 55;
      const altoMaximoBarra = 41;
      const yBase = y - altoZonaColumnas + 8;
      const max = Math.max(1, ...lista.map((f) => f.activos ?? 0));
      const n = Math.max(1, lista.length);
      const espacio = 2;
      const anchoCol = (anchoUtil - (n - 1) * espacio) / n;

      lista.forEach((franja, i) => {
        const x = lienzo.margen + i * (anchoCol + espacio);
        const centroX = x + anchoCol / 2;
        if (franja.activos === null) {
          const etiqueta = '<5';
          partes.push(
            lienzo.gris(0.3),
            lienzo.texto(
              Math.max(lienzo.margen, centroX - etiqueta.length * 1.9),
              yBase + 4,
              7,
              etiqueta,
            ),
          );
        } else {
          const h = franja.activos > 0 ? Math.max(2, (franja.activos / max) * altoMaximoBarra) : 0;
          if (h > 0) {
            partes.push(...lienzo.barra(x, yBase, anchoCol, h, franja.pico ? 0.2 : 0.45));
          }
          const num = formatMiles(franja.activos);
          partes.push(
            lienzo.gris(0),
            lienzo.texto(
              Math.max(lienzo.margen, centroX - num.length * 1.9),
              yBase + h + 3,
              7,
              num,
              franja.pico,
            ),
          );
        }
        // Eje con la hora corta debajo.
        partes.push(
          lienzo.gris(franja.pico ? 0 : 0.3),
          lienzo.texto(
            Math.max(lienzo.margen, centroX - franja.corta.length * 2.1),
            yBase - 11,
            8,
            franja.corta,
            franja.pico,
          ),
        );
      });

      const yNota = yBase - 23;
      partes.push(
        lienzo.gris(0.3),
        lienzo.texto(lienzo.margen, yNota, 7, lienzo.cortar(nota, 7, anchoUtil)),
      );
      return partes;
    },
  };
}

/** *Hasta el final* (HU-M513 §1.1): la retención en un número, en todos los reportes. */
function buildBloqueHastaElFinal(datos: DatosReporte): Bloque | null {
  const final = getHastaElFinal(datos);
  if (!final) return null;
  const nota = TEXTOS_REPORTE.notaHastaElFinal.split(/(?<=\.) /);
  return {
    clave: 'hasta-el-final',
    filas: { total: 0, minimo: 0 },
    alto: () => 16 + 13 + (final.cierre ? 13 : 0) + nota.length * 10 + 8,
    dibujar(lienzo, yInicial) {
      let y = yInicial;
      const partes = [
        lienzo.gris(0),
        lienzo.texto(lienzo.margen, y, 12, TEXTOS_REPORTE.hastaElFinal, true),
      ];
      y -= 16;
      for (const linea of [`${final.numero} ${final.texto}`, final.cierre]) {
        if (!linea) continue;
        partes.push(lienzo.texto(lienzo.margen, y, 9, linea));
        y -= 13;
      }
      partes.push(lienzo.gris(0.3));
      for (const linea of nota) {
        partes.push(lienzo.texto(lienzo.margen, y, 7, linea));
        y -= 10;
      }
      return partes;
    },
  };
}

/** Los presentes de cada grupo, si el evento tiene grupos y estadísticas avanzadas (HU-M513 §1). */
function buildBloqueGrupos(datos: DatosReporte): Bloque | null {
  const grupos = datos.participacion.porGrupo ?? [];
  if (grupos.length === 0) return null;
  return {
    clave: 'grupos',
    filas: { total: 0, minimo: 0 },
    prioridad: 6,
    opcional: true,
    alto: () => 16 + grupos.length * 14 + 8,
    dibujar(lienzo, yInicial) {
      let y = yInicial;
      const partes = [
        lienzo.gris(0),
        lienzo.texto(lienzo.margen, y, 12, 'Presentes por grupo', true),
      ];
      y -= 16;
      const max = Math.max(1, ...grupos.map((g) => g.presentes));
      const xBarra = lienzo.margen + 175;
      const anchoBarra = lienzo.ancho - lienzo.margen - xBarra - 95;
      for (const g of grupos) {
        partes.push(
          lienzo.gris(0),
          lienzo.texto(lienzo.margen, y, 9, lienzo.cortar(g.nombre, 9, 170)),
          ...lienzo.barra(xBarra, y - 1, (g.presentes / max) * anchoBarra, 9, 0.45),
          lienzo.gris(0),
          lienzo.texto(xBarra + anchoBarra + 6, y, 9, formatMiles(g.presentes)),
        );
        y -= 14;
      }
      return partes;
    },
  };
}

function buildBloqueEmbudo(datos: DatosReporte): Bloque | null {
  const embudo = getEmbudo(datos);
  if (!embudo) return null;
  const altoTotal = 16 + embudo.etapas.length * 14 + 12 + (embudo.notaPuerta ? 12 : 0) + 8;

  return {
    clave: 'embudo',
    filas: { total: 0, minimo: 0 },
    prioridad: 4,
    opcional: true,
    alto: () => altoTotal,
    dibujar(lienzo, yInicial) {
      const partes: string[] = [];
      let y = yInicial;
      partes.push(lienzo.gris(0), lienzo.texto(lienzo.margen, y, 12, TEXTOS_REPORTE.embudo, true));
      y -= 16;

      const max = Math.max(1, embudo.etapas[0]?.valor ?? 1);
      const anchoNombre = 170;
      const xBarra = lienzo.margen + anchoNombre + 5;
      const anchoValor = 95;
      const anchoBarra = lienzo.ancho - lienzo.margen - xBarra - anchoValor;

      for (const etapa of embudo.etapas) {
        const proporcion = Math.min(1, etapa.valor / max);
        partes.push(
          lienzo.gris(0),
          lienzo.texto(lienzo.margen, y, 9, lienzo.cortar(etapa.etiqueta, 9, anchoNombre)),
          ...lienzo.barra(xBarra, y - 1, proporcion * anchoBarra, 9, 0.45),
          lienzo.gris(0),
          lienzo.texto(xBarra + anchoBarra + 6, y, 9, etapa.texto),
        );
        y -= 14;
      }

      if (embudo.notaPuerta) {
        partes.push(lienzo.gris(0.3), lienzo.texto(lienzo.margen, y, 8, embudo.notaPuerta));
        y -= 12;
      }
      partes.push(lienzo.gris(0.3), lienzo.texto(lienzo.margen, y, 8, embudo.nota));
      return partes;
    },
  };
}

/** Corta solo el nombre del premio para que las cantidades (`7 de 10 entregados`) queden completas (HU-M105 §3). */
function formatLineaPremioPdf(
  lienzo: Lienzo,
  nombre: string,
  cantidadTexto: string,
  anchoMax: number,
): string {
  const sufijo = `: ${cantidadTexto}`;
  const anchoSufijo = sufijo.length * 4.5;
  const anchoNombre = Math.max(40, anchoMax - anchoSufijo);
  return `${lienzo.cortar(nombre, 9, anchoNombre)}${sufijo}`;
}

function buildBloquePuntosPremios(datos: DatosReporte): Bloque {
  const p = datos.puntos;
  const { titulo: tituloPuntos, alias } = getTituloPuntos(datos.evento.nombrePuntos);
  const balance = getBalancePuntos(datos);
  const vistaPremios = getPremiosVista(datos);

  const columnaPuntos: string[] = [];
  if (alias) {
    columnaPuntos.push(`En el evento se llamaron «${alias}».`);
  }
  if (balance) {
    columnaPuntos.push(`Ganados (check-in y retos): ${formatMiles(balance.ganados)}`);
    if (balance.ajustados !== 0) {
      columnaPuntos.push(`Ajustes a mano: ${formatAjusteConSigno(balance.ajustados)}`);
    }
    columnaPuntos.push(`Repartidos: ${formatMiles(balance.repartidos)}`);
    columnaPuntos.push(
      `Canjeados por premios: ${formatMiles(balance.canjeados)} (${balance.tasaCanje})`,
    );
    columnaPuntos.push(
      `Vencidos al cierre: ${formatMiles(balance.vencidos)} (${balance.tasaVencidos})`,
    );
  } else {
    columnaPuntos.push(
      `Ganados: ${formatMiles(p.ganados)}`,
      `Canjeados: ${formatMiles(p.canjeados)}`,
      `Ajustados a mano: ${formatMiles(p.ajustados)}`,
      `Vencidos al cierre: ${formatMiles(p.vencidos)}`,
    );
  }

  const totalPremios = vistaPremios.premios.length;
  // Las filas que caben al lado del balance de puntos no cuestan espacio extra (HU-M107 §3).
  const gratisEnColumna = Math.max(3, columnaPuntos.length - 1);

  return {
    clave: 'puntos-premios',
    filas: { total: totalPremios, minimo: Math.min(totalPremios, gratisEnColumna) },
    prioridad: 3,
    alto: (visibles) => {
      const resto = Math.max(0, totalPremios - visibles);
      const lineasPremios = 1 + visibles + (resto > 0 ? 1 : 0);
      return 16 + Math.max(columnaPuntos.length, lineasPremios) * 13;
    },
    dibujar(lienzo, yInicial, visibles, hayDetalle = false) {
      const partes: string[] = [];
      let y = yInicial;
      partes.push(
        lienzo.gris(0),
        lienzo.texto(lienzo.margen, y, 12, tituloPuntos, true),
        lienzo.texto(lienzo.ancho / 2, y, 12, 'Premios', true),
      );
      y -= 16;
      const premios = vistaPremios.premios.slice(0, visibles);
      const columnaPremios = [
        vistaPremios.resumen,
        ...premios.map((x) => formatLineaPremioPdf(lienzo, x.nombre, x.cantidadTexto, 230)),
      ];
      const restoPremios = totalPremios - premios.length;
      if (restoPremios > 0) {
        columnaPremios.push(
          lienzo.cortar(formatMas(restoPremios, 'premio', 'premios', hayDetalle), 9, 250),
        );
      }
      const lineas = Math.max(columnaPuntos.length, columnaPremios.length);
      for (let i = 0; i < lineas; i++) {
        const lineaIzq = columnaPuntos[i];
        if (lineaIzq) {
          partes.push(
            lienzo.gris(i === 0 && alias ? 0.3 : 0),
            lienzo.texto(lienzo.margen, y, 9, lineaIzq),
          );
        }
        const lineaDer = columnaPremios[i];
        if (lineaDer) {
          partes.push(lienzo.gris(0), lienzo.texto(lienzo.ancho / 2, y, 9, lineaDer));
        }
        y -= 13;
      }
      return partes;
    },
    detalle() {
      return {
        clave: 'premios',
        titulo: 'Premios',
        filas: vistaPremios.premios.map((x) => ({
          nombre: x.nombre,
          valor: x.cantidadTexto,
        })),
      };
    },
  };
}

/** Los bloques del reporte del evento en orden (HU-M107 §3). */
export function buildBloquesReporte(
  datos: DatosReporte,
  opciones: OpcionesPdfReporte = {},
): Bloque[] {
  const bloques: Bloque[] = [buildBloqueEncabezado(datos, opciones), buildBloqueNumeros(datos)];

  const final = buildBloqueHastaElFinal(datos);
  if (final) bloques.push(final);

  if (datos.participacion.porReto.length > 0) {
    bloques.push(buildBloqueRetos(datos));
  }

  if (datos.participacion.porSponsor.length > 0) {
    bloques.push(buildBloqueAgrupado(datos, 'sponsor', 2, false));
  }

  if ((datos.asistencia.franjas ?? []).length > 0) {
    bloques.push(buildBloqueFranjasColumnas(datos));
  }

  bloques.push(buildBloquePuntosPremios(datos));

  const embudo = buildBloqueEmbudo(datos);
  if (embudo) bloques.push(embudo);

  if (datos.participacion.porLugar.length > 0) {
    bloques.push(buildBloqueAgrupado(datos, 'lugar', 5, true));
  }

  const grupos = buildBloqueGrupos(datos);
  if (grupos) bloques.push(grupos);

  return bloques;
}

/** Lo que dice el pie: primero qué hacer para comprobarlo, y los datos técnicos al final (HU-M521). */
function getLineasStellar(
  stellar: StellarReporte,
  enlace: EnlacePdf | null,
): readonly { texto: string; tamano: number }[] {
  const red =
    stellar.red === 'testnet' ? 'la red de pruebas de Stellar (testnet)' : 'una red local';
  return [
    ...(stellar.estado === 'registrado'
      ? [
          `Los totales del evento quedaron guardados en ${red}${stellar.red === 'testnet' ? ', que Pasitos no puede editar' : ''}.`,
          enlace
            ? 'Para comprobarlo, escanea el QR y toca "Comprobar en Stellar".'
            : 'Para comprobarlo, pide el enlace del reporte a quien organizó el evento.',
        ]
      : [`El cierre en ${red} está pendiente.`]
    ).map((texto) => ({ texto, tamano: 8 })),
    ...(enlace ? [{ texto: `${enlace.etiqueta}: ${enlace.url}`, tamano: 8 }] : []),
    ...(stellar.contratoId
      ? [{ texto: `Datos técnicos. Contrato: ${stellar.contratoId}`, tamano: 7 }]
      : []),
    ...(stellar.huellaFinal
      ? [{ texto: `Huella final (hexadecimal): ${stellar.huellaFinal}`, tamano: 7 }]
      : []),
  ];
}

export interface EnlacePdf {
  readonly etiqueta: string;
  readonly url: string;
}

/** El pie de Stellar, siempre abajo de la página 1 (T-M104 §2, HU-M107 §5). */
export function buildPieStellar(stellar: StellarReporte, enlace: EnlacePdf | null): PiePagina {
  const lado = enlace ? 78 : 0;
  return {
    alto: Math.max(lado, 56),
    dibujar(lienzo) {
      const partes: string[] = [];
      const pie = lienzo.margen + Math.max(lado, 56);
      partes.push(
        ...lienzo.linea(lienzo.margen, pie + 8, lienzo.ancho - lienzo.margen, pie + 8, 0.5),
      );
      const lineasPie = getLineasStellar(stellar, enlace);
      let yPie = pie - 6;
      const anchoMax = lienzo.ancho - 2 * lienzo.margen - lado - 10;
      for (const linea of lineasPie) {
        partes.push(
          lienzo.gris(0.2),
          lienzo.texto(
            lienzo.margen,
            yPie,
            linea.tamano,
            lienzo.cortar(linea.texto, linea.tamano, anchoMax),
          ),
        );
        yPie -= 11;
      }
      if (enlace) {
        partes.push(...lienzo.qr(enlace.url, lienzo.ancho - lienzo.margen - lado, pie, lado));
      }
      return partes;
    },
  };
}
