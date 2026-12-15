import { DatePipe } from '@angular/common';
import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  AppointmentHistoryDetail,
  AppointmentHistoryItem,
  Patient,
} from '../../core/api/api.models';
import { FilesService } from '../../core/api/files.service';
import { HistoryService } from '../../core/api/history.service';
import { PatientsService } from '../../core/api/patients.service';

@Component({
  selector: 'app-history',
  standalone: true,
  imports: [DatePipe, FormsModule],
  template: `
    <main class="content">
      <h1>Appointment history</h1>

      <div class="card">
        <label>Patient
          <select [(ngModel)]="patientId" (ngModelChange)="loadHistory()">
            <option value="">Select a patient…</option>
            @for (p of patients(); track p.id) {
              <option [value]="p.id">{{ p.lastName }}, {{ p.firstName }}</option>
            }
          </select>
        </label>
      </div>

      @if (patientId) {
        <div class="cols">
          <div class="card list">
            <h2>Appointments</h2>
            @if (history().length) {
              <ul class="timeline">
                @for (h of history(); track h.appointmentId) {
                  <li
                    class="entry"
                    [class.selected]="selected()?.appointmentId === h.appointmentId"
                    (click)="select(h)">
                    <div class="row">
                      <strong>{{ h.scheduledAt | date: 'medium' }}</strong>
                      <span class="badge" [class]="'badge-' + h.status.toLowerCase()">{{ h.status }}</span>
                    </div>
                    <div class="muted small">
                      {{ h.tests.length }} test(s) · {{ h.documents.length }} doc(s)
                      @if (h.reason) { · {{ h.reason }} }
                    </div>
                  </li>
                }
              </ul>
            } @else {
              <p class="muted">No appointments for this patient.</p>
            }
          </div>

          <div class="card detail">
            @if (detail(); as d) {
              <h2>Detail — {{ d.appointment.scheduledAt | date: 'medium' }}</h2>

              <h3>Required tests</h3>
              @if (d.appointment.tests.length) {
                <ul>
                  @for (t of d.appointment.tests; track t.id) {
                    <li>{{ t.testName }} {{ t.isCompleted ? '✓' : '' }}</li>
                  }
                </ul>
              } @else {
                <p class="muted small">None.</p>
              }

              <h3>Documents</h3>
              @if (d.appointment.documents.length) {
                <ul>
                  @for (doc of d.appointment.documents; track doc.id) {
                    <li>
                      <button class="linklike" (click)="download(doc.id, doc.fileName)">{{ doc.fileName }}</button>
                      <span class="muted small"> ({{ (doc.sizeBytes / 1024).toFixed(1) }} KB)</span>
                    </li>
                  }
                </ul>
              } @else {
                <p class="muted small">None.</p>
              }

              <h3>Prescriptions</h3>
              @if (d.prescriptions.length) {
                <ul>
                  @for (rx of d.prescriptions; track rx.id) {
                    <li>{{ rx.title }} <span class="muted small">· {{ rx.itemCount }} item(s)</span></li>
                  }
                </ul>
              } @else {
                <p class="muted small">None.</p>
              }

              <h3>Notifications</h3>
              @if (d.notifications.length) {
                <ul>
                  @for (n of d.notifications; track n.id) {
                    <li>
                      <span class="badge" [class]="'badge-' + n.status.toLowerCase()">{{ n.status }}</span>
                      {{ n.kind }} — {{ n.title }}
                    </li>
                  }
                </ul>
              } @else {
                <p class="muted small">None.</p>
              }
            } @else {
              <p class="muted">Select an appointment to see its full detail.</p>
            }
          </div>
        </div>
      }
    </main>
  `,
  styles: `
    .content { max-width: 68rem; margin: 2rem auto; padding: 0 1rem; display: grid; gap: 1rem; }
    .card { background: #fff; border-radius: 12px; padding: 1.1rem 1.3rem; box-shadow: 0 4px 14px rgb(0 0 0 / .08); }
    .cols { display: grid; grid-template-columns: 1fr 1.2fr; gap: 1rem; align-items: start; }
    label { display: grid; gap: .3rem; font-size: .85rem; font-weight: 600; color: #334155; }
    select { padding: .45rem .6rem; border: 1px solid #cbd5e1; border-radius: 8px; font: inherit; }
    .timeline { list-style: none; margin: .5rem 0 0; padding: 0; display: grid; gap: .5rem; }
    .entry { border: 1px solid #e2e8f0; border-radius: 10px; padding: .6rem .8rem; cursor: pointer; }
    .entry:hover { border-color: #99f6e4; }
    .entry.selected { border-color: #0f766e; background: #f0fdfa; }
    .row { display: flex; align-items: center; gap: .6rem; }
    .badge { padding: .12rem .5rem; border-radius: 999px; font-size: .72rem; font-weight: 700; }
    .badge-scheduled { background: #dbeafe; color: #1e40af; }
    .badge-completed { background: #dcfce7; color: #166534; }
    .badge-canceled { background: #fee2e2; color: #991b1b; }
    .badge-noshow { background: #fef3c7; color: #92400e; }
    .badge-sent { background: #dcfce7; color: #166534; }
    .badge-pending { background: #fef3c7; color: #92400e; }
    .badge-failed { background: #fee2e2; color: #991b1b; }
    .muted { color: #64748b; }
    .small { font-size: .8rem; }
    h1, h2 { margin: 0; }
    h2 { font-size: 1.05rem; }
    h3 { margin: .8rem 0 .3rem; font-size: .92rem; color: #334155; }
    ul { margin: .2rem 0; padding-left: 1.2rem; }
    .linklike { background: none; border: 0; padding: 0; color: #0f766e; cursor: pointer; text-decoration: underline; font: inherit; }
  `,
})
export class History implements OnInit {
  private readonly patientsSvc = inject(PatientsService);
  private readonly historySvc = inject(HistoryService);
  private readonly files = inject(FilesService);

  patients = signal<Patient[]>([]);
  history = signal<AppointmentHistoryItem[]>([]);
  detail = signal<AppointmentHistoryDetail | null>(null);
  selected = signal<AppointmentHistoryItem | null>(null);
  patientId = '';

  ngOnInit(): void {
    this.patientsSvc.list({ pageSize: 100 }).subscribe((r) => this.patients.set(r.items));
  }

  loadHistory(): void {
    this.detail.set(null);
    this.selected.set(null);
    if (!this.patientId) {
      this.history.set([]);
      return;
    }
    this.historySvc.getPatientHistory(this.patientId).subscribe((r) => this.history.set(r.items));
  }

  select(h: AppointmentHistoryItem): void {
    this.selected.set(h);
    this.historySvc.getDetail(h.appointmentId).subscribe((d) => this.detail.set(d));
  }

  download(docId: string, fileName: string): void {
    this.files.downloadDocument(docId).subscribe((res) => {
      const blob = res.body;
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      a.click();
      URL.revokeObjectURL(url);
    });
  }
}
