import { Routes } from '@angular/router';
import { authGuard, roleGuard } from './core/auth/auth.guard';
import { Shell } from './core/shell/shell';
import { unsavedChangesGuard } from './shared/guards/unsaved-changes.guard';

export const routes: Routes = [
  {
    path: 'login',
    title: 'Sign in — MediWay',
    loadComponent: () => import('./features/auth/login').then((m) => m.Login),
  },
  {
    path: '',
    canActivate: [authGuard],
    component: Shell,
    children: [
      {
        path: '',
        title: 'Home — MediWay',
        loadComponent: () => import('./features/home/home').then((m) => m.Home),
      },
      // Clinical care routes: Doctor & Assistant only (no PHI access for AppAdmin/TenantAdmin).
      {
        path: 'patients',
        title: 'Patients — MediWay',
        canActivate: [roleGuard('Doctor', 'Assistant')],
        loadComponent: () => import('./features/patients/patient-list').then((m) => m.PatientList),
      },
      {
        path: 'patients/new',
        title: 'New patient — MediWay',
        canActivate: [roleGuard('Doctor', 'Assistant')],
        canDeactivate: [unsavedChangesGuard],
        loadComponent: () => import('./features/patients/patient-form').then((m) => m.PatientForm),
      },
      {
        path: 'patients/:id/edit',
        title: 'Edit patient — MediWay',
        canActivate: [roleGuard('Doctor', 'Assistant')],
        canDeactivate: [unsavedChangesGuard],
        loadComponent: () => import('./features/patients/patient-form').then((m) => m.PatientForm),
      },
      {
        path: 'appointments',
        title: 'Appointments — MediWay',
        canActivate: [roleGuard('Doctor', 'Assistant')],
        loadComponent: () => import('./features/appointments/appointment-list').then((m) => m.AppointmentList),
      },
      {
        path: 'appointments/new',
        title: 'Schedule appointment — MediWay',
        canActivate: [roleGuard('Doctor', 'Assistant')],
        canDeactivate: [unsavedChangesGuard],
        loadComponent: () => import('./features/appointments/appointment-form').then((m) => m.AppointmentForm),
      },
      {
        path: 'appointments/:id',
        title: 'Appointment details — MediWay',
        canActivate: [roleGuard('Doctor', 'Assistant')],
        canDeactivate: [unsavedChangesGuard],
        loadComponent: () => import('./features/appointments/appointment-detail').then((m) => m.AppointmentDetail),
      },
      {
        path: 'files',
        title: 'Patient files — MediWay',
        canActivate: [roleGuard('Doctor', 'Assistant')],
        loadComponent: () => import('./features/files/file-list').then((m) => m.FileList),
      },
      {
        path: 'files/:id',
        title: 'Patient file — MediWay',
        canActivate: [roleGuard('Doctor', 'Assistant')],
        loadComponent: () => import('./features/files/file-detail').then((m) => m.FileDetail),
      },
      {
        path: 'history',
        title: 'Appointment history — MediWay',
        canActivate: [roleGuard('Doctor', 'Assistant')],
        loadComponent: () => import('./features/history/history').then((m) => m.History),
      },
      {
        path: 'billing',
        title: 'Billing — MediWay',
        canActivate: [roleGuard('Doctor', 'Assistant')],
        loadComponent: () => import('./features/billing/billing').then((m) => m.Billing),
      },
      {
        path: 'clinic-tests',
        title: 'Test catalog — MediWay',
        canActivate: [roleGuard('TenantAdmin', 'Doctor')],
        loadComponent: () => import('./features/tests/clinic-tests').then((m) => m.ClinicTests),
      },
      // Notifications: Doctor/Assistant see delivery log; AppAdmin edits templates; TenantAdmin views templates.
      {
        path: 'notifications',
        title: 'Notifications — MediWay',
        canDeactivate: [unsavedChangesGuard],
        loadComponent: () => import('./features/notifications/notifications').then((m) => m.Notifications),
      },
      // Administration & team provisioning
      {
        path: 'tenants',
        title: 'Tenants — MediWay',
        canActivate: [roleGuard('AppAdmin')],
        loadComponent: () => import('./features/admin/tenants').then((m) => m.Tenants),
      },
      {
        path: 'users',
        title: 'Users — MediWay',
        canActivate: [roleGuard('AppAdmin', 'TenantAdmin', 'Doctor')],
        loadComponent: () => import('./features/admin/users').then((m) => m.Users),
      },
      {
        path: 'audit-logs',
        title: 'Audit logs — MediWay',
        canActivate: [roleGuard('AppAdmin', 'TenantAdmin')],
        loadComponent: () => import('./features/admin/audit-logs').then((m) => m.AuditLogs),
      },
    ],
  },
  { path: '**', redirectTo: '' },
];
