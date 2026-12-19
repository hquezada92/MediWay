import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { PagedResult, Patient } from '../../core/api/api.models';
import { PatientsService } from '../../core/api/patients.service';
import { AuthService } from '../../core/auth/auth.service';
import { I18nService } from '../../core/i18n/i18n.service';
import { TranslatePipe } from '../../shared/pipes/translate.pipe';
import { DialogService } from '../../shared/ui/dialog.service';
import { ToastService } from '../../shared/ui/toast.service';

@Component({
  selector: 'app-patient-list',
  standalone: true,
  imports: [FormsModule, RouterLink, TranslatePipe],
  template: `
    <main class="page">
      <div class="page-header">
        <div class="page-heading">
          <h1>{{ 'patients.title' | t }}</h1>
          <p class="page-subtitle">{{ 'patients.subtitle' | t }}</p>
        </div>
        <div class="page-actions">
          <a class="btn btn-primary" routerLink="/patients/new">{{ 'patients.new' | t }}</a>
        </div>
      </div>

      @if (error()) {
        <p class="alert-error" role="alert" aria-live="polite">{{ error() }}</p>
      }

      <section class="surface" aria-label="Patient directory">
        <div class="toolbar">
          <div class="field search-field">
            <label for="patient-search" class="sr-only">{{ 'patients.searchLabel' | t }}</label>
            <input
              id="patient-search"
              type="search"
              name="search"
              [placeholder]="'patients.searchPlaceholder' | t"
              autocomplete="off"
              [(ngModel)]="search"
              (ngModelChange)="onSearch()" />
          </div>
          @if (search) {
            <button type="button" class="btn btn-sm btn-ghost" (click)="clearSearch()">{{ 'common.clear' | t }}</button>
          }
          <span class="toolbar-spacer"></span>
          @if (result(); as r) {
            <span class="muted small num">
              {{ r.totalCount === 1 ? ('patients.countSingle' | t) : ('patients.countMany' | t: { count: r.totalCount }) }}
            </span>
          }
        </div>

        @if (loading()) {
          <div class="empty-state">
            <p>{{ 'patients.loading' | t }}</p>
          </div>
        } @else if (result()?.items.length) {
          <div class="table-wrap">
            <table class="data-table">
              <thead>
                <tr>
                  <th>{{ 'patients.col.name' | t }}</th>
                  <th>{{ 'patients.col.email' | t }}</th>
                  <th>{{ 'patients.col.phone' | t }}</th>
                  <th>{{ 'patients.col.dob' | t }}</th>
                  <th class="actions-cell"><span class="sr-only">{{ 'common.actions' | t }}</span></th>
                </tr>
              </thead>
              <tbody>
                @for (p of result()!.items; track p.id) {
                  <tr>
                    <td>
                      <a class="patient-link" [routerLink]="['/patients', p.id, 'edit']">{{ p.lastName }}, {{ p.firstName }}</a>
                    </td>
                    <td class="muted">{{ p.email ?? '—' }}</td>
                    <td class="num">{{ p.phone ?? '—' }}</td>
                    <td class="num">{{ p.dateOfBirth ?? '—' }}</td>
                    <td class="actions-cell">
                      <div class="actions-group">
                        <a class="btn btn-sm btn-ghost" [routerLink]="['/history']" [queryParams]="{ patientId: p.id }">{{ 'shell.nav.history' | t }}</a>
                        <a class="btn btn-sm btn-ghost" [routerLink]="['/files']" [queryParams]="{ patientId: p.id }">{{ 'shell.nav.files' | t }}</a>
                        <a class="btn btn-sm" [routerLink]="['/patients', p.id, 'edit']">{{ 'common.edit' | t }}</a>
                        @if (auth.hasRole('Doctor')) {
                          <button type="button" class="btn btn-sm btn-danger" (click)="remove(p)">{{ 'common.delete' | t }}</button>
                        }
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
            <p>{{ search ? ('patients.emptySearch' | t: { query: search }) : ('patients.empty' | t) }}</p>
            @if (search) {
              <button type="button" class="btn btn-sm" (click)="clearSearch()">{{ 'patients.clearSearch' | t }}</button>
            } @else {
              <a class="btn btn-sm btn-primary" routerLink="/patients/new">{{ 'patients.addFirst' | t }}</a>
            }
          </div>
        }
      </section>
    </main>
  `,
  styles: `
    .search-field {
      width: min(20rem, 100%);
    }

    .patient-link {
      font-weight: 600;
      text-decoration: none;
    }

    .patient-link:hover {
      text-decoration: underline;
    }
  `,
})
export class PatientList implements OnInit {
  readonly auth = inject(AuthService);
  private readonly patients = inject(PatientsService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly dialog = inject(DialogService);
  private readonly toast = inject(ToastService);
  private readonly i18n = inject(I18nService);

  search = '';
  page = 1;
  loading = signal(false);
  error = signal('');
  result = signal<PagedResult<Patient> | null>(null);

  private debounce?: ReturnType<typeof setTimeout>;

  ngOnInit(): void {
    const qp = this.route.snapshot.queryParamMap;
    this.search = qp.get('q') ?? '';
    this.page = Math.max(1, Number(qp.get('page')) || 1);
    this.load();
  }

  onSearch(): void {
    clearTimeout(this.debounce);
    this.debounce = setTimeout(() => {
      this.page = 1;
      this.syncUrl();
      this.load();
    }, 280);
  }

  clearSearch(): void {
    this.search = '';
    this.page = 1;
    this.syncUrl();
    this.load();
  }

  goto(page: number): void {
    this.page = page;
    this.syncUrl();
    this.load();
  }

  async remove(p: Patient): Promise<void> {
    const fullName = `${p.firstName} ${p.lastName}`;
    const confirmed = await this.dialog.confirm({
      title: this.i18n.t('patients.deleteTitle'),
      message: this.i18n.t('patients.deleteMsg', { name: fullName }),
      confirmLabel: this.i18n.t('patients.deleteConfirm'),
      cancelLabel: this.i18n.t('patients.deleteCancel'),
      tone: 'danger',
    });
    if (!confirmed) return;

    this.patients.remove(p.id).subscribe({
      next: () => {
        this.toast.success(this.i18n.t('patients.deletedToast', { name: fullName }));
        this.load();
      },
      error: (err) => {
        this.toast.error(err?.error?.detail ?? this.i18n.t('patients.deleteError'));
      },
    });
  }

  private syncUrl(): void {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: {
        q: this.search.trim() || null,
        page: this.page > 1 ? this.page : null,
      },
      replaceUrl: true,
    });
  }

  private load(): void {
    this.loading.set(true);
    this.error.set('');
    this.patients.list({ search: this.search.trim() || undefined, page: this.page, pageSize: 10 }).subscribe({
      next: (r) => {
        this.result.set(r);
        this.loading.set(false);
      },
      error: () => {
        this.loading.set(false);
        this.error.set(this.i18n.t('patients.loadError'));
      },
    });
  }
}
