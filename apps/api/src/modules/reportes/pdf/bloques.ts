import { getNumerosGrandes, type DatosReporte, type StellarReporte } from '@pasitos/dominio';
import type { Lienzo } from './lienzo';
import type { Bloque, PiePagina } from './pagina';

function formatFecha(iso: string, zona: string): string {
  return new Intl.DateTimeFormat('es-BO', {
    timeZone: zona,
    day: 'numeric',
    month: 'long',
    year: 'numeric',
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

const miles = (n: number) => new Intl.NumberFormat('es-BO').format(n);
const cap = (valor: string) => valor.charAt(0).toUpperCase() + valor.slice(1);

function buildBloqueEncabezado(datos: DatosReporte): Bloque {
  const zona = datos.evento.zonaHoraria;
  const esPrueba = datos.evento.tipo === 'prueba';
  const altoTotal = 18 + 14 + (esPrueba ? 14 : 0) + (datos.pequeno ? 14 : 0) + 8;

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
        partes.push(lienzo.texto(lienzo.margen, y, 10, 'Evento de prueba', true));
        y -= 14;
      }
      if (datos.pequeno) {
        partes.push(
          lienzo.texto(
            lienzo.margen,
            y,
            9,
            'Evento con menos de 30 personas: por privacidad se muestran solo los totales.',
          ),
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

interface FilaBarra {
  readonly nombre: string;
  readonly valor: number;
  readonly detalle?: string;
}

function buildBloqueBarras(
  clave: string,
  titulo: string,
  todasLasFilas: readonly FilaBarra[],
  unidad: (resto: number) => string,
): Bloque {
  const total = todasLasFilas.length;
  return {
    clave,
    filas: { total, minimo: Math.min(total, 1) },
    alto: (visibles) => 16 + visibles * 14 + (total > visibles ? 14 : 0) + 8,
    dibujar(lienzo, yInicial, visibles) {
      const partes: string[] = [];
      let y = yInicial;
      const filas = todasLasFilas.slice(0, visibles);
      const resto = Math.max(0, total - filas.length);
      partes.push(lienzo.gris(0), lienzo.texto(lienzo.margen, y, 12, titulo, true));
      y -= 16;
      const max = Math.max(1, ...filas.map((r) => r.valor));
      const xBarra = lienzo.margen + 190;
      const anchoBarra = lienzo.ancho - lienzo.margen - xBarra - 70;
      for (const fila of filas) {
        partes.push(
          lienzo.gris(0),
          lienzo.texto(lienzo.margen, y, 9, lienzo.cortar(fila.nombre, 9, 185)),
          ...lienzo.barra(xBarra, y - 1, (fila.valor / max) * anchoBarra, 9, 0.45),
          lienzo.gris(0),
          lienzo.texto(xBarra + anchoBarra + 6, y, 9, `${miles(fila.valor)}${fila.detalle ?? ''}`),
        );
        y -= 14;
      }
      if (resto > 0) {
        partes.push(
          lienzo.gris(0.3),
          lienzo.texto(lienzo.margen, y, 9, `y ${resto} ${unidad(resto)} más`),
        );
      }
      return partes;
    },
  };
}

function buildBloquePuntosPremios(datos: DatosReporte): Bloque {
  const p = datos.puntos;
  const nombrePuntos = datos.evento.nombrePuntos;
  const columnaPuntos = [
    `Ganados: ${miles(p.ganados)}`,
    `Canjeados: ${miles(p.canjeados)}`,
    `Ajustados a mano: ${miles(p.ajustados)}`,
    `Vencidos al cierre: ${miles(p.vencidos)}`,
  ];
  const totalPremios = datos.premios.porPremio.length;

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
        lienzo.texto(lienzo.margen, y, 12, cap(nombrePuntos), true),
        lienzo.texto(lienzo.ancho / 2, y, 12, 'Premios', true),
      );
      y -= 16;
      const premios = datos.premios.porPremio.slice(0, visibles);
      const columnaPremios = [
        `Canjes: ${miles(datos.premios.canjes)} (${miles(datos.premios.gratuitos)} gratuitos)`,
        ...premios.map((x) =>
          lienzo.cortar(`${x.nombre}: ${miles(x.entregados)} entregados`, 9, 230),
        ),
      ];
      const restoPremios = totalPremios - premios.length;
      if (restoPremios > 0) columnaPremios.push(`y ${restoPremios} premios más`);
      const lineas = Math.max(columnaPuntos.length, columnaPremios.length);
      for (let i = 0; i < lineas; i++) {
        if (columnaPuntos[i])
          partes.push(lienzo.texto(lienzo.margen, y, 9, columnaPuntos[i] ?? ''));
        if (columnaPremios[i]) {
          partes.push(lienzo.texto(lienzo.ancho / 2, y, 9, columnaPremios[i] ?? ''));
        }
        y -= 13;
      }
      return partes;
    },
  };
}

/** Los bloques del reporte del evento en orden (T-M104 §2). */
export function buildBloquesReporte(datos: DatosReporte): Bloque[] {
  const zona = datos.evento.zonaHoraria;
  const bloques: Bloque[] = [buildBloqueEncabezado(datos), buildBloqueNumeros(datos)];

  const retos = datos.participacion.porReto;
  if (retos.length > 0) {
    bloques.push(
      buildBloqueBarras(
        'retos',
        'Participaciones por reto',
        retos.map((r) => ({
          nombre: r.nombre,
          valor: r.participaciones,
          detalle: ` / ${miles(r.tope)}`,
        })),
        (resto) => (resto === 1 ? 'reto' : 'retos'),
      ),
    );
  }

  const franjas = datos.asistencia.franjas ?? [];
  if (franjas.length > 0) {
    bloques.push(
      buildBloqueBarras(
        'franjas',
        'Personas activas por hora',
        franjas.map((h) => ({ nombre: formatHora(h.hora, zona), valor: h.activos })),
        () => 'horas',
      ),
    );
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
