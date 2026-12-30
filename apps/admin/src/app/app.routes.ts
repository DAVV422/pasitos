import { Route } from '@angular/router';
import { canDoActivate, RUTAS_ACCESO, sesionGuard } from '@pasitos/panel';
import { eventoGuard, resumenSponsorGuard } from './eventos/evento.layout';

declare const ngDevMode: boolean | undefined;

/**
 * Rutas del panel. El acceso (HU-201) viene de libs/panel. Las pantallas del evento llevan el
 * permiso de su rol: una pantalla que el rol no usa ni se descarga (HU-204 §5). `/_ui` es el
 * catálogo del design system (T-004 §6): solo existe en desarrollo.
 */
export const appRoutes: Route[] = [
  ...RUTAS_ACCESO,
  { path: '', pathMatch: 'full', redirectTo: 'eventos' },
  {
    path: 'eventos',
    canActivate: [sesionGuard],
    title: 'Mis eventos · Pasitos',
    loadComponent: () => import('./eventos/mis-eventos.page').then((m) => m.MisEventosPage),
  },
  {
    // HU-M508: solo para dueños; a quien no lo es, la página se lo dice.
    path: 'plan',
    canActivate: [sesionGuard],
    title: 'Mi plan · Pasitos',
    loadComponent: () => import('./plan/mi-plan.page').then((m) => m.MiPlanPage),
  },
  {
    // HU-M111: va antes de `eventos/:id` para que `comparar` no se tome como `:id`.
    path: 'eventos/comparar',
    canActivate: [sesionGuard],
    title: 'Comparar eventos · Pasitos',
    loadComponent: () =>
      import('./eventos/comparar-eventos.page').then((m) => m.CompararEventosPage),
  },
  {
    path: 'eventos/:id',
    canActivate: [sesionGuard, eventoGuard],
    loadComponent: () => import('./eventos/evento.layout').then((m) => m.EventoLayout),
    children: [
      {
        path: '',
        pathMatch: 'full',
        canActivate: [resumenSponsorGuard],
        title: 'Resumen · Pasitos',
        loadComponent: () => import('./eventos/resumen.page').then((m) => m.ResumenPage),
      },
      {
        path: 'configuracion',
        canActivate: [canDoActivate('evento.update', 'evento.read')],
        title: 'Configuración · Pasitos',
        loadComponent: () =>
          import('./eventos/configuracion.page').then((m) => m.ConfiguracionPage),
      },
      {
        path: 'retos',
        canActivate: [canDoActivate('contenido.read')],
        title: 'Retos · Pasitos',
        loadComponent: () => import('./eventos/retos.page').then((m) => m.RetosPage),
      },
      {
        path: 'catalogo',
        canActivate: [canDoActivate('contenido.read')],
        title: 'Catálogo · Pasitos',
        loadComponent: () => import('./eventos/catalogo.page').then((m) => m.CatalogoPage),
      },
      ...(['pantalla', 'mesa'] as const).map((tipo) => ({
        path: tipo === 'pantalla' ? 'pantallas' : 'mesas',
        canActivate: [canDoActivate('terminales.read')],
        title: `${tipo === 'pantalla' ? 'Pantallas' : 'Mesas'} · Pasitos`,
        data: { tipo },
        loadComponent: () => import('./eventos/terminales.page').then((m) => m.TerminalesPage),
      })),
      ...(['lugares', 'agenda', 'sponsors', 'preguntas'] as const).map((ruta) => ({
        path: ruta,
        canActivate: [canDoActivate('contenido.read')],
        title: 'Contenido · Pasitos',
        data: { recurso: ruta === 'agenda' ? 'actividades' : ruta },
        loadComponent: () => import('./eventos/contenido.page').then((m) => m.ContenidoPage),
      })),
      {
        // HU-M421.
        path: 'personas',
        canActivate: [canDoActivate('contenido.read')],
        title: 'Personas · Pasitos',
        loadComponent: () => import('./eventos/personas.page').then((m) => m.PersonasPage),
      },
      {
        // HU-414: marcar los lugares en el plano.
        path: 'mapa',
        canActivate: [canDoActivate('contenido.read')],
        title: 'Mapa del evento · Pasitos',
        loadComponent: () => import('./eventos/mapa.page').then((m) => m.MapaPage),
      },
      {
        path: 'alertas',
        canActivate: [canDoActivate('bitacora.read')],
        title: 'Alertas · Pasitos',
        loadComponent: () => import('./eventos/alertas.page').then((m) => m.AlertasPage),
      },
      {
        path: 'ajustes',
        canActivate: [canDoActivate('puntos.ajustar')],
        title: 'Ajustes · Pasitos',
        loadComponent: () => import('./eventos/ajustes.page').then((m) => m.AjustesPage),
      },
      {
        // HU-415: D y C, y los responsables de un reto otorgado (el servidor filtra sus retos).
        path: 'dar-retos',
        canActivate: [canDoActivate('evento.read')],
        title: 'Dar un reto · Pasitos',
        loadComponent: () => import('./eventos/dar-retos.page').then((m) => m.DarRetosPage),
      },
      {
        path: 'mis-pantallas',
        canActivate: [canDoActivate('pantallas.control')],
        title: 'Mis pantallas · Pasitos',
        loadComponent: () => import('./eventos/mis-pantallas.page').then((m) => m.MisPantallasPage),
      },
      {
        path: 'puerta',
        canActivate: [canDoActivate('puerta.use')],
        title: 'Puerta · Pasitos',
        loadComponent: () => import('./eventos/puerta.page').then((m) => m.PuertaPage),
      },
      {
        path: 'puerta/activar',
        canActivate: [canDoActivate('puerta.activar')],
        title: 'Activar cuentas · Pasitos',
        loadComponent: () =>
          import('./eventos/activar-cuentas.page').then((m) => m.ActivarCuentasPage),
      },
      {
        // HU-323: D y C, y los responsables de cada reto (el servidor filtra sus retos).
        path: 'fotos/revisar',
        canActivate: [canDoActivate('evento.read')],
        title: 'Fotos por revisar · Pasitos',
        loadComponent: () => import('./eventos/fotos-revisar.page').then((m) => m.FotosRevisarPage),
      },
      {
        // HU-324: todas las fotos; D y C ven todas, los responsables las de sus retos.
        path: 'fotos',
        canActivate: [canDoActivate('evento.read')],
        title: 'Fotos · Pasitos',
        loadComponent: () => import('./eventos/fotos.page').then((m) => m.FotosPage),
      },
      {
        // HU-401: solo el dueño cierra.
        path: 'cierre',
        canActivate: [canDoActivate('evento.close')],
        title: 'Cerrar el evento · Pasitos',
        loadComponent: () => import('./eventos/cierre.page').then((m) => m.CierrePage),
      },
      {
        // HU-402: el reporte, con el evento cerrado (D C F).
        path: 'reporte',
        canActivate: [canDoActivate('reporte.read')],
        title: 'Reporte del evento · Pasitos',
        loadComponent: () => import('./eventos/reporte.page').then((m) => m.ReportePage),
      },
      {
        // HU-M113: reporte individual de cada sponsor.
        path: 'reporte/sponsor/:sponsorId',
        canActivate: [canDoActivate('reporte.read')],
        title: 'Reporte de una organización · Pasitos',
        loadComponent: () =>
          import('./eventos/reporte-sponsor.page').then((m) => m.ReporteSponsorPage),
      },
      {
        path: 'carnets',
        canActivate: [canDoActivate('ci.verify')],
        title: 'Verificar carnet · Pasitos',
        loadComponent: () => import('./eventos/carnets.page').then((m) => m.CarnetsPage),
      },
      {
        path: 'qr-registro',
        canActivate: [canDoActivate('qr_registro.read')],
        title: 'QR de registro · Pasitos',
        loadComponent: () => import('./eventos/qr-registro.page').then((m) => m.QrRegistroPage),
      },
      {
        path: 'puerta/tarjeta/:asistenteId',
        canActivate: [canDoActivate('puerta.use')],
        title: 'Tarjeta de entrada · Pasitos',
        loadComponent: () =>
          import('./eventos/imprimir-tarjeta.page').then((m) => m.ImprimirTarjetaPage),
      },
      {
        path: 'invitados',
        canActivate: [canDoActivate('invitados.update', 'invitados.read')],
        title: 'Invitados · Pasitos',
        loadComponent: () => import('./eventos/invitados.page').then((m) => m.InvitadosPage),
      },
      {
        path: 'invitados/imprimir',
        canActivate: [canDoActivate('invitados.update')],
        title: 'Tarjetas de invitación · Pasitos',
        loadComponent: () =>
          import('./eventos/imprimir-invitaciones.page').then((m) => m.ImprimirInvitacionesPage),
      },
      {
        path: 'equipo',
        canActivate: [canDoActivate('equipo.read')],
        title: 'Equipo · Pasitos',
        loadComponent: () => import('./eventos/equipo.page').then((m) => m.EquipoPage),
      },
      {
        path: 'bitacora',
        canActivate: [canDoActivate('bitacora.read')],
        title: 'Bitácora · Pasitos',
        loadComponent: () => import('./eventos/bitacora.page').then((m) => m.BitacoraPage),
      },
    ],
  },
  ...(typeof ngDevMode !== 'undefined' && ngDevMode
    ? [
        {
          path: '_ui',
          loadComponent: () =>
            import('./catalogo-ui/catalogo-ui.page').then((modulo) => modulo.CatalogoUiPage),
        },
      ]
    : []),
  { path: '**', redirectTo: 'eventos' },
];
