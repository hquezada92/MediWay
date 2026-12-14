import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Appointment, PagedResult, Patient } from '../../core/api/api.models';
import { AppointmentsService } from '../../core/api/appointments.service';
import { PatientsService } from '../../core/api/patients.service';

@Component({
  selector: 'app-appointment-list',
  standalone: true,
  imports: [FormsModule, RouterLink],
  template: `
    <main class="content">
      <div class="row">
        <h1>Appointments</h1>
        <span class="spacer"></span>
        <a class="btn primary" routerLink="/appointments/new">+ Schedule</a>
      </div>

      <div class="card filters">
        <label>Patient
          <select [(ngModel)]="patientId" (ngModelChange)="reload(1)">
            <option value="">All patients</option>
            @for (p of patients(); track p.id) {
              <option [value]="p.id">{{ p.lastName }}, {{ p.firstName }}</option>
            }
          </select>
        </label>
        <label>From <input type="date" [(ngModel)]="from" (ngModelChange)="reload(1)" /></label>
        <label>To <input type="date" [(ngModel)]="to" (ngModelChange)="reload(1)" /></label>
      </div>

      <div class="card">
        @if (loading()) {
          <p class="muted">Loading…</p>
        } @else if (result()?.items.length) {
          <table>
            <thead><tr><th>When</th><th>Patient</th><th>Status</th><th>Reason</th><th></th></tr></thead>
            <tbody>
              @for (a of result()!.items; track a.id) {
                <tr>
                  <td><a [routerLink]="['/appointments', a.id]">{{ fmt(a.scheduledAt) }}</a></td>
                  <td>{{ patientName(a.patientId) }}</td>
                  <td><span class="badge" [class]="'badge-' + a.status.toLowerCase()">{{ a.status }}</span></td>
                  <td>{{ a.reason ?? '—' }}</td>
                  <td class="actions">
                    <a class="btn small" [routerLink]="['/appointments', a.id]">Open</a>
                    @if (a.status === 'Scheduled') {
                      <button class="btn small" (click)="complete(a)">Complete</button>
                      <button class="btn small danger" (click)="cancel(a)">Cancel</button>
                    }
                  </td>
                </tr>
              }
            </tbody>
          </table>
          <div class="row pager">
            <span class="muted">Page {{ result()!.page }} / {{ result()!.totalPages }} · {{ result()!.totalCount }} total</span>
            <span class="spacer"></span>
            <button class="btn small" [disabled]="!result()!.hasPrevious" (click)="reload(result()!.page - 1)">Prev</button>
            <button class="btn small" [disabled]="!result()!.hasNext" (click)="reload(result()!.page + 1)">Next</button>
          </div>
        } @else {
          <p class="muted">No appointments.</p>
        }
      </div>
    </main>
  `,
  styles: `
    .content { max-width: 62rem; margin: 2rem auto; padding: 0 1rem; display: grid; gap: 1rem; }
    .row { display: flex; align-items: center; gap: .8rem; }
    .spacer { flex: 1; }
    .card { background: #fff; border-radius: 12px; padding: 1.1rem 1.3rem; box-shadow: 0 4px 14px rgb(0 0 0 / .08); }
    .filters { display: flex; gap: 1rem; flex-wrap: wrap; }
    label { display: grid; gap: .3rem; font-size: .85rem; font-weight: 600; color: #334155; }
    select, input { padding: .45rem .6rem; border: 1px solid #cbd5e1; border-radius: 8px; font: inherit; }
    table { width: 100%; border-collapse: collapse; }
    th, td { text-align: left; padding: .5rem .6rem; border-bottom: 1px solid #e2e8f0; font-size: .92rem; }
    th { color: #475569; }
    a { color: #0f766e; }
    .actions { display: flex; gap: .4rem; justify-content: flex-end; }
    .btn { padding: .4rem .8rem; border-radius: 8px; border: 1px solid #cbd5e1; background: #fff; cursor: pointer; font: inherit; text-decoration: none; color: #0f172a; }
    .btn.primary { background: #0f766e; border-color: #0f766e; color: #fff; font-weight: 600; }
    .btn.small { padding: .25rem .6rem; font-size: .82rem; }
    .btn.danger { color: #b91c1c; border-color: #fecaca; }
    .btn:disabled { opacity: .5; cursor: not-allowed; }
    .pager { margin-top: .6rem; }
    .muted { color: #64748b; }
    .badge { padding: .15rem .55rem; border-radius: 999px; font-size: .75rem; font-weight: 700; }
    .badge-scheduled { background: #dbeafe; color: #1e40af; }
    .badge-completed { background: #dcfce7; color: #166534; }
    .badge-canceled { background: #fee2e2; color: #991b1b; }
    .badge-noshow { background: #fef3c7; color: #92400e; }
    h1 { margin: 0; }
  `,
})
export class AppointmentList implements OnInit {
  private readonly appointments = inject(AppointmentsService);
  private readonly patientsSvc = inject(PatientsService);

  patients = signal<Patient[]>([]);
  result = signal<PagedResult<Appointment> | null>(null);
  loading = signal(false);
  patientId = '';
  from = '';
  to = '';

  private patientMap = new Map<string, string>();

  ngOnInit(): void {
    this.patientsSvc.list({ pageSize: 100 }).subscribe((r) => {
      this.patients.set(r.items);
      this.patientMap = new Map(r.items.map((p) => [p.id, `${p.lastName}, ${p.firstName}`]));
    });
    this.reload(1);
  }

  patientName(id: string): string {
    return this.patientMap.get(id) ?? id.slice(0, 8);
  }

  fmt(iso: string): string {
    return new Date(iso).toLocaleString();
  }

  reload(page: number): void {
    this.loading.set(true);
    this.appointments
      .list({
        patientId: this.patientId || undefined,
        from: this.from ? new Date(this.from).toISOString() : undefined,
        to: this.to ? new Date(this.to + 'T23:59:59Z').toISOString() : undefined,
        page,
        pageSize: 10,
      })
      .subscribe({ next: (r) => { this.result.set(r); this.loading.set(false); }, error: () => this.loading.set(false) });
  }

  complete(a: Appointment): void {
    if (!confirm(`Mark appointment on ${this.fmt(a.scheduledAt)} as completed?`)) return;
    this.appointments.complete(a.id).subscribe(() => this.reload(this.result()?.page ?? 1));
  }

  cancel(a: Appointment): void {
    const reason = prompt('Cancellation reason (optional):') ?? '';
    this.appointments.cancel(a.id, reason || undefined).subscribe(() => this.reload(this.result()?.page ?? 1));
  }
}
