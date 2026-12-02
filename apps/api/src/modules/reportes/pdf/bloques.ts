import {
  formatLlegadas,
  formatMiles,
  formatValorReto,
  getAgrupadoVista,
  getBalancePuntos,
  getDescripcionRetos,
  getFranjasVista,
  getNumerosGrandes,
  getPremiosVista,
  getTituloPuntos,
  TEXTOS_REPORTE,
  type DatosReporte,
  type ModoHorasExportar,
  type StellarReporte,
} from '@pasitos/dominio';
import type { Lienzo } from './lienzo';
import type { Bloque, PiePagina } from './pagina';

export interface OpcionesPdfReporte {
  readonly horas?: ModoHorasExportar;
}

function formatFecha(iso: string, zona: string): string {
  return new Intl.DateTimeFormat('es-BO', {
    timeZone: zona,
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date(iso));
}

function formatAjusteConSigno(valor: number): string {
  const abs = formatMiles(Math.abs(valor));
  return valor > 0 ? `+${abs}` : `-${abs}`;
}

function buildBloqueEncabezado(datos: DatosReporte, opciones: OpcionesPdfReporte): Bloque {
  const zona = datos.evento.zonaHoraria;
  const esPrueba = datos.evento.tipo === 'prueba';
  const avisoUsoInterno = opciones.horas === 'mostrar';
  const altoTotal =
    18 + 14 + (esPrueba ? 14 : 0) + (avisoUsoInterno ? 14 : 0) + (datos.pequeno ? 14 : 0) + 8;

  return {
    clave: 'encabezado',
    filas: { total: 0, minimo: 0 },
    alto: () => altoTotal,
    dibujar(lienzo, yInicial) {
      const partes: string[] = [];
      let y = yInicial;
      partes.push(
        lienzo.texto(
          lienzo.margen,
          y,
          20,
          lienzo.cortar(datos.evento.nombre, 20, lienzo.ancho - 2 * lienzo.margen),
          true,
        ),
      );
      y -= 18;
      const subtitulo = [
        datos.evento.organizacion,
        formatFecha(datos.evento.inicioAt, zona),
        datos.evento.lugar,
      ]
        .filter(Boolean)
        .join(' · ');
      partes.push(
        lienzo.gris(0.3),
        lienzo.texto(
          lienzo.margen,
          y,
          10,
          lienzo.cortar(subtitulo, 10, lienzo.ancho - 2 * lienzo.margen),
        ),
      );
      y -= 14;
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
    alto: () => 76,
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

function buildBloqueRetos(datos: DatosReporte): Bloque {
  const retos = datos.participacion.porReto;
  const total = retos.length;
  const descripcion = getDescripcionRetos(datos);

  return {
    clave: 'retos',
    filas: { total, minimo: Math.min(total, 1) },
    alto: (visibles) => 16 + 12 + visibles * 14 + (total > visibles ? 14 : 0) + 8,
    dibujar(lienzo, yInicial, visibles) {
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
          // Si valor + sello no entran juntos en 110pt, se omite el porcentaje antes que el sello (HU-M101 §4).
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
          lienzo.texto(lienzo.margen, y, 9, `y ${resto} ${resto === 1 ? 'reto' : 'retos'} más`),
        );
      }
      return partes;
    },
  };
}

function buildBloqueSponsors(datos: DatosReporte): Bloque {
  const vista = getAgrupadoVista(
    datos.participacion.porSponsor,
    datos.asistencia.presentes,
    datos.participacion.porReto,
    'sponsor',
  );
  const total = vista.filas.length;

  return {
    clave: 'sponsors',
    filas: { total, minimo: Math.min(total, 3) },
    alto: (visibles) =>
      16 + visibles * 14 + (total > visibles ? 14 : 0) + (vista.notaSinAgrupar ? 12 : 0) + 8,
    dibujar(lienzo, yInicial, visibles) {
      const partes: string[] = [];
      let y = yInicial;
      const lista = vista.filas.slice(0, visibles);
      const resto = Math.max(0, total - lista.length);

      partes.push(
        lienzo.gris(0),
        lienzo.texto(lienzo.margen, y, 12, TEXTOS_REPORTE.porSponsor, true),
      );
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
          lienzo.texto(
            lienzo.margen,
            y,
            9,
            `y ${resto} ${resto === 1 ? 'sponsor' : 'sponsors'} más`,
          ),
        );
        y -= 14;
      }
      if (vista.notaSinAgrupar) {
        partes.push(lienzo.gris(0.3), lienzo.texto(lienzo.margen, y, 8, vista.notaSinAgrupar));
      }
      return partes;
    },
  };
}

function buildBloqueFranjas(datos: DatosReporte): Bloque {
  const vista = getFranjasVista(datos, datos.evento.zonaHoraria);
  const total = vista.franjas.length;

  return {
    clave: 'franjas',
    filas: { total, minimo: Math.min(total, 1) },
    alto: (visibles) =>
      16 + (vista.pico ? 12 : 0) + visibles * 14 + (total > visibles ? 14 : 0) + 8,
    dibujar(lienzo, yInicial, visibles) {
      const partes: string[] = [];
      let y = yInicial;
      const lista = vista.franjas.slice(0, visibles);
      const resto = Math.max(0, total - lista.length);

      partes.push(
        lienzo.gris(0),
        lienzo.texto(lienzo.margen, y, 12, TEXTOS_REPORTE.personasActivasPorHora, true),
      );
      y -= 14;
      if (vista.pico) {
        partes.push(
          lienzo.gris(0.3),
          lienzo.texto(
            lienzo.margen,
            y,
            8,
            lienzo.cortar(vista.pico, 8, lienzo.ancho - 2 * lienzo.margen),
          ),
        );
        y -= 14;
      } else {
        y -= 2;
      }

      const max = Math.max(1, ...lista.map((f) => f.activos ?? 0));
      const xBarra = lienzo.margen + 95;
      const anchoValor = 115;
      const anchoBarra = lienzo.ancho - lienzo.margen - xBarra - anchoValor;

      for (const franja of lista) {
        partes.push(lienzo.gris(0), lienzo.texto(lienzo.margen, y, 9, franja.rango, franja.pico));
        if (franja.activos === null) {
          partes.push(lienzo.gris(0.3), lienzo.texto(xBarra + anchoBarra + 6, y, 9, 'menos de 5'));
        } else {
          const detalleLlegadas =
            franja.llegadas !== null && franja.llegadas > 0
              ? ` · ${formatLlegadas(franja.llegadas)}`
              : '';
          partes.push(
            ...lienzo.barra(xBarra, y - 1, (franja.activos / max) * anchoBarra, 9, 0.45),
            lienzo.gris(0),
            lienzo.texto(
              xBarra + anchoBarra + 6,
              y,
              9,
              `${formatMiles(franja.activos)}${detalleLlegadas}`,
              franja.pico,
            ),
          );
        }
        y -= 14;
      }

      if (resto > 0) {
        partes.push(lienzo.gris(0.3), lienzo.texto(lienzo.margen, y, 9, `y ${resto} horas más`));
      }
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

  return {
    clave: 'puntos-premios',
    filas: { total: totalPremios, minimo: Math.min(totalPremios, 1) },
    alto: (visibles) => {
      const resto = Math.max(0, totalPremios - visibles);
      const lineasPremios = 1 + visibles + (resto > 0 ? 1 : 0);
      return 16 + Math.max(columnaPuntos.length, lineasPremios) * 13;
    },
    dibujar(lienzo, yInicial, visibles) {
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
        columnaPremios.push(`y ${restoPremios} ${restoPremios === 1 ? 'premio' : 'premios'} más`);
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
  };
}

/** Los bloques del reporte del evento en orden (T-M104, HU-M101 a HU-M106). */
export function buildBloquesReporte(
  datos: DatosReporte,
  opciones: OpcionesPdfReporte = {},
): Bloque[] {
  const bloques: Bloque[] = [buildBloqueEncabezado(datos, opciones), buildBloqueNumeros(datos)];

  if (datos.participacion.porReto.length > 0) {
    bloques.push(buildBloqueRetos(datos));
  }

  if (datos.participacion.porSponsor.length > 0) {
    bloques.push(buildBloqueSponsors(datos));
  }

  if ((datos.asistencia.franjas ?? []).length > 0) {
    bloques.push(buildBloqueFranjas(datos));
  }

  bloques.push(buildBloquePuntosPremios(datos));
  return bloques;
}

/** El pie de Stellar, siempre abajo de la página (T-M104 §2). */
export function buildPieStellar(stellar: StellarReporte, enlacePublico: string | null): PiePagina {
  const lado = enlacePublico ? 78 : 0;
  return {
    alto: Math.max(lado, 56),
    dibujar(lienzo) {
      const partes: string[] = [];
      const pie = lienzo.margen + Math.max(lado, 56);
      partes.push(
        ...lienzo.linea(lienzo.margen, pie + 8, lienzo.ancho - lienzo.margen, pie + 8, 0.5),
      );
      const red =
        stellar.red === 'testnet' ? 'la red de pruebas de Stellar (testnet)' : 'una red local';
      const lineasPie = [
        stellar.estado === 'registrado'
          ? `Sellado en ${red}.`
          : `El cierre en ${red} está pendiente.`,
        stellar.contratoId ? `Contrato: ${stellar.contratoId}` : null,
        stellar.huellaFinal
          ? `Huella final: ${stellar.huellaFinal.slice(0, 16)}...${stellar.huellaFinal.slice(-8)}`
          : null,
        enlacePublico ? `Reporte público: ${enlacePublico}` : null,
      ].filter((l): l is string => l !== null);
      let yPie = pie - 6;
      for (const lineaTexto of lineasPie) {
        partes.push(
          lienzo.gris(0.2),
          lienzo.texto(
            lienzo.margen,
            yPie,
            8,
            lienzo.cortar(lineaTexto, 8, lienzo.ancho - 2 * lienzo.margen - lado - 10),
          ),
        );
        yPie -= 12;
      }
      if (enlacePublico) {
        partes.push(...lienzo.qr(enlacePublico, lienzo.ancho - lienzo.margen - lado, pie, lado));
      }
      return partes;
    },
  };
}
