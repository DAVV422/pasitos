import { achicarImagen, ErrorFoto } from './achicar-imagen';

/** Un `<img>` de mentira: «carga» con las medidas dadas, o falla si `medidas` es `null`. */
function stubImagen(medidas: { ancho: number; alto: number } | null): void {
  class ImagenFalsa {
    onload: (() => void) | null = null;
    onerror: (() => void) | null = null;
    naturalWidth = 0;
    naturalHeight = 0;
    set src(_url: string) {
      queueMicrotask(() => {
        if (!medidas) {
          this.onerror?.();
          return;
        }
        this.naturalWidth = medidas.ancho;
        this.naturalHeight = medidas.alto;
        this.onload?.();
      });
    }
  }
  vi.stubGlobal('Image', ImagenFalsa);
}

describe('achicarImagen (HU-322 §5)', () => {
  let medidasCanvas: { ancho: number; alto: number } | null;

  beforeEach(() => {
    medidasCanvas = null;
    vi.stubGlobal('URL', {
      ...URL,
      createObjectURL: vi.fn(() => 'blob:foto'),
      revokeObjectURL: vi.fn(),
    });
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (
      this: HTMLCanvasElement,
    ) {
      medidasCanvas = { ancho: this.width, alto: this.height };
      return { drawImage: vi.fn() } as unknown as CanvasRenderingContext2D;
    } as never);
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((listo) =>
      listo(new Blob(['jpg'], { type: 'image/jpeg' })),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('si createImageBitmap falla (Safari), la abre con un <img> y la achica igual', async () => {
    vi.stubGlobal(
      'createImageBitmap',
      vi.fn(() => Promise.reject(new TypeError('imageOrientation'))),
    );
    stubImagen({ ancho: 4000, alto: 3000 });

    const foto = await achicarImagen(new Blob(['x'], { type: 'image/jpeg' }));

    expect(foto.type).toBe('image/jpeg');
    expect(medidasCanvas).toEqual({ ancho: 1600, alto: 1200 });
  });

  it('un HEIC que el navegador no abre es una falla de formato', async () => {
    vi.stubGlobal(
      'createImageBitmap',
      vi.fn(() => Promise.reject(new Error('no'))),
    );
    stubImagen(null);

    const error = await achicarImagen(new File(['x'], 'IMG_0001.HEIC', { type: '' })).catch(
      (e: unknown) => e,
    );

    expect(error).toBeInstanceOf(ErrorFoto);
    expect((error as ErrorFoto).motivo).toBe('formato');
  });

  it('cualquier otra imagen que no se puede abrir es una falla de lectura', async () => {
    vi.stubGlobal(
      'createImageBitmap',
      vi.fn(() => Promise.reject(new Error('memoria'))),
    );
    stubImagen(null);

    const error = await achicarImagen(new Blob(['x'], { type: 'image/jpeg' })).catch(
      (e: unknown) => e,
    );

    expect(error).toBeInstanceOf(ErrorFoto);
    expect((error as ErrorFoto).motivo).toBe('lectura');
  });
});
