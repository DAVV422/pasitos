import { Route } from '@angular/router';
import { RUTAS_ACCESO, sesionGuard } from '@pasitos/panel';

/** Rutas de la consola (HU-202). El acceso (HU-201) y las invitaciones vienen de libs/panel. */
export const appRoutes: Route[] = [
  ...RUTAS_ACCESO,
  {
    path: '',
    canActivate: [sesionGuard],
    loadComponent: () => import('./consola/consola.layout').then((m) => m.ConsolaLayout),
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'organizaciones' },
      {
        path: 'organizaciones',
        title: 'Organizaciones · Consola',
        loadComponent: () =>
          import('./consola/organizaciones.page').then((m) => m.OrganizacionesPage),
      },
      {
        path: 'organizaciones/:id',
        title: 'Organización · Consola',
        loadComponent: () => import('./consola/organizacion.page').then((m) => m.OrganizacionPage),
      },
      {
        path: 'eventos',
        title: 'Eventos · Consola',
        loadComponent: () => import('./consola/eventos.page').then((m) => m.EventosPage),
      },
      {
        path: 'eventos/:id',
        title: 'Evento · Consola',
        loadComponent: () => import('./consola/evento.page').then((m) => m.EventoPage),
      },
      {
        path: 'planes',
        title: 'Planes · Consola',
        loadComponent: () => import('./consola/planes.page').then((m) => m.PlanesPage),
      },
      {
        path: 'planes/:id',
        title: 'Plan · Consola',
        loadComponent: () => import('./consola/plan.page').then((m) => m.PlanPage),
      },
      {
        path: 'suscripciones',
        title: 'Suscripciones · Consola',
        loadComponent: () =>
          import('./consola/suscripciones.page').then((m) => m.SuscripcionesPage),
      },
      {
        path: 'pagos',
        title: 'Pagos · Consola',
        loadComponent: () => import('./consola/pagos.page').then((m) => m.PagosPage),
      },
      {
        path: 'costo-red',
        title: 'Costo de red · Consola',
        loadComponent: () => import('./consola/costo-red.page').then((m) => m.CostoRedPage),
      },
      {
        path: 'usuarios',
        title: 'Personas · Consola',
        loadComponent: () => import('./consola/usuarios.page').then((m) => m.UsuariosPage),
      },
      {
        path: 'usuarios/:id',
        title: 'Persona · Consola',
        loadComponent: () => import('./consola/usuario.page').then((m) => m.UsuarioPage),
      },
      {
        path: 'solicitudes',
        title: 'Solicitudes · Consola',
        loadComponent: () => import('./consola/solicitudes.page').then((m) => m.SolicitudesPage),
      },
      {
        path: 'solicitudes/:id',
        title: 'Solicitud · Consola',
        loadComponent: () => import('./consola/solicitud.page').then((m) => m.SolicitudPage),
      },
      {
        path: 'contactos',
        title: 'Contactos · Consola',
        loadComponent: () => import('./consola/contactos.page').then((m) => m.ContactosPage),
      },
      {
        path: 'contactos/:id',
        title: 'Contacto · Consola',
        loadComponent: () => import('./consola/contacto.page').then((m) => m.ContactoPage),
      },
      {
        path: 'bitacora',
        title: 'Bitácora · Consola',
        loadComponent: () => import('./consola/bitacora.page').then((m) => m.BitacoraPage),
      },
    ],
  },
  { path: '**', redirectTo: '' },
];
