import { Component, ElementRef, OnInit, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { Appointment, Prescription } from '../../core/api/api.models';
import { AppointmentsService } from '../../core/api/appointments.service';
import { AuthService } from '../../core/auth/auth.service';
import { I18nService } from '../../core/i18n/i18n.service';
import { ClinicalDatePipe } from '../../shared/pipes/clinical-format.pipe';
import { StatusLabelPipe, TranslatePipe } from '../../shared/pipes/translate.pipe';
import { DialogService } from '../../shared/ui/dialog.service';
import { ToastService } from '../../shared/ui/toast.service';

@Component({
  selector: 'app-appointment-detail',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink, ClinicalDatePipe, TranslatePipe, StatusLabelPipe],
  template: `
    <main class="page page-narrow">
      <div class="page-header">
        <div class="page-heading">
          <div class="row">
            <h1>{{ 'apptDetail.title' | t }}</h1>
            @if (appt(); as a) {
              <span class="badge" [class]="'badge-' + a.status.toLowerCase()">{{ a.status | statusLabel }}</span>
            }
          </div>
          @if (appt(); as a) {
            <p class="page-subtitle num">{{ a.scheduledAt | clinicalDate }} · {{ a.durationMinutes }}&nbsp;min</p>
          }
        </div>
        <div class="page-actions">
          @if (appt(); as a) {
            <a class="btn" [routerLink]="['/history']" [queryParams]="{ patientId: a.patientId, appointmentId: a.id }">
              {{ 'apptDetail.patientHistory' | t }}
            </a>
          }
          <a class="btn" routerLink="/appointments">{{ 'apptDetail.back' | t }}</a>
        </div>
      </div>

      @if (error()) {
        <p class="alert-error" role="alert" aria-live="polite">{{ error() }}</p>
      }

      @if (appt(); as a) {
        <section class="surface surface-pad" aria-label="Appointment summary">
          <dl class="detail-dl">
            <dt>{{ 'apptDetail.scheduled' | t }}</dt>
            <dd class="num">{{ a.scheduledAt | clinicalDate }} ({{ a.durationMinutes }}&nbsp;min)</dd>
            <dt>{{ 'common.reason' | t }}</dt>
            <dd>{{ a.reason ?? '—' }}</dd>
            @if (a.previousScheduledAt) {
              <dt>{{ 'apptDetail.rescheduledFrom' | t }}</dt>
              <dd class="num">{{ a.previousScheduledAt | clinicalDate }}</dd>
            }
            @if (a.cancelReason) {
              <dt>{{ 'apptDetail.cancelReason' | t }}</dt>
              <dd>{{ a.cancelReason }}</dd>
            }
          </dl>

          @if (a.status === 'Scheduled') {
            <div class="row action-bar">
              <button type="button" class="btn" (click)="reschedule(a)">{{ 'apptDetail.reschedule' | t }}</button>
              <button type="button" class="btn" (click)="complete(a)">{{ 'appts.complete' | t }}</button>
              <button type="button" class="btn" (click)="scheduleNext(a)">{{ 'apptDetail.scheduleFollowUp' | t }}</button>
              <span class="spacer"></span>
              <button type="button" class="btn btn-danger" (click)="cancel(a)">{{ 'apptDetail.cancelAppointment' | t }}</button>
            </div>
          }
        </section>

        <section class="surface surface-pad" aria-labelledby="tests-heading">
          <h2 id="tests-heading">{{ 'apptDetail.requiredTests' | t }}</h2>
          @if (a.tests.length) {
            <ul class="clean-list">
              @for (t of a.tests; track t.id) {
                <li class="list-row">
                  <span>
                    <strong>{{ t.testName }}</strong>
                    @if (t.notes) {
                      <span class="muted"> — {{ t.notes }}</span>
                    }
                  </span>
                  <span class="badge" [class]="t.isCompleted ? 'badge-completed' : 'badge-pending'">
                    {{ (t.isCompleted ? 'status.completed' : 'status.pending') | t }}
                  </span>
                </li>
              }
            </ul>
          } @else {
            <p class="muted small">{{ 'apptDetail.noTests' | t }}</p>
          }
        </section>

        <section class="surface surface-pad" aria-labelledby="rx-heading">
          <h2 id="rx-heading">{{ 'apptDetail.prescriptions' | t }}</h2>

          @for (rx of prescriptions(); track rx.id) {
            <article class="rx-block">
              <div class="row">
                <strong>{{ rx.title }}</strong>
                <span class="muted small num">
                  {{ rx.items.length === 1 ? ('apptDetail.medSingle' | t) : ('apptDetail.medMany' | t: { count: rx.items.length }) }}
                </span>
              </div>
              @if (rx.instructions) {
                <p class="muted small">{{ rx.instructions }}</p>
              }
              <ul class="med-list">
                @for (i of rx.items; track i.id) {
                  <li>
                    <strong>{{ i.medication }}</strong>
                    @if (i.dosage) { · {{ i.dosage }} }
                    @if (i.frequency) { · {{ i.frequency }} }
                    @if (i.duration) { · {{ i.duration }} }
                  </li>
                }
              </ul>
            </article>
          } @empty {
            <p class="muted small">{{ 'apptDetail.noPrescriptions' | t }}</p>
          }

          @if (auth.hasRole('Doctor')) {
            <form [formGroup]="rxForm" (ngSubmit)="addPrescription(a)" class="rx-form" novalidate>
              <h3>{{ 'apptDetail.addRx' | t }}</h3>
              <div class="form-grid">
                <div class="field">
                  <label for="rx-title">{{ 'apptDetail.rxTitle' | t }}</label>
                  <input
                    id="rx-title"
                    formControlName="title"
                    [placeholder]="'apptDetail.rxTitlePlaceholder' | t"
                    [attr.aria-invalid]="rxInvalid('title') ? 'true' : null" />
                  @if (rxInvalid('title')) {
                    <span class="field-error" role="alert">{{ 'apptDetail.rxTitleRequired' | t }}</span>
                  }
                </div>
                <div class="field">
                  <label for="rx-instructions">{{ 'apptDetail.rxInstructions' | t }}</label>
                  <input id="rx-instructions" formControlName="instructions" [placeholder]="'apptDetail.rxInstructionsPlaceholder' | t" />
                </div>
              </div>
              <div class="form-grid-3">
                <div class="field">
                  <label for="rx-med">{{ 'apptDetail.rxMedication' | t }}</label>
                  <input
                    id="rx-med"
                    formControlName="medication"
                    [placeholder]="'apptDetail.rxMedicationPlaceholder' | t"
                    [attr.aria-invalid]="rxInvalid('medication') ? 'true' : null" />
                  @if (rxInvalid('medication')) {
                    <span class="field-error" role="alert">{{ 'apptDetail.rxMedicationRequired' | t }}</span>
                  }
                </div>
                <div class="field">
                  <label for="rx-dosage">{{ 'apptDetail.rxDosage' | t }}</label>
                  <input id="rx-dosage" formControlName="dosage" [placeholder]="'apptDetail.rxDosagePlaceholder' | t" />
                </div>
                <div class="field">
                  <label for="rx-freq">{{ 'apptDetail.rxFrequency' | t }}</label>
                  <input id="rx-freq" formControlName="frequency" [placeholder]="'apptDetail.rxFrequencyPlaceholder' | t" />
                </div>
              </div>
              <div class="row">
                <span class="spacer"></span>
                <button type="submit" class="btn btn-primary btn-sm" [disabled]="savingRx()">
                  {{ (savingRx() ? 'apptDetail.addingRx' : 'apptDetail.addRx') | t }}
                </button>
              </div>
            </form>
          }
        </section>
      } @else if (!error()) {
        <div class="surface surface-pad">
          <p class="muted">{{ 'apptDetail.loading' | t }}</p>
        </div>
      }
    </main>
  `,
  styles: `
    .detail-dl {
      display: grid;
      grid-template-columns: 9rem minmax(0, 1fr);
      gap: 0.45rem 1rem;
      margin: 0;
      font-size: 0.9rem;
    }

    .detail-dl dt {
      font-weight: 600;
      color: var(--ink-muted);
    }

    .detail-dl dd {
      margin: 0;
      color: var(--ink-primary);
    }

    .action-bar {
      padding-top: 0.85rem;
      border-top: 1px solid var(--border-subtle);
    }

    .clean-list {
      list-style: none;
      margin: 0;
      padding: 0;
      display: grid;
      gap: 0.5rem;
    }

    .list-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 0.75rem;
      padding: 0.6rem 0.75rem;
      border-radius: var(--radius-md);
      background: var(--bg-toolbar);
      border: 1px solid var(--border-subtle);
      font-size: 0.875rem;
    }

    .rx-block {
      padding-bottom: 0.85rem;
      border-bottom: 1px solid var(--border-subtle);
      display: grid;
      gap: 0.35rem;
    }

    .med-list {
      margin: 0.2rem 0 0;
      padding-left: 1.2rem;
      font-size: 0.875rem;
      color: var(--ink-secondary);
    }

    .rx-form {
      padding-top: 0.85rem;
      border-top: 1px dashed var(--border-strong);
      display: grid;
      gap: 0.85rem;
    }

    @media (max-width: 640px) {
      .detail-dl {
        grid-template-columns: 1fr;
        gap: 0.2rem;
      }

      .detail-dl dd {
        margin-bottom: 0.5rem;
      }
    }
  `,
})
export class AppointmentDetail implements OnInit {
  readonly auth = inject(AuthService);
  private readonly route = inject(ActivatedRoute);
  private readonly appointments = inject(AppointmentsService);
  private readonly fb = inject(FormBuilder);
  private readonly dialog = inject(DialogService);
  private readonly toast = inject(ToastService);
  private readonly i18n = inject(I18nService);
  private readonly hostEl = inject<ElementRef<HTMLElement>>(ElementRef);

  appt = signal<Appointment | null>(null);
  prescriptions = signal<Prescription[]>([]);
  savingRx = signal(false);
  error = signal('');

  rxForm = this.fb.nonNullable.group({
    title: ['', [Validators.required, Validators.maxLength(200)]],
    instructions: [''],
    medication: ['', [Validators.required, Validators.maxLength(200)]],
    dosage: [''],
    frequency: [''],
  });

  private id = '';

  ngOnInit(): void {
    this.id = this.route.snapshot.paramMap.get('id') ?? '';
    this.load();
  }

  rxInvalid(controlName: 'title' | 'medication'): boolean {
    const c = this.rxForm.controls[controlName];
    return c.invalid && c.touched;
  }

  load(): void {
    this.error.set('');
    this.appointments.get(this.id).subscribe({
      next: (a) => {
        this.appt.set(a);
        this.appointments.listPrescriptions(this.id).subscribe({
          next: (rx) => this.prescriptions.set(rx),
          error: () => this.toast.error(this.i18n.t('apptDetail.rxLoadError')),
        });
      },
      error: () => this.error.set(this.i18n.t('apptDetail.loadError')),
    });
  }

  async reschedule(a: Appointment): Promise<void> {
    const result = await this.dialog.promptSchedule({
      title: this.i18n.t('apptDetail.rescheduleTitle'),
      message: this.i18n.t('apptDetail.rescheduleMsg'),
      initialIso: a.scheduledAt,
      initialDuration: a.durationMinutes,
      confirmLabel: this.i18n.t('apptDetail.reschedule'),
    });
    if (!result) return;

    this.appointments.reschedule(a.id, result.scheduledAtIso).subscribe({
      next: () => {
        this.toast.success(this.i18n.t('apptDetail.rescheduledToast'));
        this.load();
      },
      error: (err) => this.toast.error(err?.error?.detail ?? this.i18n.t('apptDetail.rescheduleError')),
    });
  }

  async cancel(a: Appointment): Promise<void> {
    const reason = await this.dialog.promptText({
      title: this.i18n.t('appts.cancelTitle'),
      message: this.i18n.t('apptDetail.cancelDetailMsg'),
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
        this.load();
      },
      error: (err) => this.toast.error(err?.error?.detail ?? this.i18n.t('appts.cancelError')),
    });
  }

  async complete(a: Appointment): Promise<void> {
    const confirmed = await this.dialog.confirm({
      title: this.i18n.t('appts.completeTitle'),
      message: this.i18n.t('apptDetail.completeDetailMsg'),
      confirmLabel: this.i18n.t('appts.completeConfirm'),
      cancelLabel: this.i18n.t('appts.completeCancel'),
    });
    if (!confirmed) return;

    this.appointments.complete(a.id).subscribe({
      next: () => {
        this.toast.success(this.i18n.t('appts.completedToast'));
        this.load();
      },
      error: (err) => this.toast.error(err?.error?.detail ?? this.i18n.t('appts.completeError')),
    });
  }

  async scheduleNext(a: Appointment): Promise<void> {
    const result = await this.dialog.promptSchedule({
      title: this.i18n.t('apptDetail.followUpTitle'),
      message: this.i18n.t('apptDetail.followUpMsg'),
      initialDuration: a.durationMinutes,
      showDuration: true,
      confirmLabel: this.i18n.t('apptDetail.scheduleFollowUp'),
    });
    if (!result) return;

    this.appointments.scheduleNext(a.id, result.scheduledAtIso, result.durationMinutes).subscribe({
      next: () => {
        this.toast.success(this.i18n.t('apptDetail.followUpToast'));
        this.load();
      },
      error: (err) => this.toast.error(err?.error?.detail ?? this.i18n.t('apptDetail.followUpError')),
    });
  }

  addPrescription(a: Appointment): void {
    if (this.rxForm.invalid) {
      this.rxForm.markAllAsTouched();
      const firstInvalid = this.hostEl.nativeElement.querySelector<HTMLElement>(
        '.rx-form input.ng-invalid',
      );
      firstInvalid?.focus();
      return;
    }

    const v = this.rxForm.getRawValue();
    this.savingRx.set(true);
    this.appointments
      .addPrescription(a.id, {
        title: v.title.trim(),
        instructions: v.instructions.trim() || null,
        items: [
          {
            medication: v.medication.trim(),
            dosage: v.dosage.trim() || null,
            frequency: v.frequency.trim() || null,
            duration: null,
          },
        ],
      })
      .subscribe({
        next: () => {
          this.savingRx.set(false);
          this.rxForm.reset();
          this.toast.success(this.i18n.t('apptDetail.rxAddedToast'));
          this.load();
        },
        error: (err) => {
          this.savingRx.set(false);
          this.toast.error(err?.error?.detail ?? this.i18n.t('apptDetail.rxAddError'));
        },
      });
  }
}
