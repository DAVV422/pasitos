/**
 * Los textos del plan Comunidad (HU-M515), aprobados el 31/12/2026. Las claves de las opciones son
 * las de `libs/dominio/src/comunidad/esquemas.ts` (lo comprueba la prueba); aquí se copian para no
 * traer Zod al sitio.
 */
type Opciones = readonly { readonly valor: string; readonly texto: string }[];

export const TIPOS: Opciones = [
  { valor: 'comunidad', texto: 'Comunidad o meetup' },
  { valor: 'estudiantil', texto: 'Grupo estudiantil o universitario' },
  { valor: 'fundacion', texto: 'Fundación u organización sin fines de lucro' },
  { valor: 'cultural', texto: 'Grupo cultural o deportivo' },
  { valor: 'otro', texto: 'Otro' },
];

export const EVENTOS: Opciones = [
  { valor: '1', texto: 'Uno' },
  { valor: '2_4', texto: 'Entre 2 y 4' },
  { valor: '5_12', texto: 'Entre 5 y 12' },
  { valor: 'mas_12', texto: 'Más de 12' },
];

export const ENTRADAS: Opciones = [
  { valor: 'gratuita', texto: 'Gratuita' },
  { valor: 'simbolica', texto: 'Con un costo simbólico' },
  { valor: 'pagada', texto: 'Pagada' },
];

export const COMPROMISOS = [
  {
    titulo: 'Carácter del evento',
    texto:
      'La organización no persigue fines de lucro y sus eventos son de entrada gratuita o tienen un costo simbólico.',
  },
  {
    titulo: 'Reconocimiento a Pasitos',
    texto:
      'La organización presenta a Pasitos como aliado o apoyo del evento, con su nombre y logotipo, en los espacios donde reconoce a sus demás aliados: por ejemplo, los materiales de difusión, las pantallas o la página del evento.',
  },
  {
    titulo: 'Difusión de resultados',
    texto:
      'La organización autoriza a Pasitos a mencionar su nombre y el del evento, y a difundir resultados generales, como la cantidad de participantes. Esta difusión no incluye datos personales de los asistentes. La organización puede retirar la autorización en cualquier momento, por escrito, para las publicaciones futuras.',
  },
  {
    titulo: 'Evaluación del servicio',
    texto:
      'Al finalizar cada evento, la organización responde una encuesta breve sobre su experiencia con la plataforma.',
  },
] as const;

export const ALCANCE = [
  {
    titulo: 'Condiciones del plan.',
    texto:
      'La cantidad de eventos, los asistentes, la duración y la vigencia se confirman al aprobar la solicitud. Las ampliaciones se solicitan a Pasitos y se evalúan según cada caso.',
  },
  {
    titulo: 'Evaluación de solicitudes.',
    texto:
      'Pasitos revisa cada solicitud y responde por correo electrónico lo más pronto posible. El envío de la solicitud no garantiza su aprobación.',
  },
  {
    titulo: 'Incumplimiento.',
    texto:
      'Si no se cumplen estos compromisos, Pasitos puede dar por terminado el plan con aviso previo. Los eventos en curso continúan hasta su cierre y la organización conserva el acceso a sus reportes.',
  },
] as const;
