import type { ResumenEnVivo } from '@pasitos/dominio';
import type { NombreIcono, Tono } from '@pasitos/ui';

export interface ItemAtencion {
  readonly texto: string;
  readonly ruta: string;
  readonly icono: NombreIcono;
  readonly tono: Tono;
}

/** Lo que necesita atención en el Resumen (HU-M306), lo más urgente primero. Sin nada, vacío. */
export function buildAtencion(atencion: ResumenEnVivo['atencion']): readonly ItemAtencion[] {
  const items: readonly (Omit<ItemAtencion, 'texto'> & {
    total: number | null;
    una: string;
    varias: string;
  })[] = [
    {
      total: atencion.alertas,
      una: 'alerta abierta',
      varias: 'alertas abiertas',
      ruta: 'alertas',
      icono: 'alert',
      tono: 'rosa',
    },
    {
      total: atencion.pantallasSinConectar,
      una: 'pantalla sin conectar',
      varias: 'pantallas sin conectar',
      ruta: 'pantallas',
      icono: 'monitor',
      tono: 'rosa',
    },
    {
      total: atencion.fotos,
      una: 'foto por revisar',
      varias: 'fotos por revisar',
      ruta: 'fotos/revisar',
      icono: 'image',
      tono: 'violeta',
    },
    {
      total: atencion.retosAgotados,
      una: 'reto agotado',
      varias: 'retos agotados',
      ruta: 'retos',
      icono: 'trophy',
      tono: 'ambar',
    },
    {
      total: atencion.premiosConPocas,
      una: 'premio con pocas unidades',
      varias: 'premios con pocas unidades',
      ruta: 'catalogo',
      icono: 'gift',
      tono: 'ambar',
    },
  ];
  return items
    .filter((item) => (item.total ?? 0) > 0)
    .map(({ total, una, varias, ruta, icono, tono }) => ({
      texto: `${total} ${total === 1 ? una : varias}`,
      ruta,
      icono,
      tono,
    }));
}
