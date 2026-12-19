import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { PagedResult, Tenant } from '../../core/api/api.models';
import { AdminService } from '../../core/api/billing.service';
import { I18nService } from '../../core/i18n/i18n.service';
import { ClinicalDatePipe } from '../../shared/pipes/clinical-format.pipe';
import { StatusLabelPipe, TranslatePipe } from '../../shared/pipes/translate.pipe';
import { DialogService } from '../../shared/ui/dialog.service';
import { ToastService } from '../../shared/ui/toast.service';

@Component({
  selector: 'app-tenants',
  standalone: true,
  imports: [FormsModule, ClinicalDatePipe, TranslatePipe, StatusLabelPipe],
  template: `
    <main class="page">
      <div class="page-header">
        <div class="page-heading">
          <h1>{{ 'tenants.title' | t }}</h1>
          <p class="page-subtitle">{{ 'tenants.subtitle' | t }}</p>
        </div>
        <div class="page-actions">
          <button type="button" class="btn btn-primary" (click)="startCreate()">{{ 'tenants.new' | t }}</button>
        </div>
      </div>

      @if (editing() || creating()) {
        <form class="surface surface-pad" (ngSubmit)="save()" novalidate>
          <h2>{{ (editing() ? 'tenants.editHeading' : 'tenants.createHeading') | t }}</h2>
          <div class="form-grid-3">
            <div class="field">
              <label for="tn-name">{{ 'tenants.clinicName' | t }}</label>
              <input
                id="tn-name"
                [(ngModel)]="formName"
                name="name"
                required
                maxlength="200"
                [placeholder]="'tenants.clinicNamePlaceholder' | t" />
            </div>
            <div class="field">
              <label for="tn-slug">{{ 'tenants.slug' | t }}</label>
              <input
                id="tn-slug"
                [(ngModel)]="formSlug"
                name="slug"
                autocomplete="off"
                spellcheck="false"
                [placeholder]="'tenants.slugPlaceholder' | t"
                maxlength="100" />
              <span class="field-hint">{{ 'tenants.slugHint' | t }}</span>
            </div>
            <div class="field">
              <label for="tn-status">{{ 'common.status' | t }}</label>
              <select id="tn-status" [(ngModel)]="formStatus" name="status">
                <option value="Active">{{ 'status.active' | t }}</option>
                <option value="Suspended">{{ 'status.suspended' | t }}</option>
                <option value="Archived">{{ 'status.archived' | t }}</option>
              </select>
            </div>
          </div>
          @if (formError()) {
            <p class="alert-error" role="alert" aria-live="polite">{{ formError() }}</p>
          }
          <div class="row">
            <button type="button" class="btn" (click)="cancelEdit()">{{ 'common.cancel' | t }}</button>
            <span class="spacer"></span>
            <button type="submit" class="btn btn-primary" [disabled]="saving()">
              {{ (saving() ? 'common.saving' : editing() ? 'common.saveChanges' : 'tenants.createBtn') | t }}
            </button>
          </div>
        </form>
      }

      @if (loadError()) {
        <p class="alert-error" role="alert" aria-live="polite">{{ loadError() }}</p>
      }

      <section class="surface" aria-label="Tenants list">
        @if (loading()) {
          <div class="empty-state">
            <p>{{ 'tenants.loading' | t }}</p>
          </div>
        } @else if (result()?.items.length) {
          <div class="table-wrap">
            <table class="data-table">
              <thead>
                <tr>
                  <th>{{ 'tenants.col.name' | t }}</th>
                  <th>{{ 'tenants.slug' | t }}</th>
                  <th>{{ 'common.status' | t }}</th>
                  <th>{{ 'common.created' | t }}</th>
                  <th class="actions-cell"><span class="sr-only">{{ 'common.actions' | t }}</span></th>
                </tr>
              </thead>
              <tbody>
                @for (t of result()!.items; track t.id) {
                  <tr>
                    <td><strong>{{ t.name }}</strong></td>
                    <td class="mono muted">{{ t.slug }}</td>
                    <td>
                      <span class="badge" [class]="'badge-' + t.status.toLowerCase()">{{ t.status | statusLabel }}</span>
                    </td>
                    <td class="num muted">{{ t.createdAt | clinicalDate: 'date' }}</td>
                    <td class="actions-cell">
                      <div class="actions-group">
                        <button type="button" class="btn btn-sm" (click)="startEdit(t)">{{ 'common.edit' | t }}</button>
                        <button type="button" class="btn btn-sm btn-danger" (click)="remove(t)">{{ 'common.delete' | t }}</button>
                      </div>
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
            <p>{{ 'tenants.empty' | t }}</p>
            <button type="button" class="btn btn-sm btn-primary" (click)="startCreate()">{{ 'tenants.createBtn' | t }}</button>
          </div>
        }
      </section>
    </main>
  `,
})
export class Tenants implements OnInit {
  private readonly admin = inject(AdminService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly dialog = inject(DialogService);
  private readonly toast = inject(ToastService);
  private readonly i18n = inject(I18nService);

  result = signal<PagedResult<Tenant> | null>(null);
  loading = signal(false);
  saving = signal(false);
  formError = signal('');
  loadError = signal('');
  creating = signal(false);
  editing = signal<Tenant | null>(null);

  page = 1;
  formName = '';
  formSlug = '';
  formStatus = 'Active';

  ngOnInit(): void {
    this.page = Math.max(1, Number(this.route.snapshot.queryParamMap.get('page')) || 1);
    this.load(this.page);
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
    this.admin.listTenants({ page, pageSize: 10 }).subscribe({
      next: (r) => {
        this.result.set(r);
        this.loading.set(false);
      },
      error: () => {
        this.loading.set(false);
        this.loadError.set(this.i18n.t('tenants.loadError'));
      },
    });
  }

  startCreate(): void {
    this.creating.set(true);
    this.editing.set(null);
    this.formName = '';
    this.formSlug = '';
    this.formStatus = 'Active';
    this.formError.set('');
  }

  startEdit(t: Tenant): void {
    this.creating.set(false);
    this.editing.set(t);
    this.formName = t.name;
    this.formSlug = t.slug;
    this.formStatus = t.status;
    this.formError.set('');
  }

  cancelEdit(): void {
    this.creating.set(false);
    this.editing.set(null);
    this.formError.set('');
  }

  save(): void {
    this.formError.set('');
    if (!this.formName.trim()) {
      this.formError.set(this.i18n.t('tenants.nameRequired'));
      return;
    }

    this.saving.set(true);
    const req = {
      name: this.formName.trim(),
      slug: this.formSlug.trim() || null,
      status: this.formStatus,
    };
    const current = this.editing();
    const request = current ? this.admin.updateTenant(current.id, req) : this.admin.createTenant(req);
    request.subscribe({
      next: () => {
        this.saving.set(false);
        this.cancelEdit();
        this.toast.success(this.i18n.t(current ? 'tenants.updatedToast' : 'tenants.createdToast'));
        this.goto(1);
      },
      error: (e) => {
        this.saving.set(false);
        this.formError.set(e?.error?.detail ?? e?.error?.errors?.[0]?.message ?? this.i18n.t('tenants.saveError'));
      },
    });
  }

  async remove(t: Tenant): Promise<void> {
    const confirmed = await this.dialog.confirm({
      title: this.i18n.t('tenants.deleteTitle'),
      message: this.i18n.t('tenants.deleteMsg', { name: t.name }),
      confirmLabel: this.i18n.t('tenants.deleteConfirm'),
      cancelLabel: this.i18n.t('tenants.deleteCancel'),
      tone: 'danger',
    });
    if (!confirmed) return;

    this.admin.deleteTenant(t.id).subscribe({
      next: () => {
        this.toast.success(this.i18n.t('tenants.deletedToast', { name: t.name }));
        this.load(this.result()?.page ?? 1);
      },
      error: (err) => this.toast.error(err?.error?.detail ?? this.i18n.t('tenants.deleteError')),
    });
  }
}
