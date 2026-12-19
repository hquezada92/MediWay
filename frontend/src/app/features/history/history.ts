import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import {
  AppointmentHistoryDetail,
  AppointmentHistoryItem,
  Patient,
} from '../../core/api/api.models';
import { FilesService } from '../../core/api/files.service';
import { HistoryService } from '../../core/api/history.service';
import { PatientsService } from '../../core/api/patients.service';
import { I18nService } from '../../core/i18n/i18n.service';
import { ClinicalDatePipe, FileSizePipe, NotificationKindPipe } from '../../shared/pipes/clinical-format.pipe';
import { StatusLabelPipe, TranslatePipe } from '../../shared/pipes/translate.pipe';
import { DocumentPreview, PreviewableDocument } from '../../shared/ui/document-preview';
import { ToastService } from '../../shared/ui/toast.service';

@Component({
  selector: 'app-history',
  standalone: true,
  imports: [
    FormsModule,
    RouterLink,
    ClinicalDatePipe,
    FileSizePipe,
    NotificationKindPipe,
    TranslatePipe,
    StatusLabelPipe,
    DocumentPreview,
  ],
  template: `
    <main class="page">
      <div class="page-header">
        <div class="page-heading">
          <h1>{{ 'history.title' | t }}</h1>
          <p class="page-subtitle">{{ 'history.subtitle' | t }}</p>
        </div>
      </div>

      <section class="surface" aria-label="Select patient">
        <div class="toolbar">
          <div class="field patient-select">
            <label for="hist-patient">{{ 'common.patient' | t }}</label>
            <select id="hist-patient" name="patientId" [(ngModel)]="patientId" (ngModelChange)="onPatientChange()">
              <option value="">{{ 'common.selectPatient' | t }}</option>
              @for (p of patients(); track p.id) {
                <option [value]="p.id">{{ p.lastName }}, {{ p.firstName }}</option>
              }
            </select>
          </div>
          @if (patientId) {
            <a class="btn btn-sm btn-ghost" [routerLink]="['/files']" [queryParams]="{ patientId }">{{ 'history.viewFiles' | t }}</a>
          }
        </div>
      </section>

      @if (error()) {
        <p class="alert-error" role="alert" aria-live="polite">{{ error() }}</p>
      }

      @if (patientId) {
        <div class="history-cols">
          <section class="surface" aria-labelledby="timeline-heading">
            <div class="section-head">
              <h2 id="timeline-heading">{{ 'history.visits' | t }}</h2>
              <span class="muted small num">{{ history().length }}</span>
            </div>

            @if (loadingList()) {
              <div class="empty-state">
                <p>{{ 'history.loading' | t }}</p>
              </div>
            } @else if (history().length) {
              <ul class="timeline">
                @for (h of history(); track h.appointmentId) {
                  <li>
                    <button
                      type="button"
                      class="entry-btn"
                      [class.selected]="selected()?.appointmentId === h.appointmentId"
                      [attr.aria-pressed]="selected()?.appointmentId === h.appointmentId"
                      (click)="select(h)">
                      <span class="entry-top">
                        <strong class="num">{{ h.scheduledAt | clinicalDate }}</strong>
                        <span class="badge" [class]="'badge-' + h.status.toLowerCase()">{{ h.status | statusLabel }}</span>
                      </span>
                      <span class="muted small num">
                        {{ h.tests.length === 1 ? ('history.testSingle' | t) : ('history.testMany' | t: { count: h.tests.length }) }} ·
                        {{ h.documents.length === 1 ? ('history.docSingle' | t) : ('history.docMany' | t: { count: h.documents.length }) }}
                        @if (h.reason) { · {{ h.reason }} }
                      </span>
                    </button>
                  </li>
                }
              </ul>
            } @else {
              <div class="empty-state">
                <p>{{ 'history.noAppts' | t }}</p>
                <a class="btn btn-sm btn-primary" routerLink="/appointments/new">{{ 'appts.schedule' | t }}</a>
              </div>
            }
          </section>

          <section class="surface" aria-labelledby="detail-heading">
            @if (loadingDetail()) {
              <div class="empty-state">
                <p>{{ 'history.loadingDetail' | t }}</p>
              </div>
            } @else if (detail(); as d) {
              <div class="section-head">
                <h2 id="detail-heading" class="num">{{ d.appointment.scheduledAt | clinicalDate }}</h2>
                <a class="btn btn-sm" [routerLink]="['/appointments', d.appointment.appointmentId]">{{ 'history.openAppt' | t }}</a>
              </div>

              <div class="detail-body">
                @if (d.appointment.reason) {
                  <div class="detail-group">
                    <h3>{{ 'common.reason' | t }}</h3>
                    <p>{{ d.appointment.reason }}</p>
                  </div>
                }

                <div class="detail-group">
                  <h3>{{ 'history.tests' | t }}</h3>
                  @if (d.appointment.tests.length) {
                    <ul class="detail-list">
                      @for (t of d.appointment.tests; track t.id) {
                        <li class="detail-row">
                          <span>{{ t.testName }}</span>
                          <span class="badge" [class]="t.isCompleted ? 'badge-completed' : 'badge-pending'">
                            {{ (t.isCompleted ? 'status.completed' : 'status.pending') | t }}
                          </span>
                        </li>
                      }
                    </ul>
                  } @else {
                    <p class="muted small">{{ 'history.noTests' | t }}</p>
                  }
                </div>

                <div class="detail-group">
                  <h3>{{ 'history.documents' | t }}</h3>
                  @if (d.appointment.documents.length) {
                    <ul class="detail-list">
                      @for (doc of d.appointment.documents; track doc.id) {
                        <li class="detail-row">
                          <button type="button" class="link-btn" (click)="togglePreview(doc)">
                            {{ doc.fileName }}
                          </button>
                          <div class="actions-group">
                            <span class="muted small num">{{ doc.sizeBytes | fileSize }}</span>
                            <button
                              type="button"
                              class="btn btn-sm"
                              [class.btn-primary]="previewDoc()?.id === doc.id"
                              (click)="togglePreview(doc)">
                              {{ (previewDoc()?.id === doc.id ? 'common.previewing' : 'common.preview') | t }}
                            </button>
                            <button type="button" class="btn btn-sm" (click)="download(doc.id, doc.fileName)">
                              {{ 'common.download' | t }}
                            </button>
                          </div>
                        </li>
                      }
                    </ul>
                  } @else {
                    <p class="muted small">{{ 'history.noDocs' | t }}</p>
                  }
                </div>

                <div class="detail-group">
                  <h3>{{ 'history.prescriptions' | t }}</h3>
                  @if (d.prescriptions.length) {
                    <ul class="detail-list">
                      @for (rx of d.prescriptions; track rx.id) {
                        <li class="detail-row">
                          <strong>{{ rx.title }}</strong>
                          <span class="muted small num">
                            {{ rx.itemCount === 1 ? ('history.itemSingle' | t) : ('history.itemMany' | t: { count: rx.itemCount }) }}
                          </span>
                        </li>
                      }
                    </ul>
                  } @else {
                    <p class="muted small">{{ 'history.noPrescriptions' | t }}</p>
                  }
                </div>

                <div class="detail-group">
                  <h3>{{ 'history.notifications' | t }}</h3>
                  @if (d.notifications.length) {
                    <ul class="detail-list">
                      @for (n of d.notifications; track n.id) {
                        <li class="detail-row">
                          <span>
                            <strong>{{ n.kind | notificationKind }}</strong>
                            <span class="muted"> — {{ n.title }}</span>
                          </span>
                          <span class="badge" [class]="'badge-' + n.status.toLowerCase()">{{ n.status | statusLabel }}</span>
                        </li>
                      }
                    </ul>
                  } @else {
                    <p class="muted small">{{ 'history.noNotifications' | t }}</p>
                  }
                </div>
              </div>
            } @else {
              <div class="empty-state">
                <p>{{ 'history.selectVisit' | t }}</p>
              </div>
            }
          </section>
        </div>

        <app-document-preview [document]="previewDoc()" (closed)="previewDoc.set(null)" />
      } @else {
        <div class="surface">
          <div class="empty-state">
            <p>{{ 'history.choosePatient' | t }}</p>
          </div>
        </div>
      }
    </main>
  `,
  styles: `
    .patient-select {
      width: min(22rem, 100%);
    }

    .history-cols {
      display: grid;
      grid-template-columns: 1fr 1.25fr;
      gap: 1rem;
      align-items: start;
    }

    .section-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 0.75rem;
      padding: 0.85rem 1.15rem;
      background: var(--bg-toolbar);
      border-bottom: 1px solid var(--border-subtle);
    }

    .timeline {
      list-style: none;
      margin: 0;
      padding: 0.65rem;
      display: grid;
      gap: 0.45rem;
    }

    .entry-btn {
      width: 100%;
      text-align: left;
      display: grid;
      gap: 0.3rem;
      padding: 0.7rem 0.85rem;
      border-radius: var(--radius-md);
      border: 1px solid var(--border-subtle);
      background: var(--bg-surface);
      color: var(--ink-primary);
      font: inherit;
      cursor: pointer;
      touch-action: manipulation;
      transition: background-color 120ms ease, border-color 120ms ease;
    }

    .entry-btn:hover {
      border-color: var(--brand-border);
      background: var(--bg-hover);
    }

    .entry-btn.selected {
      border-color: var(--brand-ink);
      background: var(--brand-tint);
    }

    .entry-top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 0.5rem;
      font-size: 0.875rem;
    }

    .detail-body {
      padding: 1.1rem 1.25rem;
      display: grid;
      gap: 1.1rem;
    }

    .detail-group {
      display: grid;
      gap: 0.45rem;
    }

    .detail-list {
      list-style: none;
      margin: 0;
      padding: 0;
      display: grid;
      gap: 0.4rem;
    }

    .detail-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 0.75rem;
      padding: 0.5rem 0.7rem;
      border-radius: var(--radius-sm);
      background: var(--bg-toolbar);
      border: 1px solid var(--border-subtle);
      font-size: 0.875rem;
    }

    .link-btn {
      background: none;
      border: 0;
      padding: 0;
      color: var(--brand-ink);
      font: inherit;
      font-weight: 500;
      text-decoration: underline;
      cursor: pointer;
      text-align: left;
    }

    .link-btn:hover {
      color: var(--brand-ink-hover);
    }

    @media (max-width: 900px) {
      .history-cols {
        grid-template-columns: 1fr;
      }
    }
  `,
})
export class History implements OnInit {
  private readonly patientsSvc = inject(PatientsService);
  private readonly historySvc = inject(HistoryService);
  private readonly files = inject(FilesService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);
  private readonly i18n = inject(I18nService);

  patients = signal<Patient[]>([]);
  history = signal<AppointmentHistoryItem[]>([]);
  detail = signal<AppointmentHistoryDetail | null>(null);
  selected = signal<AppointmentHistoryItem | null>(null);
  previewDoc = signal<PreviewableDocument | null>(null);
  loadingList = signal(false);
  loadingDetail = signal(false);
  error = signal('');
  patientId = '';

  private initialAppointmentId = '';

  ngOnInit(): void {
    const qp = this.route.snapshot.queryParamMap;
    this.patientId = qp.get('patientId') ?? '';
    this.initialAppointmentId = qp.get('appointmentId') ?? '';

    this.patientsSvc.list({ pageSize: 100 }).subscribe({
      next: (r) => this.patients.set(r.items),
      error: () => this.error.set(this.i18n.t('patients.loadError')),
    });

    if (this.patientId) {
      this.loadHistory(this.initialAppointmentId || undefined);
    }
  }

  onPatientChange(): void {
    this.syncUrl(null);
    this.loadHistory();
  }

  loadHistory(autoSelectAppointmentId?: string): void {
    this.detail.set(null);
    this.selected.set(null);
    this.previewDoc.set(null);
    this.error.set('');
    if (!this.patientId) {
      this.history.set([]);
      return;
    }
    this.loadingList.set(true);
    this.historySvc.getPatientHistory(this.patientId).subscribe({
      next: (r) => {
        this.history.set(r.items);
        this.loadingList.set(false);
        const match = autoSelectAppointmentId
          ? r.items.find((x) => x.appointmentId === autoSelectAppointmentId)
          : r.items[0];
        if (match) {
          this.select(match);
        }
      },
      error: () => {
        this.loadingList.set(false);
        this.error.set(this.i18n.t('history.loadError'));
      },
    });
  }

  select(h: AppointmentHistoryItem): void {
    this.selected.set(h);
    this.previewDoc.set(null);
    this.loadingDetail.set(true);
    this.syncUrl(h.appointmentId);
    this.historySvc.getDetail(h.appointmentId).subscribe({
      next: (d) => {
        this.detail.set(d);
        this.loadingDetail.set(false);
      },
      error: () => {
        this.loadingDetail.set(false);
        this.toast.error(this.i18n.t('history.detailError'));
      },
    });
  }

  togglePreview(doc: PreviewableDocument): void {
    this.previewDoc.set(this.previewDoc()?.id === doc.id ? null : doc);
  }

  download(docId: string, fileName: string): void {
    this.files.downloadDocument(docId).subscribe({
      next: (res) => {
        const blob = res.body;
        if (!blob) return;
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = fileName;
        a.click();
        URL.revokeObjectURL(url);
      },
      error: () => this.toast.error(this.i18n.t('fileDetail.downloadError', { name: fileName })),
    });
  }

  private syncUrl(appointmentId: string | null): void {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: {
        patientId: this.patientId || null,
        appointmentId: appointmentId || null,
      },
      replaceUrl: true,
    });
  }
}
