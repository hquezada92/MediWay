import { Component, OnInit, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, ActivatedRoute, RouterLink } from '@angular/router';
import { PatientsService } from '../../core/api/patients.service';

@Component({
  selector: 'app-patient-form',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink],
  template: `
    <main class="content">
      <div class="row">
        <h1>{{ id ? 'Edit patient' : 'New patient' }}</h1>
        <span class="spacer"></span>
        <a class="btn" routerLink="/patients">Back to list</a>
      </div>

      <form class="card" [formGroup]="form" (ngSubmit)="submit()">
        <div class="grid">
          <label>First name
            <input formControlName="firstName" />
          </label>
          <label>Last name
            <input formControlName="lastName" />
          </label>
          <label>Email
            <input type="email" formControlName="email" />
          </label>
          <label>Phone
            <input formControlName="phone" />
          </label>
          <label>Date of birth
            <input type="date" formControlName="dateOfBirth" />
          </label>
          <label>National ID (DUI) — encrypted at rest
            <input formControlName="nationalId" />
          </label>
        </div>

        <label>Notes
          <textarea formControlName="notes" rows="3"></textarea>
        </label>

        @if (error()) {
          <p class="error">{{ error() }}</p>
        }

        <div class="row">
          <span class="spacer"></span>
          <button type="submit" class="btn primary" [disabled]="form.invalid || saving()">
            {{ saving() ? 'Saving…' : 'Save' }}
          </button>
        </div>
      </form>
    </main>
  `,
  styles: `
    .content { max-width: 40rem; margin: 2rem auto; padding: 0 1rem; display: grid; gap: 1rem; }
    .row { display: flex; align-items: center; gap: .8rem; }
    .spacer { flex: 1; }
    .card { background: #fff; border-radius: 12px; padding: 1.4rem; box-shadow: 0 4px 14px rgb(0 0 0 / .08); display: grid; gap: 1rem; }
    .grid { display: grid; grid-template-columns: 1fr 1fr; gap: .9rem; }
    label { display: grid; gap: .35rem; font-weight: 600; font-size: .88rem; color: #334155; }
    input, textarea { padding: .5rem .7rem; border: 1px solid #cbd5e1; border-radius: 8px; font: inherit; }
    input.ng-invalid.ng-touched, textarea.ng-invalid.ng-touched { border-color: #dc2626; }
    .btn { padding: .5rem 1rem; border-radius: 8px; border: 1px solid #cbd5e1; background: #fff; cursor: pointer; font: inherit; text-decoration: none; color: #0f172a; }
    .btn.primary { background: #0f766e; border-color: #0f766e; color: #fff; font-weight: 600; }
    .btn:disabled { opacity: .6; cursor: not-allowed; }
    .error { color: #b91c1c; margin: 0; }
    h1 { margin: 0; }
  `,
})
export class PatientForm implements OnInit {
  private readonly fb = inject(FormBuilder);
  private readonly patients = inject(PatientsService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  id: string | null = null;
  saving = signal(false);
  error = signal('');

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
        next: (p) =>
          this.form.patchValue({
            firstName: p.firstName,
            lastName: p.lastName,
            email: p.email ?? '',
            phone: p.phone ?? '',
            dateOfBirth: p.dateOfBirth ?? '',
            nationalId: p.nationalId ?? '',
          }),
        error: () => this.error.set('Patient not found.'),
      });
    }
  }

  submit(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    this.saving.set(true);
    this.error.set('');
    const value = this.form.getRawValue();
    const req = {
      ...value,
      email: value.email || null,
      phone: value.phone || null,
      dateOfBirth: value.dateOfBirth || null,
      nationalId: value.nationalId || null,
      notes: value.notes || null,
    };

    const request = this.id ? this.patients.update(this.id, req) : this.patients.create(req);
    request.subscribe({
      next: () => void this.router.navigate(['/patients']),
      error: (err) => {
        this.saving.set(false);
        this.error.set(err?.error?.detail ?? err?.error?.errors?.[0]?.message ?? 'Save failed.');
      },
    });
  }
}
