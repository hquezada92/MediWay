import { CurrencyPipe } from '@angular/common';
import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { Appointment, PagedResult, Patient, Payment } from '../../core/api/api.models';
import { AppointmentsService } from '../../core/api/appointments.service';
import { BillingService } from '../../core/api/billing.service';
import { PatientsService } from '../../core/api/patients.service';
import { I18nService } from '../../core/i18n/i18n.service';
import { ClinicalDatePipe } from '../../shared/pipes/clinical-format.pipe';
import { StatusLabelPipe, TranslatePipe } from '../../shared/pipes/translate.pipe';
import { ToastService } from '../../shared/ui/toast.service';

@Component({
  selector: 'app-billing',
  standalone: true,
  imports: [CurrencyPipe, FormsModule, ClinicalDatePipe, TranslatePipe, StatusLabelPipe],
  template: `
    <main class="page">
      <div class="page-header">
        <div class="page-heading">
          <h1>{{ 'billing.title' | t }}</h1>
          <p class="page-subtitle">{{ 'billing.subtitle' | t }}</p>
        </div>
        <div class="page-actions">
          <button
            type="button"
            class="btn btn-primary"
            [attr.aria-expanded]="showNew"
            (click)="toggleNew()">
            {{ (showNew ? 'common.closeForm' : 'billing.new') | t }}
          </button>
        </div>
      </div>

      @if (showNew) {
        <form class="surface surface-pad" (ngSubmit)="create()" novalidate>
          <h2>{{ 'billing.createHeading' | t }}</h2>
          <div class="form-grid-3">
            <div class="field">
              <label for="bill-patient">{{ 'common.patient' | t }}</label>
              <select id="bill-patient" [(ngModel)]="newPatientId" name="patient" (ngModelChange)="onPatientChange()">
                <option value="">{{ 'common.selectPatient' | t }}</option>
                @for (p of patients(); track p.id) {
                  <option [value]="p.id">{{ p.lastName }}, {{ p.firstName }}</option>
                }
              </select>
            </div>
            <div class="field">
              <label for="bill-appt">{{ 'billing.apptOptional' | t }}</label>
              <select id="bill-appt" [(ngModel)]="newAppointmentId" name="appointment">
                <option value="">{{ 'common.none' | t }}</option>
                @for (a of appointments(); track a.id) {
                  <option [value]="a.id">{{ a.scheduledAt | clinicalDate }} · {{ a.status | statusLabel }}</option>
                }
              </select>
            </div>
            <div class="field">
              <label for="bill-amount">{{ 'billing.amountUsd' | t }}</label>
              <input
                id="bill-amount"
                type="number"
                inputmode="decimal"
                step="0.01"
                min="0.01"
                [(ngModel)]="newAmount"
                name="amount"
                placeholder="75.00…"
                required />
            </div>
          </div>
          <div class="field">
            <label for="bill-desc">{{ 'billing.description' | t }}</label>
            <input
              id="bill-desc"
              [(ngModel)]="newDescription"
              name="description"
              [placeholder]="'billing.descPlaceholder' | t" />
          </div>
          @if (formError()) {
            <p class="alert-error" role="alert" aria-live="polite">{{ formError() }}</p>
          }
          <div class="row">
            <button type="button" class="btn" (click)="showNew = false">{{ 'common.cancel' | t }}</button>
            <span class="spacer"></span>
            <button type="submit" class="btn btn-primary" [disabled]="creating()">
              {{ (creating() ? 'common.creating' : 'billing.createBtn') | t }}
            </button>
          </div>
        </form>
      }

      @if (loadError()) {
        <p class="alert-error" role="alert" aria-live="polite">{{ loadError() }}</p>
      }

      <section class="surface" aria-label="Payments list">
        @if (loading()) {
          <div class="empty-state">
            <p>{{ 'billing.loading' | t }}</p>
          </div>
        } @else if (result()?.items.length) {
          <div class="table-wrap">
            <table class="data-table">
              <thead>
                <tr>
                  <th>{{ 'billing.col.ref' | t }}</th>
                  <th>{{ 'common.patient' | t }}</th>
                  <th class="num align-right">{{ 'billing.col.amount' | t }}</th>
                  <th>{{ 'common.status' | t }}</th>
                  <th>{{ 'common.created' | t }}</th>
                  <th class="actions-cell"><span class="sr-only">{{ 'common.actions' | t }}</span></th>
                </tr>
              </thead>
              <tbody>
                @for (p of result()!.items; track p.id) {
                  <tr>
                    <td class="mono">{{ p.reference }}</td>
                    <td>{{ patientName(p.patientId) }}</td>
                    <td class="num align-right"><strong>{{ p.amountCents / 100 | currency: 'USD' }}</strong></td>
                    <td>
                      <span class="badge" [class]="'badge-' + p.status.toLowerCase()">{{ p.status | statusLabel }}</span>
                    </td>
                    <td class="num muted">{{ p.createdAt | clinicalDate: 'date' }}</td>
                    <td class="actions-cell">
                      <div class="actions-group">
                        @if (p.paymentUrl) {
                          <a class="btn btn-sm" [href]="p.paymentUrl" target="_blank" rel="noopener noreferrer">
                            {{ 'billing.openLink' | t }}
                          </a>
                        }
                        @if (p.status === 'Pending') {
                          <button
                            type="button"
                            class="btn btn-sm"
                            [disabled]="sendingId() === p.id"
                            (click)="sendLink(p)">
                            {{ (sendingId() === p.id ? 'billing.sending' : 'billing.sendLink') | t }}
                          </button>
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
            <p>{{ 'billing.empty' | t }}</p>
            <button type="button" class="btn btn-sm btn-primary" (click)="showNew = true">{{ 'billing.createFirst' | t }}</button>
          </div>
        }
      </section>
    </main>
  `,
})
export class Billing implements OnInit {
  private readonly billing = inject(BillingService);
  private readonly patientsSvc = inject(PatientsService);
  private readonly appointmentsSvc = inject(AppointmentsService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);
  private readonly i18n = inject(I18nService);

  patients = signal<Patient[]>([]);
  appointments = signal<Appointment[]>([]);
  result = signal<PagedResult<Payment> | null>(null);
  loading = signal(false);
  creating = signal(false);
  sendingId = signal<string | null>(null);
  formError = signal('');
  loadError = signal('');
  showNew = false;
  page = 1;
  newPatientId = '';
  newAppointmentId = '';
  newAmount: number | null = null;
  newDescription = '';

  private patientMap = new Map<string, string>();

  ngOnInit(): void {
    this.page = Math.max(1, Number(this.route.snapshot.queryParamMap.get('page')) || 1);
    this.patientsSvc.list({ pageSize: 100 }).subscribe((r) => {
      this.patients.set(r.items);
      this.patientMap = new Map(r.items.map((p) => [p.id, `${p.lastName}, ${p.firstName}`]));
    });
    this.load(this.page);
  }

  toggleNew(): void {
    this.showNew = !this.showNew;
    this.formError.set('');
  }

  patientName(id: string): string {
    return this.patientMap.get(id) ?? id.slice(0, 8);
  }

  onPatientChange(): void {
    this.newAppointmentId = '';
    this.appointments.set([]);
    if (this.newPatientId) {
      this.appointmentsSvc
        .list({ patientId: this.newPatientId, pageSize: 50 })
        .subscribe((r) => this.appointments.set(r.items));
    }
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
    this.billing.list({ page, pageSize: 10 }).subscribe({
      next: (r) => {
        this.result.set(r);
        this.loading.set(false);
      },
      error: () => {
        this.loading.set(false);
        this.loadError.set(this.i18n.t('billing.loadError'));
      },
    });
  }

  create(): void {
    this.formError.set('');
    if (!this.newPatientId) {
      this.formError.set(this.i18n.t('apptForm.patientRequired'));
      return;
    }
    if (!this.newAmount || this.newAmount <= 0) {
      this.formError.set(this.i18n.t('billing.amountInvalid'));
      return;
    }

    this.creating.set(true);
    const cents = Math.round(this.newAmount * 100);
    this.billing
      .create({
        patientId: this.newPatientId,
        appointmentId: this.newAppointmentId || null,
        amountCents: cents,
        description: this.newDescription.trim() || null,
      })
      .subscribe({
        next: () => {
          this.creating.set(false);
          this.showNew = false;
          this.newAmount = null;
          this.newDescription = '';
          this.newAppointmentId = '';
          this.toast.success(this.i18n.t('billing.createdToast'));
          this.goto(1);
        },
        error: (e) => {
          this.creating.set(false);
          this.formError.set(e?.error?.detail ?? this.i18n.t('billing.createError'));
        },
      });
  }

  sendLink(p: Payment): void {
    this.sendingId.set(p.id);
    this.billing.sendLink(p.id).subscribe({
      next: () => {
        this.sendingId.set(null);
        this.toast.success(this.i18n.t('billing.linkSentToast', { ref: p.reference }));
        this.load(this.result()?.page ?? 1);
      },
      error: (err) => {
        this.sendingId.set(null);
        this.toast.error(err?.error?.detail ?? this.i18n.t('billing.linkError'));
      },
    });
  }
}
