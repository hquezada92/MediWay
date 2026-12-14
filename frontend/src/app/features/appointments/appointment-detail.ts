import { Component, OnInit, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { Appointment, Prescription } from '../../core/api/api.models';
import { AppointmentsService } from '../../core/api/appointments.service';

@Component({
  selector: 'app-appointment-detail',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink],
  template: `
    <main class="content">
      <div class="row">
        <h1>Appointment</h1>
        @if (appt()) {
          <span class="badge" [class]="'badge-' + appt()!.status.toLowerCase()">{{ appt()!.status }}</span>
        }
        <span class="spacer"></span>
        <a class="btn" routerLink="/appointments">Back</a>
      </div>

      @if (appt(); as a) {
        <div class="card">
          <dl>
            <dt>When</dt><dd>{{ fmt(a.scheduledAt) }} ({{ a.durationMinutes }} min)</dd>
            <dt>Reason</dt><dd>{{ a.reason ?? '—' }}</dd>
            @if (a.previousScheduledAt) {
              <dt>Rescheduled from</dt><dd>{{ fmt(a.previousScheduledAt) }}</dd>
            }
            @if (a.cancelReason) {
              <dt>Cancel reason</dt><dd>{{ a.cancelReason }}</dd>
            }
          </dl>

          @if (a.status === 'Scheduled') {
            <div class="row actions">
              <button class="btn" (click)="reschedule(a)">Reschedule</button>
              <button class="btn" (click)="complete(a)">Complete</button>
              <button class="btn" (click)="scheduleNext(a)">Schedule next</button>
              <button class="btn danger" (click)="cancel(a)">Cancel</button>
            </div>
          }
        </div>

        <div class="card">
          <h2>Required tests</h2>
          @if (a.tests.length) {
            <ul>
              @for (t of a.tests; track t.id) {
                <li>{{ t.testName }} {{ t.notes ? '— ' + t.notes : '' }} {{ t.isCompleted ? '✓' : '' }}</li>
              }
            </ul>
          } @else {
            <p class="muted">No required tests.</p>
          }
        </div>

        <div class="card">
          <h2>Prescriptions</h2>
          @for (rx of prescriptions(); track rx.id) {
            <div class="rx">
              <strong>{{ rx.title }}</strong>
              <span class="muted"> · {{ rx.items.length }} item(s)</span>
              @if (rx.instructions) {
                <p class="muted">{{ rx.instructions }}</p>
              }
              <ul>
                @for (i of rx.items; track i.id) {
                  <li>{{ i.medication }} {{ i.dosage ?? '' }} {{ i.frequency ?? '' }} {{ i.duration ?? '' }}</li>
                }
              </ul>
            </div>
          } @empty {
            <p class="muted">No prescriptions yet.</p>
          }

          <form [formGroup]="rxForm" (ngSubmit)="addPrescription(a)" class="rxform">
            <div class="row">
              <input formControlName="title" placeholder="Prescription title" />
              <input formControlName="instructions" placeholder="Instructions (optional)" />
            </div>
            <div class="row">
              <input formControlName="medication" placeholder="Medication" />
              <input formControlName="dosage" placeholder="Dosage" />
              <input formControlName="frequency" placeholder="Frequency" />
              <button type="submit" class="btn small primary" [disabled]="rxForm.invalid">Add prescription</button>
            </div>
          </form>
        </div>
      } @else {
        <p class="muted">Loading…</p>
      }
    </main>
  `,
  styles: `
    .content { max-width: 46rem; margin: 2rem auto; padding: 0 1rem; display: grid; gap: 1rem; }
    .row { display: flex; align-items: center; gap: .6rem; flex-wrap: wrap; }
    .spacer { flex: 1; }
    .card { background: #fff; border-radius: 12px; padding: 1.2rem 1.4rem; box-shadow: 0 4px 14px rgb(0 0 0 / .08); display: grid; gap: .8rem; }
    dl { display: grid; grid-template-columns: auto 1fr; gap: .3rem 1rem; margin: 0; }
    dt { font-weight: 600; color: #475569; }
    dd { margin: 0; }
    .actions { justify-content: flex-start; }
    .btn { padding: .45rem .9rem; border-radius: 8px; border: 1px solid #cbd5e1; background: #fff; cursor: pointer; font: inherit; text-decoration: none; color: #0f172a; }
    .btn.primary { background: #0f766e; border-color: #0f766e; color: #fff; }
    .btn.danger { color: #b91c1c; border-color: #fecaca; }
    .btn.small { padding: .3rem .7rem; font-size: .85rem; }
    .btn:disabled { opacity: .6; cursor: not-allowed; }
    input { padding: .45rem .6rem; border: 1px solid #cbd5e1; border-radius: 8px; font: inherit; flex: 1; }
    .rxform { display: grid; gap: .6rem; border-top: 1px dashed #e2e8f0; padding-top: .8rem; }
    .rx { border-bottom: 1px solid #f1f5f9; padding-bottom: .6rem; }
    ul { margin: .3rem 0; padding-left: 1.2rem; }
    .badge { padding: .15rem .55rem; border-radius: 999px; font-size: .75rem; font-weight: 700; }
    .badge-scheduled { background: #dbeafe; color: #1e40af; }
    .badge-completed { background: #dcfce7; color: #166534; }
    .badge-canceled { background: #fee2e2; color: #991b1b; }
    .muted { color: #64748b; }
    h1, h2 { margin: 0; }
    h2 { font-size: 1.05rem; }
  `,
})
export class AppointmentDetail implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly appointments = inject(AppointmentsService);
  private readonly fb = inject(FormBuilder);

  appt = signal<Appointment | null>(null);
  prescriptions = signal<Prescription[]>([]);

  rxForm = this.fb.nonNullable.group({
    title: [''],
    instructions: [''],
    medication: [''],
    dosage: [''],
    frequency: [''],
  });

  private id = '';

  ngOnInit(): void {
    this.id = this.route.snapshot.paramMap.get('id') ?? '';
    this.load();
  }

  fmt(iso: string): string {
    return new Date(iso).toLocaleString();
  }

  load(): void {
    this.appointments.get(this.id).subscribe((a) => {
      this.appt.set(a);
      this.appointments.listPrescriptions(this.id).subscribe((rx) => this.prescriptions.set(rx));
    });
  }

  reschedule(a: Appointment): void {
    const current = new Date(a.scheduledAt);
    const iso = current.toISOString().slice(0, 16);
    const value = prompt('New date/time (ISO or datetime-local):', iso);
    if (!value) return;
    this.appointments.reschedule(a.id, new Date(value).toISOString()).subscribe(() => this.load());
  }

  cancel(a: Appointment): void {
    const reason = prompt('Cancellation reason (optional):') ?? '';
    this.appointments.cancel(a.id, reason || undefined).subscribe(() => this.load());
  }

  complete(a: Appointment): void {
    if (!confirm('Mark as completed?')) return;
    this.appointments.complete(a.id).subscribe(() => this.load());
  }

  scheduleNext(a: Appointment): void {
    const value = prompt('Next appointment date/time (ISO or datetime-local):');
    if (!value) return;
    this.appointments.scheduleNext(a.id, new Date(value).toISOString(), a.durationMinutes).subscribe(() => this.load());
  }

  addPrescription(a: Appointment): void {
    const v = this.rxForm.getRawValue();
    if (!v.title || !v.medication) return;
    this.appointments
      .addPrescription(a.id, {
        title: v.title,
        instructions: v.instructions || null,
        items: [{ medication: v.medication, dosage: v.dosage || null, frequency: v.frequency || null, duration: null }],
      })
      .subscribe(() => {
        this.rxForm.reset();
        this.load();
      });
  }
}
