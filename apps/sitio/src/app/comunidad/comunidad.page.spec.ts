import { TestBed } from '@angular/core/testing';
import {
  ENTRADAS_COMUNIDAD,
  esquemaSolicitudComunidad,
  EVENTOS_ANIO,
  TIPOS_COMUNIDAD,
} from '@pasitos/dominio/esquemas';
import { ComunidadPage } from './comunidad.page';
import { ENTRADAS, EVENTOS, TIPOS } from './textos';

function responder(estado: number, cuerpo: object = {}) {
  return vi
    .spyOn(globalThis, 'fetch')
    .mockResolvedValue(new Response(JSON.stringify(cuerpo), { status: estado }));
}

const DATOS = {
  nombre: 'Comunidad de Ejemplo',
  enlace: 'instagram.com/ejemplo',
  responsable: 'Carla Rojas',
  email: 'carla@example.com',
  tipo: 'comunidad',
  entrada: 'gratuita',
  asistentesAprox: '100_300',
  eventosAnio: '2_4',
};

async function llenarYEnviar() {
  const fixture = TestBed.createComponent(ComunidadPage);
  await fixture.whenStable();
  const html = fixture.nativeElement as HTMLElement;
  for (const [nombre, valor] of Object.entries(DATOS)) {
    const campo = html.querySelector<HTMLInputElement>(`[name="${nombre}"]`);
    if (!campo) throw new Error(`Falta el campo ${nombre}`);
    campo.value = valor;
  }
  html.querySelectorAll<HTMLInputElement>('[type=checkbox]').forEach((c) => (c.checked = true));
  html.querySelector('form')?.dispatchEvent(new Event('submit', { cancelable: true }));
  await new Promise((r) => setTimeout(r, 0));
  await fixture.whenStable();
  return html;
}

describe('plan Comunidad (HU-M515)', () => {
  afterEach(() => vi.restoreAllMocks());

  it('las opciones son las mismas del dominio', () => {
    const pares = (opciones: typeof TIPOS) =>
      Object.fromEntries(opciones.map((o) => [o.valor, o.texto]));
    expect(pares(TIPOS)).toEqual(TIPOS_COMUNIDAD);
    expect(pares(EVENTOS)).toEqual(EVENTOS_ANIO);
    expect(pares(ENTRADAS)).toEqual(ENTRADAS_COMUNIDAD);
  });

  it('muestra los cinco compromisos y envía lo que espera el API', async () => {
    const fetch = responder(201);
    const html = await llenarYEnviar();
    expect(html.querySelectorAll('ol > li')).toHaveLength(5);
    expect(fetch.mock.calls[0]?.[0]).toBe('/api/v1/publico/solicitudes-comunidad');
    const cuerpo = JSON.parse(String(fetch.mock.calls[0]?.[1]?.body)) as Record<string, unknown>;
    expect(cuerpo).toMatchObject({ ...DATOS, aceptaCompromisos: true, aceptaPrivacidad: true });
    expect(esquemaSolicitudComunidad.safeParse(cuerpo).success).toBe(true);
    expect(html.querySelector('[data-testid="enviada"]')?.textContent).toContain(
      'revisa la carpeta de correo no deseado',
    );
  });

  it('muestra los errores del servidor sin perder lo escrito', async () => {
    responder(400, {
      detail: 'Revisa los campos marcados.',
      errors: [{ field: 'enlace', message: 'Escribe un enlace válido.' }],
    });
    const html = await llenarYEnviar();
    expect(html.querySelector('[role="alert"]')?.textContent).toContain('Revisa los campos');
    expect(html.textContent).toContain('Escribe un enlace válido.');
    expect(html.querySelector<HTMLInputElement>('[name="nombre"]')?.value).toBe(DATOS.nombre);
  });
});
