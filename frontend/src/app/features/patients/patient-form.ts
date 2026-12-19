import { Component, ElementRef, OnInit, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { PatientsService } from '../../core/api/patients.service';
import { I18nService } from '../../core/i18n/i18n.service';
import { HasUnsavedChanges } from '../../shared/guards/unsaved-changes.guard';
import { TranslatePipe } from '../../shared/pipes/translate.pipe';
import { ToastService } from '../../shared/ui/toast.service';

@Component({
  selector: 'app-patient-form',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink, TranslatePipe],
  host: {
    '(window:beforeunload)': 'onBeforeUnload($event)',
  },
  template: `
    <main class="page page-narrow">
      <div class="page-header">
        <div class="page-heading">
          <h1>{{ (id ? 'patientForm.editTitle' : 'patientForm.newTitle') | t }}</h1>
          <p class="page-subtitle">{{ (id ? 'patientForm.editSubtitle' : 'patientForm.newSubtitle') | t }}</p>
        </div>
        <div class="page-actions">
          <a class="btn" routerLink="/patients">{{ 'patientForm.back' | t }}</a>
        </div>
      </div>

      <form class="surface surface-pad" [formGroup]="form" (ngSubmit)="submit()" novalidate>
        <div class="form-grid">
          <div class="field">
            <label for="pf-first">{{ 'patientForm.firstName' | t }}</label>
            <input
              id="pf-first"
              formControlName="firstName"
              autocomplete="given-name"
              [placeholder]="'patientForm.firstNamePlaceholder' | t"
              [attr.aria-invalid]="isInvalid('firstName') ? 'true' : null" />
            @if (isInvalid('firstName')) {
              <span class="field-error" role="alert">{{ 'patientForm.firstNameRequired' | t }}</span>
            }
          </div>

          <div class="field">
            <label for="pf-last">{{ 'patientForm.lastName' | t }}</label>
            <input
              id="pf-last"
              formControlName="lastName"
              autocomplete="family-name"
              [placeholder]="'patientForm.lastNamePlaceholder' | t"
              [attr.aria-invalid]="isInvalid('lastName') ? 'true' : null" />
            @if (isInvalid('lastName')) {
              <span class="field-error" role="alert">{{ 'patientForm.lastNameRequired' | t }}</span>
            }
          </div>

          <div class="field">
            <label for="pf-email">{{ 'patientForm.email' | t }}</label>
            <input
              id="pf-email"
              type="email"
              inputmode="email"
              formControlName="email"
              autocomplete="email"
              spellcheck="false"
              [placeholder]="'patientForm.emailPlaceholder' | t"
              [attr.aria-invalid]="isInvalid('email') ? 'true' : null" />
            @if (isInvalid('email')) {
              <span class="field-error" role="alert">{{ 'patientForm.emailInvalid' | t }}</span>
            }
          </div>

          <div class="field">
            <label for="pf-phone">{{ 'patientForm.phone' | t }}</label>
            <input
              id="pf-phone"
              type="tel"
              inputmode="tel"
              formControlName="phone"
              autocomplete="tel"
              [placeholder]="'patientForm.phonePlaceholder' | t" />
          </div>

          <div class="field">
            <label for="pf-dob">{{ 'patientForm.dob' | t }}</label>
            <input id="pf-dob" type="date" formControlName="dateOfBirth" autocomplete="bday" />
          </div>

          <div class="field">
            <label for="pf-dui">{{ 'patientForm.dui' | t }}</label>
            <input
              id="pf-dui"
              formControlName="nationalId"
              autocomplete="off"
              spellcheck="false"
              [placeholder]="'patientForm.duiPlaceholder' | t" />
            <span class="field-hint">{{ 'patientForm.duiHint' | t }}</span>
          </div>
        </div>

        <div class="field">
          <label for="pf-notes">{{ 'patientForm.notes' | t }}</label>
          <textarea
            id="pf-notes"
            formControlName="notes"
            rows="3"
            [placeholder]="'patientForm.notesPlaceholder' | t"></textarea>
          @if (id) {
            <span class="field-hint">{{ 'patientForm.notesEditHint' | t }}</span>
          }
        </div>

        @if (error()) {
          <p class="alert-error" role="alert" aria-live="polite">{{ error() }}</p>
        }

        <div class="row form-footer">
          <a class="btn" routerLink="/patients">{{ 'common.cancel' | t }}</a>
          <span class="spacer"></span>
          <button type="submit" class="btn btn-primary" [disabled]="saving()">
            {{ (saving() ? 'common.saving' : id ? 'common.saveChanges' : 'patientForm.createBtn') | t }}
          </button>
        </div>
      </form>
    </main>
  `,
  styles: `
    .form-footer {
      padding-top: 0.75rem;
      border-top: 1px solid var(--border-subtle);
    }
  `,
})
export class PatientForm implements OnInit, HasUnsavedChanges {
  private readonly fb = inject(FormBuilder);
  private readonly patients = inject(PatientsService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly toast = inject(ToastService);
  private readonly i18n = inject(I18nService);
  private readonly hostEl = inject<ElementRef<HTMLElement>>(ElementRef);

  id: string | null = null;
  saving = signal(false);
  error = signal('');
  private savedSuccessfully = false;

  form = this.fb.nonNullable.group({
    firstName: ['', [Validators.required, Validators.maxLength(120)]],
    lastName: ['', [Validators.required, Validators.maxLength(120)]],
    email: ['', [Validators.email]],
    phone: ['', [Validators.maxLength(40)]],
    dateOfBirth: [''],
    nationalId: ['', [Validators.maxLength(60)]],
    notes: ['', [Validators.maxLength(4000)]],
  });

  ngOnInit(): void {
    this.id = this.route.snapshot.paramMap.get('id');
    if (this.id) {
      this.patients.get(this.id).subscribe({
        next: (p) => {
          this.form.patchValue({
            firstName: p.firstName,
            lastName: p.lastName,
            email: p.email ?? '',
            phone: p.phone ?? '',
            dateOfBirth: p.dateOfBirth ?? '',
            nationalId: p.nationalId ?? '',
          });
          this.form.markAsPristine();
        },
        error: () => this.error.set(this.i18n.t('patientForm.loadError')),
      });
    }
  }

  isInvalid(controlName: keyof typeof this.form.controls): boolean {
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
    const value = this.form.getRawValue();
    const req = {
      ...value,
      firstName: value.firstName.trim(),
      lastName: value.lastName.trim(),
      email: value.email.trim() || null,
      phone: value.phone.trim() || null,
      dateOfBirth: value.dateOfBirth || null,
      nationalId: value.nationalId.trim() || null,
      notes: value.notes.trim() || null,
    };

    const request = this.id ? this.patients.update(this.id, req) : this.patients.create(req);
    request.subscribe({
      next: () => {
        this.savedSuccessfully = true;
        this.toast.success(this.i18n.t(this.id ? 'patientForm.savedToast' : 'patientForm.createdToast'));
        void this.router.navigate(['/patients']);
      },
      error: (err) => {
        this.saving.set(false);
        this.error.set(err?.error?.detail ?? err?.error?.errors?.[0]?.message ?? this.i18n.t('patientForm.saveError'));
      },
    });
  }
}
