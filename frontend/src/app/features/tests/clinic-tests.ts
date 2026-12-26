import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ClinicTest } from '../../core/api/api.models';
import { ClinicTestsService } from '../../core/api/clinic-tests.service';
import { I18nService } from '../../core/i18n/i18n.service';
import { StatusLabelPipe, TranslatePipe } from '../../shared/pipes/translate.pipe';
import { DialogService } from '../../shared/ui/dialog.service';
import { ToastService } from '../../shared/ui/toast.service';

@Component({
  selector: 'app-clinic-tests',
  standalone: true,
  imports: [FormsModule, TranslatePipe, StatusLabelPipe],
  template: `
    <main class="page">
      <div class="page-header">
        <div class="page-heading">
          <h1>{{ 'clinicTests.title' | t }}</h1>
          <p class="page-subtitle">{{ 'clinicTests.subtitle' | t }}</p>
        </div>
        <div class="page-actions">
          <button
            type="button"
            class="btn btn-primary"
            [attr.aria-expanded]="showForm()"
            (click)="toggleCreate()">
            {{ (showForm() ? 'common.closeForm' : 'clinicTests.new') | t }}
          </button>
        </div>
      </div>

      @if (showForm()) {
        <form class="surface surface-pad" (ngSubmit)="save()" novalidate>
          <h2>{{ (editingId() ? 'clinicTests.editHeading' : 'clinicTests.createHeading') | t }}</h2>
          <div class="form-grid">
            <div class="field">
              <label for="ct-name">{{ 'clinicTests.name' | t }}</label>
              <input
                id="ct-name"
                name="name"
                [(ngModel)]="formName"
                maxlength="200"
                required
                [placeholder]="'clinicTests.namePlaceholder' | t" />
            </div>
            <div class="field">
              <label for="ct-category">{{ 'clinicTests.category' | t }}</label>
              <input
                id="ct-category"
                name="category"
                [(ngModel)]="formCategory"
                maxlength="100"
                [placeholder]="'clinicTests.categoryPlaceholder' | t" />
            </div>
          </div>

          <div class="field">
            <label for="ct-notes">{{ 'clinicTests.defaultNotes' | t }}</label>
            <input
              id="ct-notes"
              name="defaultNotes"
              [(ngModel)]="formDefaultNotes"
              maxlength="2000"
              [placeholder]="'clinicTests.defaultNotesPlaceholder' | t" />
          </div>

          @if (editingId()) {
            <label class="check-row">
              <input type="checkbox" name="isActive" [(ngModel)]="formIsActive" />
              <span>{{ 'clinicTests.activeLabel' | t }}</span>
            </label>
          }

          @if (formError()) {
            <p class="alert-error" role="alert" aria-live="polite">{{ formError() }}</p>
          }

          <div class="row">
            <button type="button" class="btn" (click)="closeForm()">{{ 'common.cancel' | t }}</button>
            <span class="spacer"></span>
            <button type="submit" class="btn btn-primary" [disabled]="saving()">
              {{ (saving() ? 'common.saving' : (editingId() ? 'common.saveChanges' : 'clinicTests.createBtn')) | t }}
            </button>
          </div>
        </form>
      }

      @if (loadError()) {
        <p class="alert-error" role="alert" aria-live="polite">{{ loadError() }}</p>
      }

      <section class="surface" aria-label="Clinic test catalog">
        <div class="toolbar">
          <div class="field search-field">
            <label for="ct-search" class="sr-only">{{ 'clinicTests.searchPlaceholder' | t }}</label>
            <input
              id="ct-search"
              type="search"
              name="search"
              [ngModel]="search()"
              (ngModelChange)="search.set($event)"
              [placeholder]="'clinicTests.searchPlaceholder' | t" />
          </div>
          <label class="check-row">
            <input
              type="checkbox"
              name="showInactive"
              [ngModel]="showInactive()"
              (ngModelChange)="onToggleShowInactive($event)" />
            <span class="small">{{ 'clinicTests.showInactive' | t }}</span>
          </label>
          <span class="toolbar-spacer"></span>
          <span class="muted small num">{{ filtered().length }}</span>
        </div>

        @if (loading()) {
          <div class="empty-state">
            <p>{{ 'clinicTests.loading' | t }}</p>
          </div>
        } @else if (filtered().length) {
          <div class="table-wrap">
            <table class="data-table">
              <thead>
                <tr>
                  <th>{{ 'clinicTests.col.name' | t }}</th>
                  <th>{{ 'clinicTests.col.category' | t }}</th>
                  <th>{{ 'clinicTests.col.notes' | t }}</th>
                  <th>{{ 'common.status' | t }}</th>
                  <th class="actions-cell"><span class="sr-only">{{ 'common.actions' | t }}</span></th>
                </tr>
              </thead>
              <tbody>
                @for (t of filtered(); track t.id) {
                  <tr>
                    <td><strong>{{ t.name }}</strong></td>
                    <td>
                      @if (t.category) {
                        <span class="cat-pill">{{ t.category }}</span>
                      } @else {
                        <span class="muted">—</span>
                      }
                    </td>
                    <td class="muted">{{ t.defaultNotes ?? '—' }}</td>
                    <td>
                      <span class="badge" [class]="t.isActive ? 'badge-active' : 'badge-inactive'">
                        {{ (t.isActive ? 'Active' : 'Inactive') | statusLabel }}
                      </span>
                    </td>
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
        } @else {
          <div class="empty-state">
            <p>{{ search().trim() ? ('clinicTests.emptySearch' | t: { query: search().trim() }) : ('clinicTests.empty' | t) }}</p>
            @if (search().trim()) {
              <button type="button" class="btn btn-sm" (click)="search.set('')">{{ 'common.clear' | t }}</button>
            } @else {
              <button type="button" class="btn btn-sm btn-primary" (click)="openCreate()">{{ 'clinicTests.new' | t }}</button>
            }
          </div>
        }
      </section>
    </main>
  `,
  styles: `
    .search-field {
      width: min(22rem, 100%);
    }

    .check-row {
      display: inline-flex;
      align-items: center;
      gap: 0.5rem;
      font-size: 0.875rem;
      color: var(--ink-secondary);
      cursor: pointer;
    }

    .check-row input[type='checkbox'] {
      width: 1rem;
      height: 1rem;
      accent-color: var(--brand-primary);
      cursor: pointer;
    }

    .cat-pill {
      display: inline-flex;
      align-items: center;
      padding: 0.14rem 0.5rem;
      border-radius: 999px;
      background: var(--bg-subtle);
      border: 1px solid var(--border-subtle);
      color: var(--ink-secondary);
      font-size: 0.75rem;
      font-weight: 500;
    }
  `,
})
export class ClinicTests implements OnInit {
  private readonly svc = inject(ClinicTestsService);
  private readonly dialog = inject(DialogService);
  private readonly toast = inject(ToastService);
  private readonly i18n = inject(I18nService);

  tests = signal<ClinicTest[]>([]);
  loading = signal(false);
  loadError = signal('');
  search = signal('');
  showInactive = signal(false);

  showForm = signal(false);
  editingId = signal<string | null>(null);
  saving = signal(false);
  formError = signal('');

  formName = '';
  formCategory = '';
  formDefaultNotes = '';
  formIsActive = true;

  readonly filtered = computed(() => {
    const q = this.search().trim().toLowerCase();
    if (!q) return this.tests();
    return this.tests().filter(
      (t) =>
        t.name.toLowerCase().includes(q) ||
        (t.category ?? '').toLowerCase().includes(q) ||
        (t.defaultNotes ?? '').toLowerCase().includes(q),
    );
  });

  ngOnInit(): void {
    this.reload();
  }

  onToggleShowInactive(value: boolean): void {
    this.showInactive.set(value);
    this.reload();
  }

  reload(): void {
    this.loading.set(true);
    this.loadError.set('');
    this.svc.list(this.showInactive()).subscribe({
      next: (list) => {
        this.tests.set(list);
        this.loading.set(false);
      },
      error: () => {
        this.loading.set(false);
        this.loadError.set(this.i18n.t('clinicTests.loadError'));
      },
    });
  }

  toggleCreate(): void {
    if (this.showForm()) {
      this.closeForm();
    } else {
      this.openCreate();
    }
  }

  openCreate(): void {
    this.editingId.set(null);
    this.formName = '';
    this.formCategory = '';
    this.formDefaultNotes = '';
    this.formIsActive = true;
    this.formError.set('');
    this.showForm.set(true);
  }

  startEdit(t: ClinicTest): void {
    this.editingId.set(t.id);
    this.formName = t.name;
    this.formCategory = t.category ?? '';
    this.formDefaultNotes = t.defaultNotes ?? '';
    this.formIsActive = t.isActive;
    this.formError.set('');
    this.showForm.set(true);
  }

  closeForm(): void {
    this.showForm.set(false);
    this.editingId.set(null);
    this.formError.set('');
  }

  save(): void {
    this.formError.set('');
    const name = this.formName.trim();
    if (!name) {
      this.formError.set(this.i18n.t('clinicTests.nameRequired'));
      return;
    }

    const category = this.formCategory.trim() || null;
    const defaultNotes = this.formDefaultNotes.trim() || null;
    const id = this.editingId();

    this.saving.set(true);
    const req$ = id
      ? this.svc.update(id, { name, category, defaultNotes, isActive: this.formIsActive })
      : this.svc.create({ name, category, defaultNotes });

    req$.subscribe({
      next: () => {
        this.saving.set(false);
        this.closeForm();
        this.toast.success(this.i18n.t(id ? 'clinicTests.updatedToast' : 'clinicTests.createdToast'));
        this.reload();
      },
      error: (err) => {
        this.saving.set(false);
        this.formError.set(
          err?.error?.detail ?? err?.error?.errors?.[0]?.message ?? this.i18n.t('clinicTests.saveError'),
        );
      },
    });
  }

  async remove(t: ClinicTest): Promise<void> {
    const confirmed = await this.dialog.confirm({
      title: this.i18n.t('clinicTests.deleteTitle'),
      message: this.i18n.t('clinicTests.deleteMsg', { name: t.name }),
      confirmLabel: this.i18n.t('clinicTests.deleteConfirm'),
      cancelLabel: this.i18n.t('clinicTests.deleteCancel'),
      tone: 'danger',
    });
    if (!confirmed) return;

    this.svc.remove(t.id).subscribe({
      next: () => {
        this.toast.success(this.i18n.t('clinicTests.deletedToast', { name: t.name }));
        this.reload();
      },
      error: (err) => this.toast.error(err?.error?.detail ?? this.i18n.t('clinicTests.deleteError')),
    });
  }
}
