import { Routes } from '@angular/router';
import { authGuard, roleGuard } from './core/auth/auth.guard';
import { Shell } from './core/shell/shell';

export const routes: Routes = [
  {
    path: 'login',
    loadComponent: () => import('./features/auth/login').then((m) => m.Login),
  },
  {
    path: '',
    canActivate: [authGuard],
    component: Shell,
    children: [
      { path: '', loadComponent: () => import('./features/home/home').then((m) => m.Home) },
      {
        path: 'patients',
        loadComponent: () => import('./features/patients/patient-list').then((m) => m.PatientList),
      },
      {
        path: 'patients/new',
        loadComponent: () => import('./features/patients/patient-form').then((m) => m.PatientForm),
      },
      {
        path: 'patients/:id/edit',
        loadComponent: () => import('./features/patients/patient-form').then((m) => m.PatientForm),
      },
      {
        path: 'appointments',
        loadComponent: () => import('./features/appointments/appointment-list').then((m) => m.AppointmentList),
      },
      {
        path: 'appointments/new',
        loadComponent: () => import('./features/appointments/appointment-form').then((m) => m.AppointmentForm),
      },
      {
        path: 'appointments/:id',
        loadComponent: () => import('./features/appointments/appointment-detail').then((m) => m.AppointmentDetail),
      },
      {
        path: 'files',
        loadComponent: () => import('./features/files/file-list').then((m) => m.FileList),
      },
      {
        path: 'files/:id',
        loadComponent: () => import('./features/files/file-detail').then((m) => m.FileDetail),
      },
      {
        path: 'history',
        loadComponent: () => import('./features/history/history').then((m) => m.History),
      },
      {
        path: 'notifications',
        loadComponent: () => import('./features/notifications/notifications').then((m) => m.Notifications),
      },
      {
        path: 'billing',
        loadComponent: () => import('./features/billing/billing').then((m) => m.Billing),
      },
      {
        path: 'tenants',
        canActivate: [roleGuard('AppAdmin')],
        loadComponent: () => import('./features/admin/tenants').then((m) => m.Tenants),
      },
      {
        path: 'users',
        canActivate: [roleGuard('AppAdmin', 'TenantAdmin')],
        loadComponent: () => import('./features/admin/users').then((m) => m.Users),
      },
    ],
  },
  { path: '**', redirectTo: '' },
];
