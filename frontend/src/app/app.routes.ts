import { Routes } from '@angular/router';
import { authGuard } from './core/auth/auth.guard';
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
    ],
  },
  { path: '**', redirectTo: '' },
];
