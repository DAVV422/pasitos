import {
  formatComparacionSponsor,
  formatRutaSponsor,
  formatMiles,
  formatPorcentaje,
  getAlcance,
  getSelloCupo,
  TEXTOS_REPORTE,
  UMBRAL_FRANJA,
  type DatosSponsor,
  type ModoHorasExportar,
  type RetoReporte,
  type StellarReporte,
} from '@pasitos/dominio';
import { buildBloqueConexiones } from './conexiones';
import { buildBloqueCuestionarios } from './cuestionarios';
import { LIENZO_A4 } from './lienzo';
import { buildPagina, type Bloque, type PiePagina } from './pagina';

export interface OpcionesPdfSponsor {
  readonly horas?: ModoHorasExportar;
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

function formatValorRetoSponsor(
  reto: RetoReporte,
  datos: DatosSponsor,
): {
  texto: string;
  sello: string | null;
} {
  const sello = getSelloCupo(reto.participaciones, reto.tope);
  if (reto.participaciones === 0) return { texto: '0', sello };
  if (reto.personas === undefined) return { texto: formatMiles(reto.participaciones), sello };

  let base: { presentes: number; deGrupo: boolean } | null;
  if (!reto.grupo) {
    base = { presentes: datos.evento.presentes, deGrupo: false };
  } else {
    const g = datos.porGrupo?.find((x) => x.nombre === reto.grupo);
    base = g && g.presentes > 0 ? { presentes: g.presentes, deGrupo: true } : null;
  }

  const alcance = getAlcance(reto.personas, base);
  const partes: string[] = [formatMiles(reto.participaciones)];
  if (reto.personas < reto.participaciones) {
    partes.push(`${formatMiles(reto.personas)} ${reto.personas === 1 ? 'persona' : 'personas'}`);
  }
  if (base && alcance.porcentaje !== null) {
    const pct = formatPorcentaje(Math.min(reto.personas, base.presentes), base.presentes);
    partes.push(base.deGrupo ? `${pct} del grupo` : pct);
  }
  return { texto: partes.join(' · '), sello };
}

function buildBloqueEncabezadoSponsor(datos: DatosSponsor, opciones: OpcionesPdfSponsor): Bloque {
  const zona = datos.evento.zonaHoraria;
  const esPrueba = datos.evento.tipo === 'prueba';
  const avisoUsoInterno = opciones.horas === 'mostrar';
  const altoTotal =
    18 +
    14 +
    13 +
    (esPrueba ? 14 : 0) +
    (avisoUsoInterno ? 14 : 0) +
    (datos.evento.pequeno ? 14 : 0) +
    8;

  return {
    clave: 'encabezado',
    filas: { total: 0, minimo: 0 },
    alto: () => altoTotal,
    dibujar(lienzo, yInicial) {
      const partes: string[] = [];
      let y = yInicial;
      const ancho = lienzo.ancho - 2 * lienzo.margen;
      const titulo = `${datos.sponsor.nombre} en ${datos.evento.nombre}`;
      partes.push(
        lienzo.gris(0),
        lienzo.texto(lienzo.margen, y, 18, lienzo.cortar(titulo, 18, ancho), true),
      );
      y -= 18;
      const stand = datos.sponsor.stand
        ? datos.sponsor.stand.numeroMapa
          ? `${datos.sponsor.stand.nombre} (#${datos.sponsor.stand.numeroMapa})`
          : datos.sponsor.stand.nombre
        : null;
      const subtitulo = [
        datos.evento.organizacion,
        formatFechaLarga(datos.evento.inicioAt, zona),
        stand ?? datos.evento.lugar,
      ]
        .filter(Boolean)
        .join(' · ');
      partes.push(
        lienzo.gris(0.3),
        lienzo.texto(lienzo.margen, y, 10, lienzo.cortar(subtitulo, 10, ancho)),
      );
      y -= 14;
      const diaI = formatDiaMes(datos.evento.inicioAt, zona);
      const diaF = formatDiaMes(datos.evento.finAt, zona);
      const horario =
        diaI === diaF
          ? `De ${formatHora(datos.evento.inicioAt, zona)} a ${formatHora(datos.evento.finAt, zona)}`
          : `Del ${diaI} ${formatHora(datos.evento.inicioAt, zona)} al ${diaF} ${formatHora(datos.evento.finAt, zona)}`;
      partes.push(
        lienzo.gris(0.3),
        lienzo.texto(
          lienzo.margen,
          y,
          9,
          `${horario} · Reporte generado el ${formatFechaCorta(datos.evento.generadoAt, zona)}`,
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
      if (datos.evento.pequeno) {
        partes.push(
          lienzo.gris(0.3),
          lienzo.texto(lienzo.margen, y, 9, TEXTOS_REPORTE.avisoEventoPequeno),
        );
      }
      return partes;
    },
  };
}

function buildBloqueNumerosSponsor(datos: DatosSponsor): Bloque {
  const cajas: [string, string][] = [
    [
      'Personas alcanzadas',
      datos.resumen.personas !== null ? formatMiles(datos.resumen.personas) : '-',
    ],
    [
      'De los presentes',
      datos.resumen.alcancePorcentaje !== null ? `${datos.resumen.alcancePorcentaje} %` : '-',
    ],
    ['Participaciones', formatMiles(datos.resumen.participaciones)],
  ];

  return {
    clave: 'numeros',
    filas: { total: 0, minimo: 0 },
    alto: () => 68,
    dibujar(lienzo, y) {
      const partes: string[] = [];
      const anchoCaja = (lienzo.ancho - 2 * lienzo.margen - 2 * 10) / 3;
      cajas.forEach(([etiqueta, valor], i) => {
        const x = lienzo.margen + i * (anchoCaja + 10);
        partes.push(
          ...lienzo.caja(x, y - 52, anchoCaja, 52, 0.8),
          lienzo.gris(0),
          lienzo.texto(x + 8, y - 26, 20, valor, true),
          lienzo.gris(0.3),
          lienzo.texto(x + 8, y - 44, 9, etiqueta),
        );
      });
      return partes;
    },
  };
}

function buildBloqueRetosSponsor(datos: DatosSponsor): Bloque {
  const retos = datos.porReto;
  const total = retos.length;
  return {
    clave: 'retos',
    filas: { total, minimo: Math.min(total, 5) },
    prioridad: 1,
    alto: (visibles) => 16 + visibles * 14 + (total > visibles ? 14 : 0) + 8,
    dibujar(lienzo, yInicial, visibles, hayDetalle = false) {
      const partes: string[] = [];
      let y = yInicial;
      const lista = retos.slice(0, visibles);
      const resto = Math.max(0, total - lista.length);
      partes.push(lienzo.gris(0), lienzo.texto(lienzo.margen, y, 12, 'Sus retos', true));
      y -= 16;

      const max = Math.max(1, ...lista.map((r) => r.participaciones));
      const anchoNombre = 175;
      const xBarra = lienzo.margen + anchoNombre + 5;
      const anchoValor = 110;
      const anchoBarra = lienzo.ancho - lienzo.margen - xBarra - anchoValor;

      for (const reto of lista) {
        const nombreTexto = reto.grupo ? `${reto.nombre} · Solo ${reto.grupo}` : reto.nombre;
        const { texto: valorTexto, sello } = formatValorRetoSponsor(reto, datos);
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
          partes.push(
            lienzo.gris(0),
            lienzo.texto(xValor, y, 9, textoFinal),
            lienzo.texto(xValor + (textoFinal.length + 1) * 4.5, y, 9, sello, true),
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
        const sufijo = hayDetalle ? ' (la lista completa, en la página 2)' : '';
        partes.push(
          lienzo.gris(0.3),
          lienzo.texto(
            lienzo.margen,
            y,
            9,
            `y ${resto} ${resto === 1 ? 'reto' : 'retos'} más${sufijo}`,
          ),
        );
      }
      return partes;
    },
    detalle() {
      return {
        clave: 'retos',
        titulo: 'Sus retos',
        filas: retos.map((r) => {
          const { texto, sello } = formatValorRetoSponsor(r, datos);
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

function buildBloqueHorasSponsor(datos: DatosSponsor): Bloque {
  const crudas = datos.franjas ?? [];
  const zona = datos.evento.zonaHoraria;
  const formato = new Intl.DateTimeFormat('es-BO', {
    timeZone: zona,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });
  const porMs = new Map<number, (typeof crudas)[number]>();
  let minMs = Infinity;
  let maxMs = -Infinity;
  for (const f of crudas) {
    const ms = Date.parse(f.hora);
    if (!Number.isFinite(ms)) continue;
    porMs.set(ms, f);
    if (ms < minMs) minMs = ms;
    if (ms > maxMs) maxMs = ms;
  }
  const lista: { corta: string; activos: number | null; reservada: boolean; pico: boolean }[] = [];
  if (Number.isFinite(minMs)) {
    const temp: { corta: string; activos: number | null; reservada: boolean; reales: number }[] =
      [];
    for (let ms = minMs; ms <= maxMs && temp.length < 24; ms += 3_600_000) {
      const f = porMs.get(ms);
      const reales = f?.activos ?? 0;
      const reservada = Boolean(f?.reservada) || (reales > 0 && reales < UMBRAL_FRANJA);
      temp.push({
        corta: formato.format(new Date(ms)).slice(0, 2),
        activos: f?.reservada ? null : reales,
        reservada,
        reales,
      });
    }
    const maxNoRes = temp.reduce((m, x) => (!x.reservada && x.reales > m ? x.reales : m), 0);
    for (const t of temp) {
      lista.push({
        corta: t.corta,
        activos: t.activos,
        reservada: t.reservada,
        pico: maxNoRes > 0 && !t.reservada && t.reales === maxNoRes,
      });
    }
  }
  const hayReservada = lista.some((f) => f.activos === null);

  return {
    clave: 'franjas',
    filas: { total: 0, minimo: 0 },
    alto: () => 112,
    dibujar(lienzo, yInicial) {
      const partes: string[] = [];
      let y = yInicial;
      const anchoUtil = lienzo.ancho - 2 * lienzo.margen;
      partes.push(
        lienzo.gris(0),
        lienzo.texto(lienzo.margen, y, 12, 'Sus participaciones por hora', true),
      );
      y -= 20;

      const altoZona = 66;
      const altoMax = 52;
      const yBase = y - altoZona + 8;
      const max = Math.max(1, ...lista.map((f) => f.activos ?? 0));
      const n = Math.max(1, lista.length);
      const espacio = 2;
      const anchoCol = (anchoUtil - (n - 1) * espacio) / n;

      lista.forEach((franja, i) => {
        const x = lienzo.margen + i * (anchoCol + espacio);
        const centro = x + anchoCol / 2;
        if (franja.activos === null) {
          partes.push(
            lienzo.gris(0.3),
            lienzo.texto(Math.max(lienzo.margen, centro - 4), yBase + 4, 7, '<5'),
          );
        } else {
          const h = franja.activos > 0 ? Math.max(2, (franja.activos / max) * altoMax) : 0;
          if (h > 0) partes.push(...lienzo.barra(x, yBase, anchoCol, h, franja.pico ? 0.2 : 0.45));
          const num = formatMiles(franja.activos);
          partes.push(
            lienzo.gris(0),
            lienzo.texto(
              Math.max(lienzo.margen, centro - num.length * 1.9),
              yBase + h + 3,
              7,
              num,
              franja.pico,
            ),
          );
        }
        partes.push(
          lienzo.gris(franja.pico ? 0 : 0.3),
          lienzo.texto(
            Math.max(lienzo.margen, centro - 4.2),
            yBase - 11,
            8,
            franja.corta,
            franja.pico,
          ),
        );
      });

      const nota = hayReservada
        ? '<5: menos de 5 personas, no se muestra por privacidad.'
        : 'Personas distintas que hicieron un reto de este sponsor en cada hora.';
      partes.push(lienzo.gris(0.3), lienzo.texto(lienzo.margen, yBase - 23, 7, nota));
      return partes;
    },
  };
}

/** HU-M406 §1: cuántas personas completaron sus rutas. */
function buildBloqueRutasSponsor(datos: DatosSponsor): Bloque | null {
  const rutas = datos.rutas ?? [];
  if (rutas.length === 0) return null;
  return {
    clave: 'rutas',
    filas: { total: rutas.length, minimo: 1 },
    alto: (filas) => 22 + filas * 14,
    dibujar(lienzo, yInicial, filas) {
      return [
        lienzo.gris(0),
        lienzo.texto(lienzo.margen, yInicial, 12, 'Sus rutas', true),
        ...rutas
          .slice(0, filas)
          .map((ruta, i) =>
            lienzo.texto(lienzo.margen, yInicial - 16 - i * 14, 10, formatRutaSponsor(ruta)),
          ),
      ];
    },
  };
}

function buildBloqueComparacionSponsor(datos: DatosSponsor): Bloque | null {
  if (!datos.comparacion) return null;
  const textos = formatComparacionSponsor(datos.comparacion);
  return {
    clave: 'comparacion',
    filas: { total: 0, minimo: 0 },
    alto: () => 50,
    dibujar(lienzo, yInicial) {
      return [
        lienzo.gris(0),
        lienzo.texto(lienzo.margen, yInicial, 12, 'Frente a los demás sponsors', true),
        lienzo.texto(lienzo.margen, yInicial - 16, 10, textos.puesto, true),
        lienzo.gris(0.3),
        lienzo.texto(lienzo.margen, yInicial - 30, 9, textos.promedio),
      ];
    },
  };
}

function buildBloquePremiosYFotosSponsor(datos: DatosSponsor): Bloque | null {
  if (datos.premios.length === 0 && !datos.fotos) return null;
  const totalPremios = datos.premios.length;
  return {
    clave: 'puntos-premios',
    filas: { total: totalPremios, minimo: Math.min(totalPremios, 3) },
    prioridad: 3,
    alto: (visibles) => {
      const lineasPremios =
        totalPremios > 0 ? 16 + visibles * 13 + (totalPremios > visibles ? 13 : 0) : 0;
      const lineasFotos = datos.fotos ? 16 + 14 : 0;
      return Math.max(lineasPremios, lineasFotos) + 8;
    },
    dibujar(lienzo, yInicial, visibles, hayDetalle = false) {
      const partes: string[] = [];
      const y = yInicial;
      if (totalPremios > 0) {
        partes.push(lienzo.gris(0), lienzo.texto(lienzo.margen, y, 12, 'Sus premios', true));
        let yp = y - 16;
        for (const p of datos.premios.slice(0, visibles)) {
          const cantidad =
            p.stockTotal > 0
              ? `${formatMiles(p.entregados)} de ${formatMiles(p.stockTotal)} entregados${p.entregados >= p.stockTotal ? ' · agotado' : ''}`
              : `${formatMiles(p.entregados)} entregados`;
          partes.push(
            lienzo.gris(0),
            lienzo.texto(lienzo.margen, yp, 9, lienzo.cortar(`${p.nombre}: ${cantidad}`, 9, 240)),
          );
          yp -= 13;
        }
        const resto = totalPremios - visibles;
        if (resto > 0) {
          partes.push(
            lienzo.gris(0.3),
            lienzo.texto(
              lienzo.margen,
              yp,
              9,
              `y ${resto} ${resto === 1 ? 'premio' : 'premios'} más${hayDetalle ? ' (en la página 2)' : ''}`,
            ),
          );
        }
      }
      if (datos.fotos) {
        const xFotos = totalPremios > 0 ? lienzo.ancho / 2 : lienzo.margen;
        partes.push(
          lienzo.gris(0),
          lienzo.texto(xFotos, y, 12, 'Sus fotos', true),
          lienzo.texto(
            xFotos,
            y - 16,
            9,
            `${formatMiles(datos.fotos.enviadas)} enviadas · ${formatMiles(datos.fotos.aprobadas)} aprobadas · ${formatMiles(datos.fotos.conAutorizacion)} con autorización`,
          ),
        );
      }
      return partes;
    },
    detalle() {
      if (totalPremios === 0) return null;
      return {
        clave: 'premios',
        titulo: 'Sus premios',
        filas: datos.premios.map((p) => ({
          nombre: p.nombre,
          valor:
            p.stockTotal > 0
              ? `${formatMiles(p.entregados)} de ${formatMiles(p.stockTotal)} entregados`
              : `${formatMiles(p.entregados)} entregados`,
        })),
      };
    },
  };
}

function buildPieSponsor(stellar: StellarReporte, enlaceEventoPublico: string | null): PiePagina {
  const lado = enlaceEventoPublico ? 78 : 0;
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
      const lineas: { texto: string; tamano: number }[] = [
        {
          texto:
            stellar.estado === 'registrado'
              ? `Los números salen del evento sellado en ${red}.`
              : `Los números salen del evento cuyo cierre en ${red} está pendiente.`,
          tamano: 8,
        },
        ...(stellar.contratoId ? [{ texto: `Contrato: ${stellar.contratoId}`, tamano: 7 }] : []),
        ...(stellar.huellaFinal
          ? [
              {
                texto: `Huella final: ${stellar.huellaFinal.slice(0, 16)}...${stellar.huellaFinal.slice(-8)}`,
                tamano: 7,
              },
            ]
          : []),
        ...(enlaceEventoPublico
          ? [{ texto: `Reporte del evento: ${enlaceEventoPublico}`, tamano: 8 }]
          : []),
      ];
      let yPie = pie - 6;
      const anchoMax = lienzo.ancho - 2 * lienzo.margen - lado - 10;
      for (const linea of lineas) {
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
      if (enlaceEventoPublico) {
        partes.push(
          ...lienzo.qr(enlaceEventoPublico, lienzo.ancho - lienzo.margen - lado, pie, lado),
        );
      }
      return partes;
    },
  };
}

/** Genera el PDF del reporte de un sponsor (HU-M113 §6). Sin fotos ni datos de otros sponsors. */
export function renderPdfSponsor(
  datos: DatosSponsor,
  stellar: StellarReporte,
  enlaceEventoPublico: string | null,
  opciones: OpcionesPdfSponsor = {},
): Buffer {
  const bloques: Bloque[] = [
    buildBloqueEncabezadoSponsor(datos, opciones),
    buildBloqueNumerosSponsor(datos),
  ];
  if (datos.porReto.length > 0) {
    bloques.push(buildBloqueRetosSponsor(datos));
  }
  if ((datos.franjas ?? []).length > 0) {
    bloques.push(buildBloqueHorasSponsor(datos));
  }
  const comp = buildBloqueComparacionSponsor(datos);
  if (comp) bloques.push(comp);
  const cuestionarios = buildBloqueCuestionarios(datos.porReto, 'Sus cuestionarios y encuestas');
  if (cuestionarios) bloques.push(cuestionarios);
  const conexiones = buildBloqueConexiones(datos.porReto, 'Conexiones entre asistentes');
  if (conexiones) bloques.push(conexiones);
  const rutas = buildBloqueRutasSponsor(datos);
  if (rutas) bloques.push(rutas);
  const premiosFotos = buildBloquePremiosYFotosSponsor(datos);
  if (premiosFotos) bloques.push(premiosFotos);

  return buildPagina(bloques, buildPieSponsor(stellar, enlaceEventoPublico), LIENZO_A4, {
    nombreEvento: `${datos.sponsor.nombre} en ${datos.evento.nombre}`,
  });
}
