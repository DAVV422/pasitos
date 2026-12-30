import { buildListaChequeo } from '../eventos/ciclo';
import {
  formatDia,
  formatUltimoDia,
  getAperturaDesde,
  getAvisoAsistentes,
  getDuracionHoras,
  getInicioMaximo,
  getTextoDuracionMaxima,
  getTextoHoras,
  getTextoLimite,
  getTextoUso,
} from './limites';

const hora = (texto: string) => new Date(`2027-03-10T${texto}:00-04:00`);

describe('límites de un evento (M5, etapa 3)', () => {
  it('se abre desde 2 horas antes, y abierto el inicio no pasa de 2 horas después', () => {
    expect(getAperturaDesde(hora('08:00'))).toEqual(hora('06:00'));
    expect(getInicioMaximo(hora('06:00'))).toEqual(hora('08:00'));
  });

  it.each([
    ['sin iniciar', '08:00', '18:00', null, 10],
    ['abierto 2 horas antes, la preparación no cuenta', '08:00', '18:00', '06:00', 10],
    ['abierto tarde, manda el inicio previsto', '08:00', '18:00', '10:00', 10],
    ['mover el inicio ya abierto no regala horas', '14:00', '20:00', '06:00', 12],
  ])('la duración: %s', (_caso, inicio, fin, iniciado, horas) => {
    expect(getDuracionHoras(hora(inicio), hora(fin), iniciado ? hora(iniciado) : null)).toBe(horas);
  });

  it.each([
    [1, '1 hora'],
    [24, '24 horas'],
    [30, '30 horas'],
    [120, '5 días'],
  ])('%i horas se dicen «%s»', (horas, texto) => {
    expect(getTextoHoras(horas)).toBe(texto);
  });

  it('lo usado: con número y singular; sin límite, nada', () => {
    expect(getTextoUso('pantallasPorEvento', 18, 20)).toBe('18 de 20 pantallas');
    expect(getTextoUso('mesasPorEvento', 0, 1)).toBe('0 de 1 mesa');
    expect(getTextoUso('retosPorEvento', 5, null)).toBeNull();
  });

  it('al dueño le dice que amplíe; al coorganizador, que hable con el dueño', () => {
    expect(getTextoLimite('pantallasPorEvento', 20, true)).toBe(
      'Tu plan permite hasta 20 pantallas por evento. Reutiliza una que no uses o pide ampliar tu plan.',
    );
    expect(getTextoLimite('retosPorEvento', 1, false)).toBe(
      'El plan de la organización permite hasta 1 reto por evento. Borra uno que no uses o habla con el dueño de la organización.',
    );
    expect(getTextoLimite('borradores', 1, true)).toBe(
      'Tu plan permite hasta 1 borrador a la vez. Publica o borra uno para crear otro, o pide ampliar tu plan.',
    );
    expect(getTextoDuracionMaxima(24, true)).toBe('Tu plan permite eventos de hasta 24 horas.');
  });

  it('con 0 correos ofrece el enlace y el QR, sin pedir más', () => {
    expect(getTextoLimite('correosPorEvento', 0, true)).toBe(
      'Tu plan no incluye invitaciones por correo. Comparte el enlace de cada invitado o imprime su QR.',
    );
  });

  it('las fechas, en hora de Bolivia; el fin, su último día incluido', () => {
    expect(formatDia(new Date('2027-03-15T04:00:00Z'))).toBe('15/03/2027');
    expect(formatUltimoDia(new Date('2027-03-15T04:00:00Z'))).toBe('14/03/2027');
  });

  it.each([
    [399, 500, null],
    [400, 500, 'cerca'],
    [500, 500, 'lleno'],
    [620, 500, 'excedido'],
    [620, null, null],
    [5, 0, null],
  ])('con %s presentes de %s avisa: %s', (presentes, maximo, aviso) => {
    expect(getAvisoAsistentes(presentes, maximo)).toBe(aviso);
  });

  it('lo que falta del plan sale en la lista de chequeo y no deja publicar', () => {
    const base = {
      inicioAt: hora('08:00'),
      finAt: hora('18:00'),
      ahora: hora('01:00'),
      retos: [
        {
          nombre: 'Charla',
          tipo: 'qr_dinamico' as const,
          candadoQr: false,
          activo: true,
          tienePantalla: true,
          enHorario: true,
        },
      ],
      premiosActivos: 0,
      mesas: 0,
    };
    expect(buildListaChequeo({ ...base, plan: [] }).completa).toBe(true);
    const lista = buildListaChequeo({
      ...base,
      plan: [{ condicion: 'colaboradoresPorEvento', texto: 'Sobra uno.' }],
    });
    expect(lista.completa).toBe(false);
    expect(lista.items).toContainEqual(
      expect.objectContaining({ clave: 'plan', ok: false, texto: 'Sobra uno.', enlace: 'equipo' }),
    );
  });
});
