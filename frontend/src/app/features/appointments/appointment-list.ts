import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Appointment, PagedResult, Patient } from '../../core/api/api.models';
import { AppointmentsService } from '../../core/api/appointments.service';
import { PatientsService } from '../../core/api/patients.service';
import { I18nService } from '../../core/i18n/i18n.service';
import { ClinicalDatePipe } from '../../shared/pipes/clinical-format.pipe';
import { StatusLabelPipe, TranslatePipe } from '../../shared/pipes/translate.pipe';
import { AppointmentCalendar } from '../../shared/ui/appointment-calendar';
import { DialogService } from '../../shared/ui/dialog.service';
import { ToastService } from '../../shared/ui/toast.service';

@Component({
  selector: 'app-appointment-list',
  standalone: true,
  imports: [FormsModule, RouterLink, ClinicalDatePipe, TranslatePipe, StatusLabelPipe, AppointmentCalendar],
  template: `
    <main class="page">
      <div class="page-header">
        <div class="page-heading">
          <h1>{{ 'appts.title' | t }}</h1>
          <p class="page-subtitle">{{ 'appts.subtitle' | t }}</p>
        </div>
        <div class="page-actions">
          <a class="btn btn-primary" routerLink="/appointments/new">{{ 'appts.schedule' | t }}</a>
        </div>
      </div>

      @if (error()) {
        <p class="alert-error" role="alert" aria-live="polite">{{ error() }}</p>
      }

      <app-appointment-calendar
        [patientId]="calendarPatientId()"
        [refreshTrigger]="calendarRefresh()" />

      <section class="surface" aria-label="Appointments schedule">
        <div class="toolbar">
          <div class="field filter-patient">
            <label for="appt-filter-patient">{{ 'common.patient' | t }}</label>
            <select id="appt-filter-patient" name="patientId" [(ngModel)]="patientId" (ngModelChange)="applyFilters()">
              <option value="">{{ 'common.allPatients' | t }}</option>
              @for (p of patients(); track p.id) {
                <option [value]="p.id">{{ p.lastName }}, {{ p.firstName }}</option>
              }
            </select>
          </div>
          <div class="field filter-date">
            <label for="appt-filter-from">{{ 'common.from' | t }}</label>
            <input id="appt-filter-from" type="date" name="from" [(ngModel)]="from" (ngModelChange)="applyFilters()" />
          </div>
          <div class="field filter-date">
            <label for="appt-filter-to">{{ 'common.to' | t }}</label>
            <input id="appt-filter-to" type="date" name="to" [(ngModel)]="to" (ngModelChange)="applyFilters()" />
          </div>
          @if (hasFilters()) {
            <button type="button" class="btn btn-sm btn-ghost" (click)="clearFilters()">{{ 'common.clearFilters' | t }}</button>
          }
        </div>

        @if (loading()) {
          <div class="empty-state">
            <p>{{ 'appts.loading' | t }}</p>
          </div>
        } @else if (result()?.items.length) {
          <div class="table-wrap">
            <table class="data-table">
              <thead>
                <tr>
                  <th>{{ 'common.when' | t }}</th>
                  <th>{{ 'common.patient' | t }}</th>
                  <th>{{ 'common.status' | t }}</th>
                  <th>{{ 'common.reason' | t }}</th>
                  <th class="actions-cell"><span class="sr-only">{{ 'common.actions' | t }}</span></th>
                </tr>
              </thead>
              <tbody>
                @for (a of result()!.items; track a.id) {
                  <tr>
                    <td class="num">
                      <a class="appt-link" [routerLink]="['/appointments', a.id]">{{ a.scheduledAt | clinicalDate }}</a>
                    </td>
                    <td>{{ patientName(a.patientId) }}</td>
                    <td>
                      <span class="badge" [class]="'badge-' + a.status.toLowerCase()">{{ a.status | statusLabel }}</span>
                    </td>
                    <td class="muted">{{ a.reason ?? '—' }}</td>
                    <td class="actions-cell">
                      <div class="actions-group">
                        <a class="btn btn-sm" [routerLink]="['/appointments', a.id]">{{ 'common.open' | t }}</a>
                        @if (a.status === 'Scheduled') {
                          <button type="button" class="btn btn-sm" (click)="complete(a)">{{ 'appts.complete' | t }}</button>
                          <button type="button" class="btn btn-sm btn-danger" (click)="cancel(a)">{{ 'common.cancel' | t }}</button>
                        }
                      </div>
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>

          <div class="pager">
            <span class="muted num">
              {{ 'common.pageOfTotal' | t: { page: result()!.page, totalPages: result()!.totalPages, total: result()!.totalCount } }}
            </span>
            <div class="row">
              <button
                type="button"
                class="btn btn-sm"
                [disabled]="!result()!.hasPrevious"
                (click)="goto(result()!.page - 1)">
                {{ 'common.previous' | t }}
              </button>
              <button
                type="button"
                class="btn btn-sm"
                [disabled]="!result()!.hasNext"
                (click)="goto(result()!.page + 1)">
                {{ 'common.next' | t }}
              </button>
            </div>
          </div>
        } @else {
          <div class="empty-state">
            <p>{{ (hasFilters() ? 'appts.emptyFilter' : 'appts.empty') | t }}</p>
            @if (hasFilters()) {
              <button type="button" class="btn btn-sm" (click)="clearFilters()">{{ 'common.clearFilters' | t }}</button>
            } @else {
              <a class="btn btn-sm btn-primary" routerLink="/appointments/new">{{ 'appts.schedule' | t }}</a>
            }
          </div>
        }
      </section>
    </main>
  `,
  styles: `
    .filter-patient {
      width: min(15rem, 100%);
    }

    .filter-date {
      width: 10.5rem;
    }

    .appt-link {
      font-weight: 600;
      text-decoration: none;
    }

    .appt-link:hover {
      text-decoration: underline;
    }
  `,
})
export class AppointmentList implements OnInit {
  private readonly appointments = inject(AppointmentsService);
  private readonly patientsSvc = inject(PatientsService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly dialog = inject(DialogService);
  private readonly toast = inject(ToastService);
  private readonly i18n = inject(I18nService);

  patients = signal<Patient[]>([]);
  result = signal<PagedResult<Appointment> | null>(null);
  loading = signal(false);
  error = signal('');
  calendarPatientId = signal('');
  calendarRefresh = signal(0);
  patientId = '';
  from = '';
  to = '';
  page = 1;

  private patientMap = new Map<string, string>();

  ngOnInit(): void {
    const qp = this.route.snapshot.queryParamMap;
    this.patientId = qp.get('patientId') ?? '';
    this.calendarPatientId.set(this.patientId);
    this.from = qp.get('from') ?? '';
    this.to = qp.get('to') ?? '';
    this.page = Math.max(1, Number(qp.get('page')) || 1);

    this.patientsSvc.list({ pageSize: 100 }).subscribe((r) => {
      this.patients.set(r.items);
      this.patientMap = new Map(r.items.map((p) => [p.id, `${p.lastName}, ${p.firstName}`]));
    });
    this.reload(this.page);
  }

  hasFilters(): boolean {
    return Boolean(this.patientId || this.from || this.to);
  }

  applyFilters(): void {
    this.page = 1;
    this.calendarPatientId.set(this.patientId);
    this.syncUrl();
    this.reload(1);
  }

  clearFilters(): void {
    this.patientId = '';
    this.calendarPatientId.set('');
    this.from = '';
    this.to = '';
    this.page = 1;
    this.syncUrl();
    this.reload(1);
  }

  goto(page: number): void {
    this.page = page;
    this.syncUrl();
    this.reload(page);
  }

  patientName(id: string): string {
    return this.patientMap.get(id) ?? id.slice(0, 8);
  }

  reload(page: number): void {
    this.loading.set(true);
    this.error.set('');
    this.appointments
      .list({
        patientId: this.patientId || undefined,
        from: this.from ? new Date(this.from).toISOString() : undefined,
        to: this.to ? new Date(this.to + 'T23:59:59Z').toISOString() : undefined,
        page,
        pageSize: 10,
      })
      .subscribe({
        next: (r) => {
          this.result.set(r);
          this.loading.set(false);
        },
        error: () => {
          this.loading.set(false);
          this.error.set(this.i18n.t('appts.loadError'));
        },
      });
  }

  async complete(a: Appointment): Promise<void> {
    const confirmed = await this.dialog.confirm({
      title: this.i18n.t('appts.completeTitle'),
      message: this.i18n.t('appts.completeMsg', { name: this.patientName(a.patientId) }),
      confirmLabel: this.i18n.t('appts.completeConfirm'),
      cancelLabel: this.i18n.t('appts.completeCancel'),
    });
    if (!confirmed) return;

    this.appointments.complete(a.id).subscribe({
      next: () => {
        this.toast.success(this.i18n.t('appts.completedToast'));
        this.calendarRefresh.update((n) => n + 1);
        this.reload(this.result()?.page ?? 1);
      },
      error: (err) => this.toast.error(err?.error?.detail ?? this.i18n.t('appts.completeError')),
    });
  }

  async cancel(a: Appointment): Promise<void> {
    const reason = await this.dialog.promptText({
      title: this.i18n.t('appts.cancelTitle'),
      message: this.i18n.t('appts.cancelMsg', { name: this.patientName(a.patientId) }),
      label: this.i18n.t('appts.cancelReasonLabel'),
      placeholder: this.i18n.t('appts.cancelReasonPlaceholder'),
      confirmLabel: this.i18n.t('appts.cancelConfirm'),
      cancelLabel: this.i18n.t('appts.cancelKeep'),
      tone: 'danger',
    });
    if (reason === null) return;

    this.appointments.cancel(a.id, reason || undefined).subscribe({
      next: () => {
        this.toast.success(this.i18n.t('appts.canceledToast'));
        this.calendarRefresh.update((n) => n + 1);
        this.reload(this.result()?.page ?? 1);
      },
      error: (err) => this.toast.error(err?.error?.detail ?? this.i18n.t('appts.cancelError')),
    });
  }

  private syncUrl(): void {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: {
        patientId: this.patientId || null,
        from: this.from || null,
        to: this.to || null,
        page: this.page > 1 ? this.page : null,
      },
      replaceUrl: true,
    });
  }
}
