import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { PagedResult, Tenant, User } from '../../core/api/api.models';
import { AdminService } from '../../core/api/billing.service';
import { AuthService } from '../../core/auth/auth.service';
import { I18nService } from '../../core/i18n/i18n.service';
import { TranslatePipe } from '../../shared/pipes/translate.pipe';
import { ToastService } from '../../shared/ui/toast.service';

@Component({
  selector: 'app-users',
  standalone: true,
  imports: [FormsModule, TranslatePipe],
  template: `
    <main class="page">
      <div class="page-header">
        <div class="page-heading">
          <h1>{{ 'users.title' | t }}</h1>
          <p class="page-subtitle">
            @if (auth.hasRole('AppAdmin')) {
              {{ 'users.subtitle.appAdmin' | t }}
            } @else if (auth.hasRole('TenantAdmin')) {
              {{ 'users.subtitle.tenantAdmin' | t }}
            } @else {
              {{ 'users.subtitle.doctor' | t }}
            }
          </p>
        </div>
        <div class="page-actions">
          <button
            type="button"
            class="btn btn-primary"
            [attr.aria-expanded]="showNew"
            (click)="toggleNew()">
            {{ (showNew ? 'common.closeForm' : 'users.new') | t }}
          </button>
        </div>
      </div>

      @if (showNew) {
        <form class="surface surface-pad" (ngSubmit)="create()" novalidate>
          <h2>{{ 'users.createHeading' | t }}</h2>
          <div class="form-grid">
            <div class="field">
              <label for="usr-email">{{ 'users.email' | t }}</label>
              <input
                id="usr-email"
                type="email"
                inputmode="email"
                [(ngModel)]="formEmail"
                name="email"
                autocomplete="off"
                spellcheck="false"
                [placeholder]="'login.emailPlaceholder' | t"
                required />
            </div>
            <div class="field">
              <label for="usr-name">{{ 'users.displayName' | t }}</label>
              <input
                id="usr-name"
                [(ngModel)]="formDisplayName"
                name="displayName"
                autocomplete="name"
                [placeholder]="'users.displayNamePlaceholder' | t"
                required
                maxlength="200" />
            </div>
            <div class="field">
              <label for="usr-role">{{ 'users.role' | t }}</label>
              <select id="usr-role" [(ngModel)]="formRole" name="role">
                @if (auth.hasRole('AppAdmin')) {
                  <option value="TenantAdmin">{{ 'users.role.tenantAdmin' | t }}</option>
                }
                @if (auth.hasRole('AppAdmin', 'TenantAdmin')) {
                  <option value="Doctor">{{ 'role.Doctor' | t }}</option>
                }
                <option value="Assistant">{{ 'role.Assistant' | t }}</option>
              </select>
            </div>
            @if (auth.hasRole('AppAdmin')) {
              <div class="field">
                <label for="usr-tenant">{{ 'users.clinicTenant' | t }}</label>
                <select id="usr-tenant" [(ngModel)]="formTenantId" name="tenant">
                  <option value="">{{ 'users.selectTenant' | t }}</option>
                  @for (t of tenants(); track t.id) {
                    <option [value]="t.id">{{ t.name }}</option>
                  }
                </select>
              </div>
            }
            <div class="field">
              <label for="usr-pass">{{ 'users.tempPassword' | t }}</label>
              <input
                id="usr-pass"
                type="text"
                [(ngModel)]="formPassword"
                name="password"
                autocomplete="new-password"
                spellcheck="false"
                [placeholder]="'users.tempPasswordPlaceholder' | t"
                required
                minlength="8" />
            </div>
          </div>
          @if (formError()) {
            <p class="alert-error" role="alert" aria-live="polite">{{ formError() }}</p>
          }
          <div class="row">
            <button type="button" class="btn" (click)="showNew = false">{{ 'common.cancel' | t }}</button>
            <span class="spacer"></span>
            <button type="submit" class="btn btn-primary" [disabled]="creating()">
              {{ (creating() ? 'common.creating' : 'users.createBtn') | t }}
            </button>
          </div>
        </form>
      }

      @if (loadError()) {
        <p class="alert-error" role="alert" aria-live="polite">{{ loadError() }}</p>
      }

      <section class="surface" aria-label="Users list">
        @if (loading()) {
          <div class="empty-state">
            <p>{{ 'users.loading' | t }}</p>
          </div>
        } @else if (result()?.items.length) {
          <div class="table-wrap">
            <table class="data-table">
              <thead>
                <tr>
                  <th>{{ 'users.email' | t }}</th>
                  <th>{{ 'users.col.name' | t }}</th>
                  <th>{{ 'users.col.roles' | t }}</th>
                  @if (auth.hasRole('AppAdmin')) {
                    <th>{{ 'users.col.clinic' | t }}</th>
                  }
                  <th>{{ 'common.status' | t }}</th>
                </tr>
              </thead>
              <tbody>
                @for (u of result()!.items; track u.id) {
                  <tr>
                    <td><strong>{{ u.email }}</strong></td>
                    <td>{{ u.displayName ?? '—' }}</td>
                    <td>{{ formatRoles(u.roles) }}</td>
                    @if (auth.hasRole('AppAdmin')) {
                      <td class="muted">{{ u.tenantId ? tenantName(u.tenantId) : ('common.platform' | t) }}</td>
                    }
                    <td>
                      <span class="badge" [class]="u.isActive ? 'badge-active' : 'badge-inactive'">
                        {{ (u.isActive ? 'status.active' : 'status.inactive') | t }}
                      </span>
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
          <div class="pager">
            <span class="muted num">{{ 'common.pageOf' | t: { page: result()!.page, totalPages: result()!.totalPages } }}</span>
            <div class="row">
              <button type="button" class="btn btn-sm" [disabled]="!result()!.hasPrevious" (click)="goto(result()!.page - 1)">
                {{ 'common.previous' | t }}
              </button>
              <button type="button" class="btn btn-sm" [disabled]="!result()!.hasNext" (click)="goto(result()!.page + 1)">
                {{ 'common.next' | t }}
              </button>
            </div>
          </div>
        } @else {
          <div class="empty-state">
            <p>{{ 'users.empty' | t }}</p>
            <button type="button" class="btn btn-sm btn-primary" (click)="showNew = true">{{ 'users.createBtn' | t }}</button>
          </div>
        }
      </section>
    </main>
  `,
})
export class Users implements OnInit {
  readonly auth = inject(AuthService);
  private readonly admin = inject(AdminService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);
  private readonly i18n = inject(I18nService);

  result = signal<PagedResult<User> | null>(null);
  tenants = signal<Tenant[]>([]);
  loading = signal(false);
  creating = signal(false);
  formError = signal('');
  loadError = signal('');
  showNew = false;

  page = 1;
  formEmail = '';
  formDisplayName = '';
  formRole = 'Doctor';
  formTenantId = '';
  formPassword = '';

  private tenantMap = new Map<string, string>();

  ngOnInit(): void {
    this.formRole = this.auth.hasRole('AppAdmin', 'TenantAdmin') ? 'Doctor' : 'Assistant';
    this.page = Math.max(1, Number(this.route.snapshot.queryParamMap.get('page')) || 1);
    this.load(this.page);
    if (this.auth.hasRole('AppAdmin')) {
      this.admin.listTenants({ pageSize: 100 }).subscribe((r) => {
        this.tenants.set(r.items);
        this.tenantMap = new Map(r.items.map((t) => [t.id, t.name]));
      });
    }
  }

  toggleNew(): void {
    this.showNew = !this.showNew;
    this.formError.set('');
  }

  tenantName(id: string): string {
    return this.tenantMap.get(id) ?? id.slice(0, 8);
  }

  formatRoles(roles: string[]): string {
    return roles.map((r) => this.i18n.roleLabel(r)).join(', ');
  }

  goto(page: number): void {
    this.page = page;
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { page: page > 1 ? page : null },
      replaceUrl: true,
    });
    this.load(page);
  }

  load(page: number): void {
    this.loading.set(true);
    this.loadError.set('');
    this.admin.listUsers({ page, pageSize: 10 }).subscribe({
      next: (r) => {
        this.result.set(r);
        this.loading.set(false);
      },
      error: () => {
        this.loading.set(false);
        this.loadError.set(this.i18n.t('users.loadError'));
      },
    });
  }

  create(): void {
    this.formError.set('');
    if (!this.formEmail.trim()) {
      this.formError.set(this.i18n.t('users.emailRequired'));
      return;
    }
    if (!this.formDisplayName.trim()) {
      this.formError.set(this.i18n.t('users.nameRequired'));
      return;
    }
    if (this.formPassword.length < 8) {
      this.formError.set(this.i18n.t('users.passwordShort'));
      return;
    }
    if (this.auth.hasRole('AppAdmin') && !this.formTenantId) {
      this.formError.set(this.i18n.t('users.tenantRequired'));
      return;
    }

    this.creating.set(true);
    this.admin
      .createUser({
        email: this.formEmail.trim(),
        password: this.formPassword,
        displayName: this.formDisplayName.trim(),
        role: this.formRole,
        tenantId: this.formTenantId || null,
      })
      .subscribe({
        next: () => {
          this.creating.set(false);
          this.showNew = false;
          this.formEmail = '';
          this.formDisplayName = '';
          this.formPassword = '';
          this.toast.success(this.i18n.t('users.createdToast'));
          this.goto(1);
        },
        error: (e) => {
          this.creating.set(false);
          this.formError.set(e?.error?.errors?.[0]?.message ?? e?.error?.detail ?? this.i18n.t('users.createError'));
        },
      });
  }
}
