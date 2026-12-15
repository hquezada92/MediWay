import { Component, inject } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { AuthService } from '../auth/auth.service';

@Component({
  selector: 'app-shell',
  standalone: true,
  imports: [RouterLink, RouterLinkActive, RouterOutlet],
  template: `
    <header class="topbar">
      <strong class="brand">MediWay</strong>
      <nav>
        <a routerLink="/" routerLinkActive="active" [routerLinkActiveOptions]="{ exact: true }">Home</a>
        <a routerLink="/patients" routerLinkActive="active">Patients</a>
        <a routerLink="/appointments" routerLinkActive="active">Appointments</a>
        <a routerLink="/files" routerLinkActive="active">Files</a>
        <a routerLink="/history" routerLinkActive="active">History</a>
        <a routerLink="/notifications" routerLinkActive="active">Notifications</a>
        <a routerLink="/billing" routerLinkActive="active">Billing</a>
        @if (auth.hasRole('AppAdmin')) {
          <a routerLink="/tenants" routerLinkActive="active">Tenants</a>
        }
        @if (auth.hasRole('AppAdmin', 'TenantAdmin')) {
          <a routerLink="/users" routerLinkActive="active">Users</a>
        }
      </nav>
      <span class="spacer"></span>
      <span class="who">{{ auth.user()?.name }}</span>
      <button class="link" (click)="auth.logout()">Sign out</button>
    </header>
    <router-outlet />
  `,
  styles: `
    .topbar { display: flex; align-items: center; gap: 1.2rem; padding: .8rem 1.2rem;
              background: #0f766e; color: #fff; position: sticky; top: 0; z-index: 10; }
    .brand { font-size: 1.05rem; }
    nav { display: flex; gap: .9rem; }
    nav a { color: #ccfbf1; text-decoration: none; font-weight: 600; padding: .25rem .5rem; border-radius: 6px; }
    nav a.active { background: rgb(255 255 255 / .18); color: #fff; }
    .spacer { flex: 1; }
    .who { color: #ccfbf1; font-size: .9rem; }
    .link { background: none; border: 0; color: #e2e8f0; cursor: pointer; text-decoration: underline; font: inherit; }
  `,
})
export class Shell {
  readonly auth = inject(AuthService);
}
