import { CurrencyPipe, DatePipe } from '@angular/common';
import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Appointment, PagedResult, Patient, Payment } from '../../core/api/api.models';
import { AppointmentsService } from '../../core/api/appointments.service';
import { BillingService } from '../../core/api/billing.service';
import { PatientsService } from '../../core/api/patients.service';

@Component({
  selector: 'app-billing',
  standalone: true,
  imports: [CurrencyPipe, DatePipe, FormsModule],
  template: `
    <main class="content">
      <div class="row">
        <h1>Billing</h1>
        <span class="spacer"></span>
        <button class="btn primary" (click)="showNew = !showNew">+ New payment</button>
      </div>

      @if (showNew) {
        <form class="card" (ngSubmit)="create()">
          <div class="grid">
            <label>Patient
              <select [(ngModel)]="newPatientId" name="patient" (ngModelChange)="onPatientChange()">
                <option value="">Select…</option>
                @for (p of patients(); track p.id) {
                  <option [value]="p.id">{{ p.lastName }}, {{ p.firstName }}</option>
                }
              </select>
            </label>
            <label>Appointment (optional)
              <select [(ngModel)]="newAppointmentId" name="appointment">
                <option value="">None</option>
                @for (a of appointments(); track a.id) {
                  <option [value]="a.id">{{ a.scheduledAt | date: 'medium' }} · {{ a.status }}</option>
                }
              </select>
            </label>
            <label>Amount (USD)
              <input type="number" step="0.01" min="0.01" [(ngModel)]="newAmount" name="amount" required />
            </label>
          </div>
          <label>Description
            <input [(ngModel)]="newDescription" name="description" placeholder="e.g. Consultation fee" />
          </label>
          @if (error()) {
            <p class="error">{{ error() }}</p>
          }
          <div class="row">
            <span class="spacer"></span>
            <button type="submit" class="btn primary" [disabled]="!newPatientId || !newAmount">Create payment</button>
          </div>
        </form>
      }

      <div class="card">
        @if (loading()) {
          <p class="muted">Loading…</p>
        } @else if (result()?.items.length) {
          <table>
            <thead><tr><th>Ref</th><th>Patient</th><th>Amount</th><th>Status</th><th>Created</th><th></th></tr></thead>
            <tbody>
              @for (p of result()!.items; track p.id) {
                <tr>
                  <td>{{ p.reference }}</td>
                  <td>{{ patientName(p.patientId) }}</td>
                  <td>{{ p.amountCents / 100 | currency: 'USD' }}</td>
                  <td><span class="badge" [class]="'badge-' + p.status.toLowerCase()">{{ p.status }}</span></td>
                  <td>{{ p.createdAt | date: 'mediumDate' }}</td>
                  <td class="actions">
                    @if (p.paymentUrl) {
                      <a class="btn small" [href]="p.paymentUrl" target="_blank">Open link</a>
                    }
                    @if (p.status === 'Pending') {
                      <button class="btn small" (click)="sendLink(p)">Send link</button>
                    }
                  </td>
                </tr>
              }
            </tbody>
          </table>
          <div class="row pager">
            <span class="muted">Page {{ result()!.page }} / {{ result()!.totalPages }}</span>
            <span class="spacer"></span>
            <button class="btn small" [disabled]="!result()!.hasPrevious" (click)="load(result()!.page - 1)">Prev</button>
            <button class="btn small" [disabled]="!result()!.hasNext" (click)="load(result()!.page + 1)">Next</button>
          </div>
        } @else {
          <p class="muted">No payments yet.</p>
        }
      </div>
    </main>
  `,
  styles: `
    .content { max-width: 62rem; margin: 2rem auto; padding: 0 1rem; display: grid; gap: 1rem; }
    .row { display: flex; align-items: center; gap: .8rem; }
    .spacer { flex: 1; }
    .card { background: #fff; border-radius: 12px; padding: 1.2rem 1.4rem; box-shadow: 0 4px 14px rgb(0 0 0 / .08); display: grid; gap: .9rem; }
    .grid { display: grid; grid-template-columns: 1fr 1fr .8fr; gap: .9rem; }
    label { display: grid; gap: .3rem; font-size: .85rem; font-weight: 600; color: #334155; }
    select, input { padding: .45rem .6rem; border: 1px solid #cbd5e1; border-radius: 8px; font: inherit; }
    table { width: 100%; border-collapse: collapse; }
    th, td { text-align: left; padding: .5rem .6rem; border-bottom: 1px solid #e2e8f0; font-size: .9rem; }
    th { color: #475569; }
    .actions { display: flex; gap: .4rem; justify-content: flex-end; }
    .btn { padding: .45rem .9rem; border-radius: 8px; border: 1px solid #cbd5e1; background: #fff; cursor: pointer; font: inherit; text-decoration: none; color: #0f172a; }
    .btn.primary { background: #0f766e; border-color: #0f766e; color: #fff; font-weight: 600; }
    .btn.small { padding: .25rem .6rem; font-size: .82rem; }
    .btn:disabled { opacity: .5; cursor: not-allowed; }
    .pager { margin-top: .4rem; }
    .muted { color: #64748b; }
    .error { color: #b91c1c; margin: 0; }
    .badge { padding: .12rem .5rem; border-radius: 999px; font-size: .72rem; font-weight: 700; }
    .badge-pending { background: #fef3c7; color: #92400e; }
    .badge-paid { background: #dcfce7; color: #166534; }
    .badge-failed { background: #fee2e2; color: #991b1b; }
    .badge-canceled { background: #e2e8f0; color: #334155; }
    h1 { margin: 0; }
  `,
})
export class Billing implements OnInit {
  private readonly billing = inject(BillingService);
  private readonly patientsSvc = inject(PatientsService);
  private readonly appointmentsSvc = inject(AppointmentsService);

  patients = signal<Patient[]>([]);
  appointments = signal<Appointment[]>([]);
  result = signal<PagedResult<Payment> | null>(null);
  loading = signal(false);
  error = signal('');
  showNew = false;
  newPatientId = '';
  newAppointmentId = '';
  newAmount: number | null = null;
  newDescription = '';

  private patientMap = new Map<string, string>();

  ngOnInit(): void {
    this.patientsSvc.list({ pageSize: 100 }).subscribe((r) => {
      this.patients.set(r.items);
      this.patientMap = new Map(r.items.map((p) => [p.id, `${p.lastName}, ${p.firstName}`]));
    });
    this.load(1);
  }

  patientName(id: string): string {
    return this.patientMap.get(id) ?? id.slice(0, 8);
  }

  onPatientChange(): void {
    this.newAppointmentId = '';
    this.appointments.set([]);
    if (this.newPatientId) {
      this.appointmentsSvc.list({ patientId: this.newPatientId, pageSize: 50 }).subscribe((r) =>
        this.appointments.set(r.items),
      );
    }
  }

  load(page: number): void {
    this.loading.set(true);
    this.billing.list({ page, pageSize: 10 }).subscribe({
      next: (r) => {
        this.result.set(r);
        this.loading.set(false);
      },
      error: () => this.loading.set(false),
    });
  }

  create(): void {
    if (!this.newPatientId || !this.newAmount) return;
    this.error.set('');
    const cents = Math.round(this.newAmount * 100);
    this.billing
      .create({
        patientId: this.newPatientId,
        appointmentId: this.newAppointmentId || null,
        amountCents: cents,
        description: this.newDescription || null,
      })
      .subscribe({
        next: () => {
          this.showNew = false;
          this.newAmount = null;
          this.newDescription = '';
          this.newAppointmentId = '';
          this.load(1);
        },
        error: (e) => this.error.set(e?.error?.detail ?? 'Create failed.'),
      });
  }

  sendLink(p: Payment): void {
    this.billing.sendLink(p.id).subscribe(() => this.load(this.result()?.page ?? 1));
  }
}
