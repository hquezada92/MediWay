import { Component, inject } from '@angular/core';
import { AuthService } from '../../core/auth/auth.service';

@Component({
  selector: 'app-home',
  standalone: true,
  template: `
    <main class="content">
      <h1>Welcome{{ auth.user()?.name ? ', ' + auth.user()?.name : '' }}</h1>

      <section class="card">
        <h2>Session</h2>
        <dl>
          <dt>Email</dt><dd>{{ auth.user()?.email }}</dd>
          <dt>Tenant</dt><dd>{{ auth.user()?.tenantId ?? 'application-level (cross-tenant)' }}</dd>
          <dt>Roles</dt><dd>{{ auth.user()?.roles.join(', ') }}</dd>
        </dl>
      </section>

      <section class="card">
        <h2>Modules</h2>
        <p class="muted">
          Patients is live under <strong>Patients</strong> in the nav. Files, Appointments, History,
          Notifications and Billing UI land next in Phase 8.
        </p>
      </section>
    </main>
  `,
  styles: `
    .content { max-width: 46rem; margin: 2rem auto; padding: 0 1rem; display: grid; gap: 1.2rem; }
    .card { background: #fff; border-radius: 12px; padding: 1.2rem 1.4rem; box-shadow: 0 4px 14px rgb(0 0 0 / .08); }
    dl { display: grid; grid-template-columns: auto 1fr; gap: .3rem 1rem; margin: 0; }
    dt { font-weight: 600; color: #475569; }
    dd { margin: 0; }
    .muted { color: #64748b; }
    h1 { margin: 0; }
  `,
})
export class Home {
  readonly auth = inject(AuthService);
}
