import { Component, OnInit, inject, signal } from '@angular/core';
import { FormArray, FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { Patient } from '../../core/api/api.models';
import { AppointmentsService } from '../../core/api/appointments.service';
import { PatientsService } from '../../core/api/patients.service';

@Component({
  selector: 'app-appointment-form',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink],
  template: `
    <main class="content">
      <div class="row">
        <h1>Schedule appointment</h1>
        <span class="spacer"></span>
        <a class="btn" routerLink="/appointments">Back</a>
      </div>

      <form class="card" [formGroup]="form" (ngSubmit)="submit()">
        <div class="grid">
          <label>Patient
            <select formControlName="patientId">
              <option value="">Select…</option>
              @for (p of patients(); track p.id) {
                <option [value]="p.id">{{ p.lastName }}, {{ p.firstName }}</option>
              }
            </select>
          </label>
          <label>When
            <input type="datetime-local" formControlName="when" />
          </label>
          <label>Duration (min)
            <input type="number" formControlName="durationMinutes" min="5" max="480" />
          </label>
        </div>

        <label>Reason
          <input formControlName="reason" placeholder="Consultation reason" />
        </label>

        <div formArrayName="tests" class="tests">
          <div class="row">
            <strong>Required tests</strong>
            <span class="spacer"></span>
            <button type="button" class="btn small" (click)="addTest()">+ Add test</button>
          </div>
          @for (t of tests.controls; track $index; let i = $index) {
            <div class="row" [formGroupName]="i">
              <input formControlName="testName" placeholder="Test name" />
              <input formControlName="notes" placeholder="Notes (optional)" />
              <button type="button" class="btn small danger" (click)="removeTest(i)">✕</button>
            </div>
          }
        </div>

        @if (error()) {
          <p class="error">{{ error() }}</p>
        }

        <div class="row">
          <span class="spacer"></span>
          <button type="submit" class="btn primary" [disabled]="form.invalid || saving()">
            {{ saving() ? 'Saving…' : 'Schedule' }}
          </button>
        </div>
      </form>
    </main>
  `,
  styles: `
    .content { max-width: 42rem; margin: 2rem auto; padding: 0 1rem; display: grid; gap: 1rem; }
    .row { display: flex; align-items: center; gap: .6rem; }
    .spacer { flex: 1; }
    .card { background: #fff; border-radius: 12px; padding: 1.4rem; box-shadow: 0 4px 14px rgb(0 0 0 / .08); display: grid; gap: 1rem; }
    .grid { display: grid; grid-template-columns: 1.4fr 1fr .7fr; gap: .9rem; }
    label { display: grid; gap: .35rem; font-weight: 600; font-size: .88rem; color: #334155; }
    input, select { padding: .5rem .7rem; border: 1px solid #cbd5e1; border-radius: 8px; font: inherit; }
    .tests { display: grid; gap: .6rem; }
    .tests input { flex: 1; }
    .btn { padding: .5rem 1rem; border-radius: 8px; border: 1px solid #cbd5e1; background: #fff; cursor: pointer; font: inherit; text-decoration: none; color: #0f172a; }
    .btn.primary { background: #0f766e; border-color: #0f766e; color: #fff; font-weight: 600; }
    .btn.small { padding: .25rem .6rem; font-size: .82rem; }
    .btn.danger { color: #b91c1c; border-color: #fecaca; }
    .btn:disabled { opacity: .6; cursor: not-allowed; }
    .error { color: #b91c1c; margin: 0; }
    h1 { margin: 0; }
  `,
})
export class AppointmentForm implements OnInit {
  private readonly fb = inject(FormBuilder);
  private readonly appointments = inject(AppointmentsService);
  private readonly patientsSvc = inject(PatientsService);
  private readonly router = inject(Router);

  patients = signal<Patient[]>([]);
  saving = signal(false);
  error = signal('');

  form = this.fb.nonNullable.group({
    patientId: [''],
    when: [''],
    durationMinutes: [30],
    reason: [''],
    tests: this.fb.array<any>([]),
  });

  get tests(): FormArray {
    return this.form.get('tests') as FormArray;
  }

  ngOnInit(): void {
    this.patientsSvc.list({ pageSize: 100 }).subscribe((r) => this.patients.set(r.items));
  }

  addTest(): void {
    this.tests.push(this.fb.group({ testName: [''], notes: [''] }));
  }

  removeTest(i: number): void {
    this.tests.removeAt(i);
  }

  submit(): void {
    if (this.form.invalid || !this.form.value.patientId || !this.form.value.when) {
      this.form.markAllAsTouched();
      this.error.set('Patient and date/time are required.');
      return;
    }
    this.saving.set(true);
    this.error.set('');
    const v = this.form.getRawValue();
    const rawTests = (v.tests ?? []) as { testName: string; notes: string }[];
    const tests = rawTests
      .filter((t) => t.testName?.trim())
      .map((t) => ({ testName: t.testName.trim(), notes: t.notes || null }));

    this.appointments
      .create({
        patientId: v.patientId,
        scheduledAt: new Date(v.when).toISOString(),
        durationMinutes: v.durationMinutes,
        reason: v.reason || null,
        tests: tests.length ? tests : null,
      })
      .subscribe({
        next: (a) => void this.router.navigate(['/appointments', a.id]),
        error: (err) => {
          this.saving.set(false);
          this.error.set(err?.error?.detail ?? err?.error?.errors?.[0]?.message ?? 'Save failed.');
        },
      });
  }
}
