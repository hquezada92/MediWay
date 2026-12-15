import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { PagedResult, Tenant, User } from '../../core/api/api.models';
import { AuthService } from '../../core/auth/auth.service';
import { AdminService } from '../../core/api/billing.service';

@Component({
  selector: 'app-users',
  standalone: true,
  imports: [FormsModule],
  template: `
    <main class="content">
      <div class="row">
        <h1>Users</h1>
        <span class="spacer"></span>
        <button class="btn primary" (click)="showNew = !showNew">+ New user</button>
      </div>

      @if (showNew) {
        <form class="card" (ngSubmit)="create()">
          <div class="grid">
            <label>Email
              <input type="email" [(ngModel)]="formEmail" name="email" required />
            </label>
            <label>Display name
              <input [(ngModel)]="formDisplayName" name="displayName" required maxlength="200" />
            </label>
            <label>Role
              <select [(ngModel)]="formRole" name="role">
                <option value="Doctor">Doctor</option>
                <option value="Assistant">Assistant</option>
                @if (auth.hasRole('AppAdmin')) {
                  <option value="TenantAdmin">TenantAdmin</option>
                }
              </select>
            </label>
            @if (auth.hasRole('AppAdmin')) {
              <label>Tenant
                <select [(ngModel)]="formTenantId" name="tenant">
                  <option value="">Select…</option>
                  @for (t of tenants(); track t.id) {
                    <option [value]="t.id">{{ t.name }}</option>
                  }
                </select>
              </label>
            }
            <label>Temporary password
              <input type="text" [(ngModel)]="formPassword" name="password" required minlength="8" />
            </label>
          </div>
          @if (error()) {
            <p class="error">{{ error() }}</p>
          }
          <div class="row">
            <span class="spacer"></span>
            <button type="submit" class="btn primary" [disabled]="!formEmail || !formPassword || !formDisplayName">Create user</button>
          </div>
        </form>
      }

      <div class="card">
        @if (loading()) {
          <p class="muted">Loading…</p>
        } @else if (result()?.items.length) {
          <table>
            <thead><tr><th>Email</th><th>Name</th><th>Roles</th><th>Tenant</th><th>Active</th></tr></thead>
            <tbody>
              @for (u of result()!.items; track u.id) {
                <tr>
                  <td>{{ u.email }}</td>
                  <td>{{ u.displayName ?? '—' }}</td>
                  <td>{{ u.roles.join(', ') }}</td>
                  <td class="muted">{{ u.tenantId ? tenantName(u.tenantId) : 'app-level' }}</td>
                  <td>{{ u.isActive ? 'yes' : 'no' }}</td>
                </tr>
              }
            </tbody>
          </table>
          <div class="row pager">
            <span class="muted">Page {{ result()!.page }} / {{ result()!.totalPages }}</span>
            <span class="spacer"></span>
            <button class="btn small" [disabled]="!result()!.hasPrevious" (click)="load(result()!.page - 1)">Prev</button>
            <button class="btn small" [disabled]="!result()!.hasNext" (click)="load(result()!.page + 1)">Next</button>
          </div>
        } @else {
          <p class="muted">No users in scope.</p>
        }
      </div>
    </main>
  `,
  styles: `
    .content { max-width: 60rem; margin: 2rem auto; padding: 0 1rem; display: grid; gap: 1rem; }
    .row { display: flex; align-items: center; gap: .8rem; }
    .spacer { flex: 1; }
    .card { background: #fff; border-radius: 12px; padding: 1.2rem 1.4rem; box-shadow: 0 4px 14px rgb(0 0 0 / .08); display: grid; gap: .9rem; }
    .grid { display: grid; grid-template-columns: 1fr 1fr; gap: .9rem; }
    label { display: grid; gap: .3rem; font-size: .85rem; font-weight: 600; color: #334155; }
    input, select { padding: .45rem .6rem; border: 1px solid #cbd5e1; border-radius: 8px; font: inherit; }
    table { width: 100%; border-collapse: collapse; }
    th, td { text-align: left; padding: .5rem .6rem; border-bottom: 1px solid #e2e8f0; font-size: .9rem; }
    th { color: #475569; }
    .btn { padding: .45rem .9rem; border-radius: 8px; border: 1px solid #cbd5e1; background: #fff; cursor: pointer; font: inherit; }
    .btn.primary { background: #0f766e; border-color: #0f766e; color: #fff; font-weight: 600; }
    .btn.small { padding: .25rem .6rem; font-size: .82rem; }
    .btn:disabled { opacity: .5; cursor: not-allowed; }
    .pager { margin-top: .4rem; }
    .muted { color: #64748b; }
    .error { color: #b91c1c; margin: 0; }
    h1 { margin: 0; }
  `,
})
export class Users implements OnInit {
  readonly auth = inject(AuthService);
  private readonly admin = inject(AdminService);

  result = signal<PagedResult<User> | null>(null);
  tenants = signal<Tenant[]>([]);
  loading = signal(false);
  error = signal('');
  showNew = false;
  formEmail = '';
  formDisplayName = '';
  formRole = 'Doctor';
  formTenantId = '';
  formPassword = '';

  private tenantMap = new Map<string, string>();

  ngOnInit(): void {
    this.load(1);
    if (this.auth.hasRole('AppAdmin')) {
      this.admin.listTenants({ pageSize: 100 }).subscribe((r) => {
        this.tenants.set(r.items);
        this.tenantMap = new Map(r.items.map((t) => [t.id, t.name]));
      });
    }
  }

  tenantName(id: string): string {
    return this.tenantMap.get(id) ?? id.slice(0, 8);
  }

  load(page: number): void {
    this.loading.set(true);
    this.admin.listUsers({ page, pageSize: 10 }).subscribe({
      next: (r) => {
        this.result.set(r);
        this.loading.set(false);
      },
      error: () => this.loading.set(false),
    });
  }

  create(): void {
    this.error.set('');
    this.admin
      .createUser({
        email: this.formEmail,
        password: this.formPassword,
        displayName: this.formDisplayName,
        role: this.formRole,
        tenantId: this.formTenantId || null,
      })
      .subscribe({
        next: () => {
          this.showNew = false;
          this.formEmail = '';
          this.formDisplayName = '';
          this.formPassword = '';
          this.load(1);
        },
        error: (e) => this.error.set(e?.error?.errors?.[0]?.message ?? e?.error?.detail ?? 'Create failed.'),
      });
  }
}
