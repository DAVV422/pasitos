import { Route } from '@angular/router';

/** Rutas del sitio público (Aplicaciones web §7). Cómo se arma cada una: `app.routes.server.ts`. */
export const appRoutes: Route[] = [
  {
    path: '',
    pathMatch: 'full',
    title: 'Pasitos · Cada paso cuenta',
    loadComponent: () => import('./inicio.page').then((m) => m.InicioPage),
  },
  {
    path: 'terminos',
    title: 'Términos y condiciones · Pasitos',
    data: { tipo: 'terminos' },
    loadComponent: () => import('./documento-legal.page').then((m) => m.DocumentoLegalPage),
  },
  {
    path: 'privacidad',
    title: 'Política de privacidad · Pasitos',
    data: { tipo: 'privacidad' },
    loadComponent: () => import('./documento-legal.page').then((m) => m.DocumentoLegalPage),
  },
  {
    // La que reemplazó la 1.7: las anteriores siguen disponibles (política §12).
    path: 'privacidad/beta-1.6',
    title: 'Política de privacidad, versión beta 1.6 · Pasitos',
    data: { tipo: 'privacidad-beta-1.6' },
    loadComponent: () => import('./documento-legal.page').then((m) => m.DocumentoLegalPage),
  },
  {
    // HU-M515: el plan Comunidad y su solicitud, aparte del paquete inicial.
    path: 'comunidad',
    title: 'Plan Comunidad · Pasitos',
    loadComponent: () => import('./comunidad/comunidad.page').then((m) => m.ComunidadPage),
  },
  {
    // HU-405: aparte del paquete inicial (el sitio tiene 80 KB).
    path: 'eventos',
    title: 'Eventos · Pasitos',
    loadComponent: () => import('./eventos/eventos.page').then((m) => m.EventosPage),
  },
  {
    // HU-406: la página pública de cada evento, también aparte del paquete inicial.
    path: 'eventos/:slug',
    loadComponent: () => import('./eventos/evento.page').then((m) => m.EventoPage),
  },
  {
    // HU-M114: el reporte compartido de un sponsor, aparte del paquete inicial.
    path: 'reporte/sponsor/:token',
    title: 'Reporte · Pasitos',
    loadComponent: () => import('./reporte/reporte-sponsor.page').then((m) => m.ReporteSponsorPage),
  },
  {
    // HU-402: el reporte compartido con un enlace, aparte del paquete inicial.
    path: 'reporte/:token',
    title: 'Reporte del evento · Pasitos',
    loadComponent: () => import('./reporte/reporte.page').then((m) => m.ReportePage),
  },
  {
    path: '**',
    title: 'Página no encontrada · Pasitos',
    loadComponent: () => import('./no-encontrado.page').then((m) => m.NoEncontradoPage),
  },
];
