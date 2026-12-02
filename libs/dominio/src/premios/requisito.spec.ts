import {
  describePideRequisito,
  describeRequisito,
  getRequisitoPendiente,
  toRequisitoPremio,
  type RetoRequisito,
} from './requisito';

const RETOS: RetoRequisito[] = [
  { id: 'r1', nombre: 'Selfie en el stand', sponsorId: 's3' },
  { id: 'r2', nombre: 'Seguir redes sociales', sponsorId: 's3' },
  { id: 'r3', nombre: 'Trivia', sponsorId: 's1' },
  { id: 'r4', nombre: 'Encuesta de salida', sponsorId: null },
];

describe('Premio que pide un reto (HU-M117)', () => {
  describe('getRequisitoPendiente', () => {
    it('sin requisito, nunca falta nada', () => {
      expect(getRequisitoPendiente({ tipo: 'ninguno' }, new Set(), RETOS)).toBeNull();
    });

    it('reto del sponsor: vale cualquiera de los suyos', () => {
      const requisito = { tipo: 'reto_del_sponsor', sponsorId: 's3' } as const;
      expect(getRequisitoPendiente(requisito, new Set(), RETOS)).toEqual({
        tipo: 'reto_del_sponsor',
        faltan: [
          { id: 'r1', nombre: 'Selfie en el stand' },
          { id: 'r2', nombre: 'Seguir redes sociales' },
        ],
      });
      expect(getRequisitoPendiente(requisito, new Set(['r2']), RETOS)).toBeNull();
    });

    it('reto del sponsor: los retos de otro sponsor o sin sponsor no cuentan', () => {
      const requisito = { tipo: 'reto_del_sponsor', sponsorId: 's3' } as const;
      expect(getRequisitoPendiente(requisito, new Set(['r3', 'r4']), RETOS)).not.toBeNull();
    });

    it('reto del sponsor: un sponsor sin retos no se puede cumplir', () => {
      const requisito = { tipo: 'reto_del_sponsor', sponsorId: 's9' } as const;
      expect(getRequisitoPendiente(requisito, new Set(['r1', 'r2', 'r3']), RETOS)).toEqual({
        tipo: 'reto_del_sponsor',
        faltan: [],
      });
    });

    it('estos retos: hay que cumplirlos todos; faltan los que no cumplió', () => {
      const requisito = { tipo: 'retos', retoIds: ['r1', 'r3'] } as const;
      expect(getRequisitoPendiente(requisito, new Set(['r1']), RETOS)).toEqual({
        tipo: 'retos',
        faltan: [{ id: 'r3', nombre: 'Trivia' }],
      });
      expect(getRequisitoPendiente(requisito, new Set(['r1', 'r3']), RETOS)).toBeNull();
    });

    it('un reto anulado no está en los cumplidos: no cuenta', () => {
      // Quien arma `retosCumplidos` deja afuera los anulados; aquí solo se ve que sin él falta.
      const requisito = { tipo: 'retos', retoIds: ['r4'] } as const;
      expect(getRequisitoPendiente(requisito, new Set(), RETOS)?.faltan).toHaveLength(1);
    });
  });

  describe('describeRequisito', () => {
    it('reto del sponsor', () => {
      const pendiente = { tipo: 'reto_del_sponsor', faltan: [] } as const;
      expect(describeRequisito(pendiente, { sponsor: 'Marca Tres' })).toBe(
        'Completa un reto de Marca Tres.',
      );
      expect(describeRequisito(pendiente, { sponsor: 'Marca Tres', premio: 'Botella' })).toBe(
        'Para canjear Botella, completa un reto de Marca Tres.',
      );
      expect(describeRequisito(pendiente, { sponsor: 'Marca Tres', chip: true })).toBe(
        'Completa un reto de Marca Tres',
      );
    });

    it('estos retos: uno, dos o tres nombres', () => {
      const uno = { tipo: 'retos', faltan: [{ id: 'r1', nombre: 'Selfie en el stand' }] } as const;
      expect(describeRequisito(uno)).toBe('Completa «Selfie en el stand».');
      const tres = {
        tipo: 'retos',
        faltan: [
          { id: 'r1', nombre: 'A' },
          { id: 'r2', nombre: 'B' },
          { id: 'r3', nombre: 'C' },
        ],
      } as const;
      expect(describeRequisito(tres, { premio: 'Gorra' })).toBe(
        'Para canjear Gorra, completa «A», «B» y «C».',
      );
    });
  });

  it('describePideRequisito: el texto del panel y de la mesa', () => {
    const retos = new Map(RETOS.map((r) => [r.id, r.nombre]));
    expect(describePideRequisito({ tipo: 'ninguno' }, { retos })).toBeNull();
    expect(
      describePideRequisito(
        { tipo: 'reto_del_sponsor', sponsorId: 's3' },
        {
          sponsor: 'Marca Tres',
          retos,
        },
      ),
    ).toBe('Pide un reto de Marca Tres');
    expect(describePideRequisito({ tipo: 'retos', retoIds: ['r1', 'r3'] }, { retos })).toBe(
      'Pide: Selfie en el stand, Trivia',
    );
  });

  it('toRequisitoPremio: de las columnas al requisito', () => {
    expect(toRequisitoPremio('ninguno', 's1', [])).toEqual({ tipo: 'ninguno' });
    expect(toRequisitoPremio('reto_del_sponsor', 's1', [])).toEqual({
      tipo: 'reto_del_sponsor',
      sponsorId: 's1',
    });
    // Sin sponsor la base no lo deja guardar; si pasara, no se bloquea a nadie.
    expect(toRequisitoPremio('reto_del_sponsor', null, [])).toEqual({ tipo: 'ninguno' });
    expect(toRequisitoPremio('retos', null, ['r1'])).toEqual({ tipo: 'retos', retoIds: ['r1'] });
  });
});
