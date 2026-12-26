import { Component, ElementRef, OnInit, computed, inject, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import {
  AppointmentHistoryDetail,
  AppointmentHistoryItem,
  HistoryDocumentPreview,
  HistoryPatientFileItem,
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
            <a class="btn btn-sm btn-ghost" [routerLink]="['/appointments/new']" [queryParams]="{ patientId }">{{ 'appts.schedule' | t }}</a>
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
                        @if (h.notes) { · <span class="notes-chip">{{ 'history.hasNotes' | t }}</span> }
                        @if (h.reason) { · {{ h.reason }} }
                      </span>
                    </button>
                  </li>
                }
              </ul>
            } @else {
              <div class="empty-state">
                <p>{{ 'history.noAppts' | t }}</p>
                <a class="btn btn-sm btn-primary" [routerLink]="['/appointments/new']" [queryParams]="{ patientId }">{{ 'appts.schedule' | t }}</a>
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
                <div class="row">
                  <h2 id="detail-heading" class="num">{{ d.appointment.scheduledAt | clinicalDate }}</h2>
                  <span class="badge" [class]="'badge-' + d.appointment.status.toLowerCase()">
                    {{ d.appointment.status | statusLabel }}
                  </span>
                </div>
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
                  <h3>{{ 'history.clinicalNotes' | t }}</h3>
                  @if (d.appointment.notes) {
                    <p class="note-box">{{ d.appointment.notes }}</p>
                  } @else {
                    <p class="muted small">{{ 'history.noNotes' | t }}</p>
                  }
                </div>

                <div class="detail-group">
                  <h3>{{ 'history.tests' | t }}</h3>
                  @if (d.appointment.tests.length) {
                    <ul class="detail-list">
                      @for (t of d.appointment.tests; track t.id) {
                        <li class="detail-row">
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
                    <p class="muted small">{{ 'history.noTests' | t }}</p>
                  }
                </div>

                <div class="detail-group">
                  <h3>{{ 'history.documents' | t }}</h3>
                  @if (d.appointment.documents.length) {
                    <ul class="detail-list">
                      @for (doc of d.appointment.documents; track doc.id) {
                        <li class="detail-row" [class.row-active]="previewDoc()?.id === doc.id">
                          <div class="doc-meta-col min-w-0">
                            <button type="button" class="link-btn truncate" (click)="togglePreview(doc)">
                              {{ doc.fileName }}
                            </button>
                            @if (testNameFor(d, doc.appointmentTestId); as tName) {
                              <span class="visit-pill">{{ 'apptDetail.testTag' | t: { name: tName } }}</span>
                            }
                          </div>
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

        <section class="surface" aria-labelledby="patient-files-heading">
          <div class="section-head">
            <div class="row">
              <h2 id="patient-files-heading">{{ 'history.patientFiles' | t }}</h2>
              @if (!loadingFiles()) {
                <span class="muted small num">
                  {{ patientFiles().length === 1 ? ('history.fileCountSingle' | t) : ('history.fileCountMany' | t: { count: patientFiles().length }) }}
                  ·
                  {{ totalPatientDocs() === 1 ? ('history.docSingle' | t) : ('history.docMany' | t: { count: totalPatientDocs() }) }}
                </span>
              }
            </div>
            <a class="btn btn-sm" [routerLink]="['/files']" [queryParams]="{ patientId }">{{ 'history.viewFiles' | t }}</a>
          </div>

          @if (loadingFiles()) {
            <div class="empty-state">
              <p>{{ 'history.patientFilesLoading' | t }}</p>
            </div>
          } @else if (filesError()) {
            <div class="empty-state">
              <p class="alert-error" role="alert">{{ filesError() }}</p>
            </div>
          } @else if (patientFiles().length) {
            <div class="files-grid">
              @for (pf of patientFiles(); track pf.id) {
                <article class="file-card">
                  <div class="file-card-head">
                    <div class="min-w-0">
                      <div class="row">
                        <a class="file-title-link" [routerLink]="['/files', pf.id]">{{ pf.title }}</a>
                        <span class="muted small num">{{ pf.createdAt | clinicalDate: 'date' }}</span>
                      </div>
                      @if (pf.description) {
                        <p class="muted small">{{ pf.description }}</p>
                      }
                    </div>
                    <a class="btn btn-sm btn-ghost" [routerLink]="['/files', pf.id]">{{ 'history.openFile' | t }}</a>
                  </div>

                  @if (pf.documents.length) {
                    <ul class="detail-list">
                      @for (doc of pf.documents; track doc.id) {
                        <li class="detail-row" [class.row-active]="previewDoc()?.id === doc.id">
                          <div class="doc-meta-col min-w-0">
                            <button type="button" class="link-btn truncate" (click)="togglePreview(doc)">
                              {{ doc.fileName }}
                            </button>
                            <div class="doc-submeta small muted num">
                              <span>{{ doc.createdAt | clinicalDate: 'date' }}</span>
                              <span>· {{ doc.sizeBytes | fileSize }}</span>
                              @if (doc.appointmentId) {
                                @if (appointmentDateFor(doc.appointmentId); as visitDate) {
                                  <button
                                    type="button"
                                    class="visit-pill"
                                    (click)="jumpToAppointment(doc.appointmentId)">
                                    {{ 'history.linkedVisit' | t: { date: visitDate } }}
                                  </button>
                                } @else {
                                  <a class="visit-pill" [routerLink]="['/appointments', doc.appointmentId]">
                                    {{ 'history.openAppt' | t }}
                                  </a>
                                }
                              }
                            </div>
                          </div>
                          <div class="actions-group">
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
                    <p class="muted small">{{ 'history.fileEmptyDocs' | t }}</p>
                  }
                </article>
              }
            </div>
          } @else {
            <div class="empty-state">
              <p>{{ 'history.patientFilesEmpty' | t }}</p>
              <a class="btn btn-sm btn-primary" [routerLink]="['/files']" [queryParams]="{ patientId }">{{ 'files.new' | t }}</a>
            </div>
          }
        </section>

        <div #previewAnchor>
          <app-document-preview [document]="previewDoc()" (closed)="previewDoc.set(null)" />
        </div>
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
      flex-wrap: wrap;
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

    .notes-chip {
      color: var(--brand-ink);
      font-weight: 600;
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

    .note-box {
      padding: 0.75rem 0.9rem;
      border-radius: var(--radius-md);
      background: var(--bg-toolbar);
      border: 1px solid var(--border-subtle);
      border-left: 3px solid var(--brand-ink);
      white-space: pre-wrap;
      font-size: 0.875rem;
      color: var(--ink-primary);
      line-height: 1.55;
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
      padding: 0.55rem 0.75rem;
      border-radius: var(--radius-sm);
      background: var(--bg-toolbar);
      border: 1px solid var(--border-subtle);
      font-size: 0.875rem;
      flex-wrap: wrap;
    }

    .detail-row.row-active {
      border-color: var(--brand-border);
      background: var(--brand-tint);
    }

    .files-grid {
      padding: 1rem 1.2rem;
      display: grid;
      gap: 1rem;
    }

    .file-card {
      display: grid;
      gap: 0.65rem;
      padding-bottom: 1rem;
      border-bottom: 1px solid var(--border-subtle);
    }

    .file-card:last-child {
      padding-bottom: 0;
      border-bottom: 0;
    }

    .file-card-head {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 0.75rem;
      flex-wrap: wrap;
    }

    .file-title-link {
      font-weight: 600;
      font-size: 0.95rem;
      text-decoration: none;
    }

    .file-title-link:hover {
      text-decoration: underline;
    }

    .doc-meta-col {
      display: grid;
      gap: 0.2rem;
      flex: 1;
      min-width: 12rem;
    }

    .doc-submeta {
      display: flex;
      align-items: center;
      gap: 0.4rem;
      flex-wrap: wrap;
    }

    .visit-pill {
      display: inline-flex;
      align-items: center;
      padding: 0.1rem 0.45rem;
      border-radius: 999px;
      border: 1px solid var(--brand-border);
      background: var(--brand-tint-soft);
      color: var(--brand-ink);
      font: inherit;
      font-size: 0.75rem;
      font-weight: 600;
      text-decoration: none;
      cursor: pointer;
    }

    .visit-pill:hover {
      background: var(--brand-tint);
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

  private readonly previewAnchor = viewChild<ElementRef<HTMLElement>>('previewAnchor');

  patients = signal<Patient[]>([]);
  history = signal<AppointmentHistoryItem[]>([]);
  patientFiles = signal<HistoryPatientFileItem[]>([]);
  detail = signal<AppointmentHistoryDetail | null>(null);
  selected = signal<AppointmentHistoryItem | null>(null);
  previewDoc = signal<PreviewableDocument | null>(null);
  loadingList = signal(false);
  loadingDetail = signal(false);
  loadingFiles = signal(false);
  error = signal('');
  filesError = signal('');
  patientId = '';

  readonly totalPatientDocs = computed(() =>
    this.patientFiles().reduce((sum, f) => sum + f.documents.length, 0),
  );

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
    this.filesError.set('');
    if (!this.patientId) {
      this.history.set([]);
      this.patientFiles.set([]);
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

    this.loadingFiles.set(true);
    this.historySvc.getPatientFiles(this.patientId).subscribe({
      next: (files) => {
        this.patientFiles.set(files);
        this.loadingFiles.set(false);
      },
      error: () => {
        this.loadingFiles.set(false);
        this.filesError.set(this.i18n.t('history.patientFilesError'));
      },
    });
  }

  select(h: AppointmentHistoryItem): void {
    this.selected.set(h);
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

  testNameFor(d: AppointmentHistoryDetail, testId: string | null | undefined): string | null {
    if (!testId) return null;
    return d.appointment.tests.find((t) => t.id === testId)?.testName ?? null;
  }

  appointmentDateFor(appointmentId: string): string | null {
    const match = this.history().find((h) => h.appointmentId === appointmentId);
    if (!match) return null;
    return this.i18n.formatDate(match.scheduledAt, 'date');
  }

  jumpToAppointment(appointmentId: string): void {
    const match = this.history().find((h) => h.appointmentId === appointmentId);
    if (match) {
      this.select(match);
    }
  }

  togglePreview(doc: PreviewableDocument | HistoryDocumentPreview): void {
    const opening = this.previewDoc()?.id !== doc.id;
    this.previewDoc.set(opening ? doc : null);
    if (opening) {
      queueMicrotask(() => {
        this.previewAnchor()?.nativeElement.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      });
    }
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
