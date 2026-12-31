import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { makeStateKey, TransferState } from '@angular/core';
import {
  CORREO_POR_PUBLICAR,
  getDocumentoLegal,
  type DocumentoLegal,
} from '@pasitos/dominio/legal';
import { AppComponent } from './app.component';
import { appRoutes } from './app.routes';
import { FUENTE_LEGAL } from './fuente-legal';

describe('sitio', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      // Como en el prerender: el texto sale de la fuente del servidor.
      providers: [provideRouter(appRoutes), { provide: FUENTE_LEGAL, useValue: getDocumentoLegal }],
    });
  });

  it('muestra el chip de testnet y el pie con los términos y la privacidad', async () => {
    const fixture = TestBed.createComponent(AppComponent);
    await fixture.whenStable();
    const html = fixture.nativeElement as HTMLElement;
    expect(html.textContent).toContain('Testnet');
    const enlaces = [...html.querySelectorAll('footer a')].map((a) => a.getAttribute('href'));
    expect(enlaces).toEqual(['/comunidad', '/terminos', '/privacidad', '/#contacto']);
  });

  it('una sola barra: la marca lleva al inicio y las secciones están al lado', async () => {
    const fixture = TestBed.createComponent(AppComponent);
    await fixture.whenStable();
    const html = fixture.nativeElement as HTMLElement;
    expect(html.querySelectorAll('header')).toHaveLength(1);
    expect(html.querySelector('header a')?.getAttribute('href')).toBe('/');
    const secciones = [...html.querySelectorAll('header nav a')].map((a) => a.getAttribute('href'));
    expect(secciones).toEqual(['/eventos', '/#como-funciona', '/#preguntas', '/#contacto']);
  });

  it('la landing: portada, secciones y el lugar del formulario de contacto (HU-404)', async () => {
    const harness = await RouterTestingHarness.create('/');
    const pagina = harness.routeNativeElement as HTMLElement;
    expect(pagina.querySelector('h1')?.textContent).toContain('Cada paso cuenta.');
    const titulos = [...pagina.querySelectorAll('h2')].map((h) => h.textContent?.trim());
    expect(titulos).toEqual([
      'Lo que pasa en muchos eventos',
      'Cómo funciona',
      'Números que nadie puede cambiar sin que se note',
      'Preguntas frecuentes',
      '¿Quieres usar Pasitos en tu evento?',
    ]);
    expect(pagina.querySelector('a[href="/#contacto"]')?.textContent).toContain(
      'Quiero usar Pasitos en mi evento',
    );
    expect(pagina.querySelectorAll('details')).toHaveLength(5);
    expect(pagina.querySelector('[data-testid="contacto-form"]')).not.toBeNull();
  });

  it('la landing muestra tres pantallas reales, con su texto y su tamaño (HU-M310)', async () => {
    const harness = await RouterTestingHarness.create('/');
    const pagina = harness.routeNativeElement as HTMLElement;
    const capturas = [...pagina.querySelectorAll('img')];
    expect(capturas.map((img) => img.getAttribute('src'))).toEqual([
      '/pantallas/app-inicio.webp',
      '/pantallas/sala-qr.webp',
      '/pantallas/reporte.webp',
    ]);
    // La primera se ve al entrar: no se difiere. Con ancho y alto, la página no salta.
    expect(capturas.map((img) => img.getAttribute('loading'))).toEqual([null, 'lazy', 'lazy']);
    for (const img of capturas) {
      expect(img.alt.length).toBeGreaterThan(40);
      expect(Number(img.getAttribute('width'))).toBeGreaterThan(0);
      expect(Number(img.getAttribute('height'))).toBeGreaterThan(0);
    }
  });

  it('una dirección que no existe', async () => {
    const harness = await RouterTestingHarness.create('/no-existe');
    const pagina = harness.routeNativeElement as HTMLElement;
    expect(pagina.querySelector('h1')?.textContent).toContain('Página no encontrada');
    const enlaces = [...pagina.querySelectorAll('a')].map((a) => a.getAttribute('href'));
    expect(enlaces).toEqual(['/eventos', '/']);
  });

  it('los términos, con su versión, su fecha y el correo por publicar', async () => {
    const harness = await RouterTestingHarness.create('/terminos');
    const pagina = harness.routeNativeElement as HTMLElement;
    expect(pagina.querySelector('h1')?.textContent).toContain('Términos y condiciones de Pasitos');
    expect(pagina.querySelector('[data-testid="version"]')?.textContent).toMatch(
      /Versión beta 1\.5 · vigente desde el \d{2}\/\d{2}\/\d{4}/,
    );
    expect(pagina.querySelector('[id="13-si-pasitos-se-constituye-como-empresa"]')).not.toBeNull();
    expect(pagina.textContent).toContain(CORREO_POR_PUBLICAR);
  });

  it('la privacidad, con las secciones del carnet y las fotos', async () => {
    const harness = await RouterTestingHarness.create('/privacidad');
    const pagina = harness.routeNativeElement as HTMLElement;
    expect(pagina.querySelector('h1')?.textContent).toContain('Política de privacidad de Pasitos');
    expect(pagina.querySelector('[id="el-carnet-de-identidad"]')).not.toBeNull();
    expect(pagina.querySelector('[id="las-fotos-de-los-retos"]')).not.toBeNull();
    expect(pagina.querySelector('table')).not.toBeNull();
  });

  it('la privacidad enlaza su versión anterior, que dice que ya no vale (HU-M515)', async () => {
    const harness = await RouterTestingHarness.create('/privacidad');
    const vigente = harness.routeNativeElement as HTMLElement;
    expect(vigente.querySelector('a[href="/privacidad/beta-1.6"]')).not.toBeNull();
    await harness.navigateByUrl('/privacidad/beta-1.6');
    const anterior = harness.routeNativeElement as HTMLElement;
    expect(anterior.textContent).toContain('Esta versión ya no vale');
    expect(anterior.querySelector('[data-testid="version"]')?.textContent).toContain('28/12/2026');
  });

  it('en el navegador, el texto sale del estado transferido (no del JavaScript)', async () => {
    TestBed.overrideProvider(FUENTE_LEGAL, { useValue: null });
    TestBed.inject(TransferState).set(
      makeStateKey<DocumentoLegal>('legal-terminos'),
      getDocumentoLegal('terminos'),
    );
    const harness = await RouterTestingHarness.create('/terminos');
    expect(harness.routeNativeElement?.querySelector('h1')?.textContent).toContain('Términos');
  });
});
