import {
  getAvisosNombre,
  getRevisionNombres,
  getTextoAvisoNombre,
  type DatosRevision,
} from './revision';

const AHORA = new Date('2026-12-05T20:00:00Z');

function buildDatos(datos: Partial<DatosRevision> = {}): DatosRevision {
  return { retos: [], premios: [], sponsors: [], lugares: [], ahora: AHORA, ...datos };
}

const reto = (id: string, nombre: string, extra: Partial<DatosRevision['retos'][number]> = {}) => ({
  id,
  nombre,
  sponsorId: null,
  estado: 'activo',
  disponibleHasta: null,
  ...extra,
});

describe('Revisar los nombres antes de cerrar (HU-M108)', () => {
  describe('getAvisosNombre', () => {
    it('un nombre bien escrito no tiene avisos', () => {
      expect(getAvisosNombre('Selfie en el stand', ['Seguir redes sociales'])).toEqual([]);
    });

    it('un nombre de 40 letras se corta en el PDF; uno de 34, no', () => {
      expect(getAvisosNombre('x'.repeat(40))).toContain('SE_CORTA_EN_PDF');
      expect(getAvisosNombre('x'.repeat(34))).not.toContain('SE_CORTA_EN_PDF');
    });

    it('«Botella» y «botella »: repetidos y con espacios', () => {
      expect(getAvisosNombre('botella ', ['Botella'])).toEqual(['ESPACIOS', 'REPETIDO']);
      expect(getAvisosNombre('Botella', ['botella '])).toEqual(['REPETIDO']);
      expect(getAvisosNombre('Café  con leche')).toEqual(['ESPACIOS']);
    });

    it('repetidos sin tildes ni mayúsculas', () => {
      expect(getAvisosNombre('Café Águila', ['CAFE aguila'])).toContain('REPETIDO');
    });

    it('todo en mayúsculas: más de 4 letras', () => {
      expect(getAvisosNombre('SELFIE EN EL STAND')).toContain('TODO_MAYUSCULAS');
      expect(getAvisosNombre('VIP')).not.toContain('TODO_MAYUSCULAS');
      expect(getAvisosNombre('Taller IA 2026')).not.toContain('TODO_MAYUSCULAS');
    });
  });

  describe('getRevisionNombres', () => {
    const sponsors = [
      { id: 's3', nombre: 'Marca Tres' },
      { id: 's9', nombre: 'TV' },
    ];

    it('un reto sin sponsor que nombra a uno: NOMBRE_DE_SPONSOR con el sugerido', () => {
      const revision = getRevisionNombres(
        buildDatos({
          sponsors,
          retos: [
            reto('r1', 'Seguir redes - Marca Tres'),
            reto('r2', 'Encuesta de salida'),
            reto('r3', 'Trivia', { sponsorId: 's3' }),
          ],
        }),
      );
      expect(revision.retos).toEqual([
        {
          id: 'r1',
          nombre: 'Seguir redes - Marca Tres',
          avisos: ['NOMBRE_DE_SPONSOR'],
          sponsorSugerido: { id: 's3', nombre: 'Marca Tres' },
        },
        { id: 'r2', nombre: 'Encuesta de salida', avisos: ['SIN_SPONSOR'] },
        { id: 'r3', nombre: 'Trivia', avisos: [] },
      ]);
      expect(getTextoAvisoNombre('NOMBRE_DE_SPONSOR', revision.retos[0]!)).toBe(
        'Nombra a Marca Tres pero no la tiene asignada: no va a sumar en el reporte por organización.',
      );
    });

    it('sin falsos positivos: un sponsor de 2 letras no marca los retos', () => {
      const revision = getRevisionNombres(
        buildDatos({ sponsors, retos: [reto('r1', 'Mira la TV del stand')] }),
      );
      expect(revision.retos[0]?.avisos).toEqual(['SIN_SPONSOR']);
    });

    it('un evento sin sponsors no pide sponsor a los retos', () => {
      const revision = getRevisionNombres(buildDatos({ retos: [reto('r1', 'Encuesta')] }));
      expect(revision.retos[0]?.avisos).toEqual([]);
    });

    it('premio con requisito imposible: el reto terminó o está desactivado', () => {
      const revision = getRevisionNombres(
        buildDatos({
          sponsors,
          retos: [
            reto('r1', 'Selfie en el stand', {
              sponsorId: 's3',
              disponibleHasta: new Date('2026-12-05T19:00:00Z'),
            }),
            reto('r2', 'Trivia', { sponsorId: 's3', estado: 'desactivado' }),
            reto('r3', 'Encuesta', { sponsorId: 's3' }),
          ],
          premios: [
            { id: 'p1', nombre: 'Botella', requisito: { tipo: 'retos', retoIds: ['r1', 'r3'] } },
            { id: 'p2', nombre: 'Gorra', requisito: { tipo: 'reto_del_sponsor', sponsorId: 's3' } },
            { id: 'p3', nombre: 'Taza', requisito: { tipo: 'ninguno' } },
          ],
        }),
      );
      const [botella, gorra, taza] = revision.premios;
      expect(botella?.avisos).toEqual(['REQUISITO_IMPOSIBLE']);
      expect(getTextoAvisoNombre('REQUISITO_IMPOSIBLE', botella!)).toBe(
        'Nadie más va a poder canjear «Botella»: pide «Selfie en el stand», que ya terminó o está desactivado.',
      );
      // Todavía queda «Encuesta» del sponsor: se puede.
      expect(gorra?.avisos).toEqual([]);
      expect(taza?.avisos).toEqual([]);
    });

    it('reto de su sponsor: imposible si terminaron todos los del sponsor', () => {
      const revision = getRevisionNombres(
        buildDatos({
          sponsors,
          retos: [reto('r2', 'Trivia', { sponsorId: 's3', estado: 'desactivado' })],
          premios: [
            { id: 'p2', nombre: 'Gorra', requisito: { tipo: 'reto_del_sponsor', sponsorId: 's3' } },
          ],
        }),
      );
      expect(revision.premios[0]).toMatchObject({
        avisos: ['REQUISITO_IMPOSIBLE'],
        retosImposibles: ['Trivia'],
      });
    });

    it('sponsors y lugares: repetidos y mayúsculas', () => {
      const revision = getRevisionNombres(
        buildDatos({
          sponsors: [
            { id: 's1', nombre: 'Marca Uno' },
            { id: 's2', nombre: 'marca uno' },
          ],
          lugares: [{ id: 'l1', nombre: 'AUDITORIO' }],
        }),
      );
      expect(revision.sponsors.map((s) => s.avisos)).toEqual([['REPETIDO'], ['REPETIDO']]);
      expect(revision.lugares[0]?.avisos).toEqual(['TODO_MAYUSCULAS']);
    });
  });
});
