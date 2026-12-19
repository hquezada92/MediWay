import { Component, ElementRef, OnInit, inject, signal } from '@angular/core';
import { FormArray, FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Patient } from '../../core/api/api.models';
import { AppointmentsService } from '../../core/api/appointments.service';
import { PatientsService } from '../../core/api/patients.service';
import { I18nService } from '../../core/i18n/i18n.service';
import { HasUnsavedChanges } from '../../shared/guards/unsaved-changes.guard';
import { TranslatePipe } from '../../shared/pipes/translate.pipe';
import { ToastService } from '../../shared/ui/toast.service';

@Component({
  selector: 'app-appointment-form',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink, TranslatePipe],
  host: {
    '(window:beforeunload)': 'onBeforeUnload($event)',
  },
  template: `
    <main class="page page-narrow">
      <div class="page-header">
        <div class="page-heading">
          <h1>{{ 'apptForm.title' | t }}</h1>
          <p class="page-subtitle">{{ 'apptForm.subtitle' | t }}</p>
        </div>
        <div class="page-actions">
          <a class="btn" routerLink="/appointments">{{ 'apptForm.back' | t }}</a>
        </div>
      </div>

      <form class="surface surface-pad" [formGroup]="form" (ngSubmit)="submit()" novalidate>
        <div class="form-grid-3">
          <div class="field">
            <label for="af-patient">{{ 'common.patient' | t }}</label>
            <select
              id="af-patient"
              formControlName="patientId"
              [attr.aria-invalid]="isInvalid('patientId') ? 'true' : null">
              <option value="">{{ 'common.selectPatient' | t }}</option>
              @for (p of patients(); track p.id) {
                <option [value]="p.id">{{ p.lastName }}, {{ p.firstName }}</option>
              }
            </select>
            @if (isInvalid('patientId')) {
              <span class="field-error" role="alert">{{ 'apptForm.patientRequired' | t }}</span>
            }
          </div>

          <div class="field">
            <label for="af-when">{{ 'apptForm.when' | t }}</label>
            <input
              id="af-when"
              type="datetime-local"
              formControlName="when"
              [attr.aria-invalid]="isInvalid('when') ? 'true' : null" />
            @if (isInvalid('when')) {
              <span class="field-error" role="alert">{{ 'apptForm.whenRequired' | t }}</span>
            }
          </div>

          <div class="field">
            <label for="af-duration">{{ 'apptForm.duration' | t }}</label>
            <input
              id="af-duration"
              type="number"
              inputmode="numeric"
              formControlName="durationMinutes"
              min="5"
              max="480"
              [attr.aria-invalid]="isInvalid('durationMinutes') ? 'true' : null" />
            @if (isInvalid('durationMinutes')) {
              <span class="field-error" role="alert">{{ 'apptForm.durationInvalid' | t }}</span>
            }
          </div>
        </div>

        <div class="field">
          <label for="af-reason">{{ 'apptForm.reason' | t }}</label>
          <input id="af-reason" formControlName="reason" [placeholder]="'apptForm.reasonPlaceholder' | t" />
        </div>

        <div formArrayName="tests" class="tests-section">
          <div class="row">
            <div>
              <h2>{{ 'apptForm.testsTitle' | t }}</h2>
              <p class="muted small">{{ 'apptForm.testsHint' | t }}</p>
            </div>
            <span class="spacer"></span>
            <button type="button" class="btn btn-sm" (click)="addTest()">{{ 'apptForm.addTest' | t }}</button>
          </div>

          @for (t of tests.controls; track $index; let i = $index) {
            <div class="test-row" [formGroupName]="i">
              <div class="field">
                <label [for]="'af-test-name-' + i" class="sr-only">{{ 'apptForm.testsTitle' | t }}</label>
                <input [id]="'af-test-name-' + i" formControlName="testName" [placeholder]="'apptForm.testNamePlaceholder' | t" />
              </div>
              <div class="field">
                <label [for]="'af-test-notes-' + i" class="sr-only">{{ 'apptForm.testsHint' | t }}</label>
                <input [id]="'af-test-notes-' + i" formControlName="notes" [placeholder]="'apptForm.testNotesPlaceholder' | t" />
              </div>
              <button
                type="button"
                class="btn btn-sm btn-danger"
                (click)="removeTest(i)"
                [attr.aria-label]="'apptForm.removeTest' | t: { index: i + 1 }">
                &times;
              </button>
            </div>
          }
        </div>

        @if (error()) {
          <p class="alert-error" role="alert" aria-live="polite">{{ error() }}</p>
        }

        <div class="row form-footer">
          <a class="btn" routerLink="/appointments">{{ 'common.cancel' | t }}</a>
          <span class="spacer"></span>
          <button type="submit" class="btn btn-primary" [disabled]="saving()">
            {{ (saving() ? 'apptForm.scheduling' : 'apptForm.title') | t }}
          </button>
        </div>
      </form>
    </main>
  `,
  styles: `
    .tests-section {
      padding-top: 0.9rem;
      border-top: 1px solid var(--border-subtle);
      display: grid;
      gap: 0.7rem;
    }

    .test-row {
      display: grid;
      grid-template-columns: 1fr 1fr auto;
      gap: 0.6rem;
      align-items: center;
    }

    .test-row .btn {
      height: 2.45rem;
      min-width: 2.45rem;
    }

    .form-footer {
      padding-top: 0.75rem;
      border-top: 1px solid var(--border-subtle);
    }

    @media (max-width: 720px) {
      .test-row {
        grid-template-columns: 1fr;
      }
    }
  `,
})
export class AppointmentForm implements OnInit, HasUnsavedChanges {
  private readonly fb = inject(FormBuilder);
  private readonly appointments = inject(AppointmentsService);
  private readonly patientsSvc = inject(PatientsService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);
  private readonly i18n = inject(I18nService);
  private readonly hostEl = inject<ElementRef<HTMLElement>>(ElementRef);

  patients = signal<Patient[]>([]);
  saving = signal(false);
  error = signal('');
  private savedSuccessfully = false;

  form = this.fb.nonNullable.group({
    patientId: ['', [Validators.required]],
    when: ['', [Validators.required]],
    durationMinutes: [30, [Validators.required, Validators.min(5), Validators.max(480)]],
    reason: [''],
    tests: this.fb.array([]),
  });

  get tests(): FormArray {
    return this.form.get('tests') as FormArray;
  }

  ngOnInit(): void {
    const qp = this.route.snapshot.queryParamMap;
    const prefillDate = qp.get('date');
    const prefillPatient = qp.get('patientId');
    if (prefillDate && /^\d{4}-\d{2}-\d{2}$/.test(prefillDate)) {
      this.form.controls.when.setValue(`${prefillDate}T09:00`);
    }
    if (prefillPatient) {
      this.form.controls.patientId.setValue(prefillPatient);
    }
    this.form.markAsPristine();

    this.patientsSvc.list({ pageSize: 100 }).subscribe({
      next: (r) => this.patients.set(r.items),
      error: () => this.error.set(this.i18n.t('apptForm.patientsLoadError')),
    });
  }

  isInvalid(controlName: 'patientId' | 'when' | 'durationMinutes'): boolean {
    const c = this.form.controls[controlName];
    return c.invalid && c.touched;
  }

  hasUnsavedChanges(): boolean {
    return this.form.dirty && !this.savedSuccessfully;
  }

  onBeforeUnload(event: BeforeUnloadEvent): void {
    if (this.hasUnsavedChanges()) {
      event.preventDefault();
    }
  }

  addTest(): void {
    this.tests.push(this.fb.group({ testName: [''], notes: [''] }));
  }

  removeTest(i: number): void {
    this.tests.removeAt(i);
  }

  submit(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      const firstInvalid = this.hostEl.nativeElement.querySelector<HTMLElement>(
        'input.ng-invalid, select.ng-invalid, textarea.ng-invalid',
      );
      firstInvalid?.focus();
      return;
    }

    this.saving.set(true);
    this.error.set('');
    const v = this.form.getRawValue();
    const rawTests = (v.tests ?? []) as { testName: string; notes: string }[];
    const tests = rawTests
      .filter((t) => t.testName?.trim())
      .map((t) => ({ testName: t.testName.trim(), notes: t.notes?.trim() || null }));

    this.appointments
      .create({
        patientId: v.patientId,
        scheduledAt: new Date(v.when).toISOString(),
        durationMinutes: v.durationMinutes,
        reason: v.reason.trim() || null,
        tests: tests.length ? tests : null,
      })
      .subscribe({
        next: (a) => {
          this.savedSuccessfully = true;
          this.toast.success(this.i18n.t('apptForm.scheduledToast'));
          void this.router.navigate(['/appointments', a.id]);
        },
        error: (err) => {
          this.saving.set(false);
          this.error.set(err?.error?.detail ?? err?.error?.errors?.[0]?.message ?? this.i18n.t('apptForm.saveError'));
        },
      });
  }
}
