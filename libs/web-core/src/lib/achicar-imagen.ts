import {
  CALIDAD_FOTO_CELULAR,
  getMedidasAchicadas,
  isFotoHeic,
  LADO_FOTO_CELULAR,
  type FallaFotoCelular,
} from '@pasitos/dominio';

/** No se pudo preparar la foto; `motivo` elige el texto de `TEXTOS_FALLA_FOTO_CELULAR`. */
export class ErrorFoto extends Error {
  constructor(
    readonly motivo: FallaFotoCelular,
    options?: { cause?: unknown },
  ) {
    super(`No se pudo preparar la foto (${motivo}).`, options);
    this.name = 'ErrorFoto';
  }
}

/** La imagen ya decodificada, lista para dibujar en el canvas. */
interface ImagenLeida {
  readonly fuente: CanvasImageSource;
  readonly ancho: number;
  readonly alto: number;
  close(): void;
}

/**
 * Achica una foto en el celular antes de subirla (HU-322 §5): respeta la orientación de la cámara,
 * deja el lado mayor en 1600 px y la vuelve a codificar en JPEG al 0,8. El canvas no copia los
 * metadatos: la ubicación GPS no sale del celular. Suele quedar entre 250 y 400 KB.
 *
 * Si algo falla lanza `ErrorFoto`: `formato` si es un HEIC que el navegador no abre, `lectura` en
 * cualquier otro caso.
 */
export async function achicarImagen(
  archivo: Blob,
  ladoMaximo = LADO_FOTO_CELULAR,
  calidad = CALIDAD_FOTO_CELULAR,
): Promise<Blob> {
  let imagen: ImagenLeida;
  try {
    imagen = await readImagen(archivo);
  } catch (error) {
    const nombre = archivo instanceof File ? archivo.name : '';
    throw new ErrorFoto(isFotoHeic(archivo.type, nombre) ? 'formato' : 'lectura', {
      cause: error,
    });
  }
  try {
    const { ancho, alto } = getMedidasAchicadas(imagen.ancho, imagen.alto, ladoMaximo);
    const canvas = document.createElement('canvas');
    canvas.width = ancho;
    canvas.height = alto;
    const contexto = canvas.getContext('2d');
    if (!contexto) throw new ErrorFoto('lectura');
    contexto.drawImage(imagen.fuente, 0, 0, ancho, alto);
    return await new Promise<Blob>((listo, falla) =>
      canvas.toBlob(
        (blob) => (blob ? listo(blob) : falla(new ErrorFoto('lectura'))),
        'image/jpeg',
        calidad,
      ),
    );
  } catch (error) {
    throw error instanceof ErrorFoto ? error : new ErrorFoto('lectura', { cause: error });
  } finally {
    imagen.close();
  }
}

/**
 * Decodifica la foto. Primero con `createImageBitmap`. Algunos Safari no aceptan
 * `imageOrientation: 'from-image'` o fallan con un `Blob`; ahí se usa un `<img>`, que en Safari
 * 13.4+ y Chrome 81+ ya respeta la orientación EXIF al dibujarlo en el canvas.
 */
async function readImagen(archivo: Blob): Promise<ImagenLeida> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(archivo, { imageOrientation: 'from-image' });
      return {
        fuente: bitmap,
        ancho: bitmap.width,
        alto: bitmap.height,
        close: () => bitmap.close(),
      };
    } catch {
      // Se intenta con el <img>.
    }
  }
  return readConImg(archivo);
}

function readConImg(archivo: Blob): Promise<ImagenLeida> {
  const url = URL.createObjectURL(archivo);
  const img = new Image();
  return new Promise<ImagenLeida>((listo, falla) => {
    img.onload = () => {
      if (!img.naturalWidth || !img.naturalHeight) {
        URL.revokeObjectURL(url);
        falla(new Error('La imagen no tiene medidas.'));
        return;
      }
      listo({
        fuente: img,
        ancho: img.naturalWidth,
        alto: img.naturalHeight,
        close: () => URL.revokeObjectURL(url),
      });
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      falla(new Error('El navegador no pudo abrir la imagen.'));
    };
    img.src = url;
  });
}
