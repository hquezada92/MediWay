import { Component, ElementRef, OnInit, computed, inject, signal, viewChild } from '@angular/core';
import { FormBuilder, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { forkJoin, switchMap } from 'rxjs';
import {
  Appointment,
  AppointmentTest,
  ClinicTest,
  DocumentMeta,
  Patient,
  PatientFile,
  Prescription,
} from '../../core/api/api.models';
import { AppointmentsService } from '../../core/api/appointments.service';
import { ClinicTestsService } from '../../core/api/clinic-tests.service';
import { FilesService } from '../../core/api/files.service';
import { PatientsService } from '../../core/api/patients.service';
import { AuthService } from '../../core/auth/auth.service';
import { I18nService } from '../../core/i18n/i18n.service';
import { HasUnsavedChanges } from '../../shared/guards/unsaved-changes.guard';
import { ClinicalDatePipe, FileSizePipe } from '../../shared/pipes/clinical-format.pipe';
import { StatusLabelPipe, TranslatePipe } from '../../shared/pipes/translate.pipe';
import { DialogService } from '../../shared/ui/dialog.service';
import { DocumentPreview } from '../../shared/ui/document-preview';
import { ToastService } from '../../shared/ui/toast.service';

const ALLOWED_FILE_TYPES = [
  'application/pdf',
  'application/msword',
  'image/png',
  'image/jpeg',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
];

@Component({
  selector: 'app-appointment-detail',
  standalone: true,
  imports: [
    FormsModule,
    ReactiveFormsModule,
    RouterLink,
    ClinicalDatePipe,
    FileSizePipe,
    TranslatePipe,
    StatusLabelPipe,
    DocumentPreview,
  ],
  host: {
    '(window:beforeunload)': 'onBeforeUnload($event)',
  },
  template: `
    <main class="page page-detail">
      <div class="page-header">
        <div class="page-heading">
          <div class="row">
            <h1>{{ 'apptDetail.title' | t }}</h1>
            @if (appt(); as a) {
              <span class="badge" [class]="'badge-' + a.status.toLowerCase()">{{ a.status | statusLabel }}</span>
            }
          </div>
          @if (appt(); as a) {
            <p class="page-subtitle num">
              @if (patient(); as p) {
                <a class="patient-sub-link" [routerLink]="['/history']" [queryParams]="{ patientId: a.patientId, appointmentId: a.id }">
                  {{ p.lastName }}, {{ p.firstName }}
                </a>
                ·
              }
              {{ a.scheduledAt | clinicalDate }} · {{ a.durationMinutes }}&nbsp;min
            </p>
          }
        </div>
        <div class="page-actions">
          @if (appt(); as a) {
            <a class="btn" [routerLink]="['/history']" [queryParams]="{ patientId: a.patientId, appointmentId: a.id }">
              {{ 'apptDetail.patientHistory' | t }}
            </a>
          }
          <a class="btn" routerLink="/appointments">{{ 'apptDetail.back' | t }}</a>
        </div>
      </div>

      @if (error()) {
        <p class="alert-error" role="alert" aria-live="polite">{{ error() }}</p>
      }

      @if (appt(); as a) {
        <section class="surface surface-pad" aria-label="Appointment summary">
          <dl class="detail-dl">
            @if (patient(); as p) {
              <dt>{{ 'common.patient' | t }}</dt>
              <dd>
                <a [routerLink]="['/history']" [queryParams]="{ patientId: a.patientId, appointmentId: a.id }">
                  {{ p.lastName }}, {{ p.firstName }}
                </a>
              </dd>
            }
            <dt>{{ 'apptDetail.scheduled' | t }}</dt>
            <dd class="num">{{ a.scheduledAt | clinicalDate }} ({{ a.durationMinutes }}&nbsp;min)</dd>
            <dt>{{ 'common.reason' | t }}</dt>
            <dd>{{ a.reason ?? '—' }}</dd>
            @if (a.previousScheduledAt) {
              <dt>{{ 'apptDetail.rescheduledFrom' | t }}</dt>
              <dd class="num">{{ a.previousScheduledAt | clinicalDate }}</dd>
            }
            @if (a.cancelReason) {
              <dt>{{ 'apptDetail.cancelReason' | t }}</dt>
              <dd>{{ a.cancelReason }}</dd>
            }
          </dl>

          @if (a.status === 'Scheduled') {
            <div class="row action-bar">
              <button type="button" class="btn" (click)="reschedule(a)">{{ 'apptDetail.reschedule' | t }}</button>
              <button type="button" class="btn" (click)="complete(a)">{{ 'appts.complete' | t }}</button>
              <button type="button" class="btn" (click)="scheduleNext(a)">{{ 'apptDetail.scheduleFollowUp' | t }}</button>
              <span class="spacer"></span>
              <button type="button" class="btn btn-danger" (click)="cancel(a)">{{ 'apptDetail.cancelAppointment' | t }}</button>
            </div>
          }
        </section>

        <section class="surface surface-pad" aria-labelledby="notes-heading">
          <div class="row">
            <h2 id="notes-heading">{{ 'apptDetail.notesHeading' | t }}</h2>
            @if (notesDirty()) {
              <span class="badge badge-pending">{{ 'apptDetail.notesUnsaved' | t }}</span>
            }
          </div>

          @if (auth.hasRole('Doctor')) {
            <div class="field">
              <label for="appt-notes" class="sr-only">{{ 'apptDetail.notesHeading' | t }}</label>
              <textarea
                id="appt-notes"
                rows="5"
                maxlength="8000"
                [ngModel]="notesDraft()"
                (ngModelChange)="notesDraft.set($event)"
                [placeholder]="'apptDetail.notesPlaceholder' | t"></textarea>
              <span class="field-hint">{{ 'apptDetail.notesHint' | t }}</span>
            </div>
            <div class="row">
              @if (notesDraft().length) {
                <span class="muted small num">{{ notesDraft().length }} / 8000</span>
              }
              <span class="spacer"></span>
              @if (notesDirty()) {
                <button type="button" class="btn btn-sm" (click)="resetNotes()" [disabled]="savingNotes()">
                  {{ 'common.reset' | t }}
                </button>
              }
              <button
                type="button"
                class="btn btn-primary btn-sm"
                [disabled]="!notesDirty() || savingNotes()"
                (click)="saveNotes(a)">
                {{ (savingNotes() ? 'apptDetail.savingNotes' : 'apptDetail.saveNotes') | t }}
              </button>
            </div>
          } @else {
            @if (a.notes) {
              <p class="note-box">{{ a.notes }}</p>
            } @else {
              <p class="muted small">{{ 'apptDetail.notesEmpty' | t }}</p>
            }
          }
        </section>

        <section class="surface surface-pad" aria-labelledby="tests-heading">
          <div class="row">
            <h2 id="tests-heading">{{ 'apptDetail.requiredTests' | t }}</h2>
            <span class="muted small num">{{ a.tests.length }}</span>
            <span class="spacer"></span>
            @if (auth.hasRole('Doctor', 'TenantAdmin')) {
              <a class="btn btn-sm btn-ghost" routerLink="/clinic-tests">{{ 'apptForm.manageCatalog' | t }}</a>
            }
          </div>

          <!-- Hidden shared file input for per-test result uploads -->
          <input
            #testFileInput
            type="file"
            class="sr-only"
            tabindex="-1"
            accept=".pdf,.doc,.docx,.png,.jpg,.jpeg"
            (change)="onTestFileChosen($event, a)" />

          @if (a.tests.length) {
            <ul class="clean-list">
              @for (t of a.tests; track t.id) {
                <li class="test-card">
                  <div class="test-card-top">
                    <label class="test-check-label">
                      <input
                        type="checkbox"
                        class="test-checkbox"
                        [checked]="t.isCompleted"
                        [disabled]="togglingTestId() === t.id"
                        (change)="toggleTest(a, t)" />
                      <span [class.test-done]="t.isCompleted">
                        <strong>{{ t.testName }}</strong>
                        @if (t.notes) {
                          <span class="muted"> — {{ t.notes }}</span>
                        }
                      </span>
                    </label>
                    <div class="actions-group">
                      <span class="badge" [class]="t.isCompleted ? 'badge-completed' : 'badge-pending'">
                        {{ (t.isCompleted ? 'status.completed' : 'status.pending') | t }}
                      </span>
                      <button
                        type="button"
                        class="btn btn-sm"
                        [disabled]="uploadingTestId() === t.id"
                        (click)="triggerTestUpload(t)">
                        {{ (uploadingTestId() === t.id ? 'apptDetail.uploadingTestFile' : 'apptDetail.uploadTestFile') | t }}
                      </button>
                      @if (auth.hasRole('Doctor')) {
                        <button
                          type="button"
                          class="btn btn-sm btn-danger"
                          (click)="removeTest(a, t)">
                          {{ 'common.delete' | t }}
                        </button>
                      }
                    </div>
                  </div>

                  @if (docsForTest(t.id).length) {
                    <ul class="test-docs-list">
                      @for (doc of docsForTest(t.id); track doc.id) {
                        <li class="test-doc-row" [class.row-active]="previewDoc()?.id === doc.id">
                          <div class="doc-meta-col min-w-0">
                            <button type="button" class="link-btn truncate" (click)="togglePreview(doc)">
                              {{ doc.fileName }}
                            </button>
                            <span class="muted small num">{{ doc.sizeBytes | fileSize }}</span>
                          </div>
                          <div class="actions-group">
                            <button
                              type="button"
                              class="btn btn-sm"
                              [class.btn-primary]="previewDoc()?.id === doc.id"
                              (click)="togglePreview(doc)">
                              {{ (previewDoc()?.id === doc.id ? 'common.previewing' : 'common.preview') | t }}
                            </button>
                            <button type="button" class="btn btn-sm" (click)="downloadDoc(doc)">
                              {{ 'common.download' | t }}
                            </button>
                            @if (auth.hasRole('Doctor')) {
                              <button type="button" class="btn btn-sm btn-danger" (click)="deleteDoc(doc)">
                                {{ 'common.delete' | t }}
                              </button>
                            }
                          </div>
                        </li>
                      }
                    </ul>
                  }
                </li>
              }
            </ul>
          } @else {
            <p class="muted small">{{ 'apptDetail.noTests' | t }}</p>
          }

          @if (testUploadError()) {
            <p class="alert-error" role="alert" aria-live="polite">{{ testUploadError() }}</p>
          }

          <div class="inline-subform">
            @if (availableCatalogTests().length) {
              <div class="row">
                <h3>{{ 'apptDetail.addFromCatalog' | t }}</h3>
                <span class="spacer"></span>
                @if (pickedCatalogIds().size > 0) {
                  <button
                    type="button"
                    class="btn btn-primary btn-sm"
                    [disabled]="addingCatalogTests()"
                    (click)="addPickedCatalogTests(a)">
                    {{ (addingCatalogTests() ? 'apptDetail.addingTest' : 'apptDetail.addSelectedTests') | t: { count: pickedCatalogIds().size } }}
                  </button>
                }
              </div>

              <div class="catalog-grid">
                @for (ct of availableCatalogTests(); track ct.id) {
                  <label class="catalog-option" [class.selected]="pickedCatalogIds().has(ct.id)">
                    <input
                      type="checkbox"
                      class="test-checkbox"
                      [checked]="pickedCatalogIds().has(ct.id)"
                      (change)="toggleCatalogPick(ct.id)" />
                    <span class="min-w-0">
                      <strong class="small">{{ ct.name }}</strong>
                      @if (ct.category) {
                        <span class="cat-pill">{{ ct.category }}</span>
                      }
                    </span>
                  </label>
                }
              </div>
            } @else if (clinicTests().length) {
              <p class="muted small">{{ 'apptDetail.allCatalogAdded' | t }}</p>
            }

            <form [formGroup]="testForm" (ngSubmit)="addTest(a)" class="custom-test-form" novalidate>
              <h3>{{ (clinicTests().length ? 'apptDetail.addCustomTestToggle' : 'apptDetail.addTestHeading') | t }}</h3>
              <div class="form-grid">
                <div class="field">
                  <label for="ad-test-name">{{ 'apptDetail.testNameLabel' | t }}</label>
                  <input
                    id="ad-test-name"
                    formControlName="testName"
                    [placeholder]="'apptForm.testNamePlaceholder' | t"
                    [attr.aria-invalid]="testNameInvalid() ? 'true' : null" />
                  @if (testNameInvalid()) {
                    <span class="field-error" role="alert">{{ 'apptDetail.testNameRequired' | t }}</span>
                  }
                </div>
                <div class="field">
                  <label for="ad-test-notes">{{ 'apptDetail.testNotesLabel' | t }}</label>
                  <input
                    id="ad-test-notes"
                    formControlName="notes"
                    [placeholder]="'apptForm.testNotesPlaceholder' | t" />
                </div>
              </div>
              <div class="row">
                <span class="spacer"></span>
                <button type="submit" class="btn btn-sm" [class.btn-primary]="!availableCatalogTests().length" [disabled]="addingTest()">
                  {{ (addingTest() ? 'apptDetail.addingTest' : 'apptForm.addTest') | t }}
                </button>
              </div>
            </form>
          </div>
        </section>

        <section class="surface surface-pad" aria-labelledby="appt-docs-heading">
          <div class="row">
            <h2 id="appt-docs-heading">{{ 'apptDetail.documentsHeading' | t }}</h2>
            <span class="muted small num">{{ appointmentDocs().length }}</span>
          </div>
          <p class="muted small">{{ 'apptDetail.documentsHint' | t }}</p>

          @if (appointmentDocs().length) {
            <ul class="clean-list">
              @for (doc of appointmentDocs(); track doc.id) {
                <li class="list-row" [class.row-active]="previewDoc()?.id === doc.id">
                  <div class="doc-meta-col min-w-0">
                    <button type="button" class="link-btn truncate" (click)="togglePreview(doc)">
                      {{ doc.fileName }}
                    </button>
                    <div class="doc-submeta muted small num">
                      <span>{{ doc.createdAt | clinicalDate: 'date' }} · {{ doc.sizeBytes | fileSize }}</span>
                      @if (testNameFor(doc.appointmentTestId); as tName) {
                        <span class="test-pill">{{ 'apptDetail.testTag' | t: { name: tName } }}</span>
                      }
                    </div>
                  </div>
                  <div class="actions-group">
                    <button
                      type="button"
                      class="btn btn-sm"
                      [class.btn-primary]="previewDoc()?.id === doc.id"
                      [attr.aria-pressed]="previewDoc()?.id === doc.id"
                      (click)="togglePreview(doc)">
                      {{ (previewDoc()?.id === doc.id ? 'common.previewing' : 'common.preview') | t }}
                    </button>
                    <button type="button" class="btn btn-sm" (click)="downloadDoc(doc)">
                      {{ 'common.download' | t }}
                    </button>
                    @if (auth.hasRole('Doctor')) {
                      <button type="button" class="btn btn-sm btn-danger" (click)="deleteDoc(doc)">
                        {{ 'common.delete' | t }}
                      </button>
                    }
                  </div>
                </li>
              }
            </ul>
          } @else {
            <p class="muted small">{{ 'apptDetail.noDocuments' | t }}</p>
          }

          <div class="inline-subform">
            <h3>{{ 'fileDetail.uploadHeading' | t }}</h3>
            @if (patientFiles().length) {
              <div class="field chart-select">
                <label for="ad-patient-file">{{ 'apptDetail.patientChartLabel' | t }}</label>
                <select
                  id="ad-patient-file"
                  name="selectedPatientFileId"
                  [ngModel]="selectedPatientFileId()"
                  (ngModelChange)="selectedPatientFileId.set($event)">
                  @for (pf of patientFiles(); track pf.id) {
                    <option [value]="pf.id">{{ pf.title }}</option>
                  }
                </select>
              </div>
            } @else {
              <p class="field-hint">
                {{ 'apptDetail.autoChartHint' | t: { title: ('apptDetail.defaultChartTitle' | t) } }}
              </p>
            }

            <div class="upload-bar">
              <div class="field upload-field">
                <label for="ad-file-upload">{{ 'fileDetail.chooseDoc' | t }}</label>
                <input
                  #fileInput
                  id="ad-file-upload"
                  type="file"
                  (change)="onFileSelected($event)"
                  accept=".pdf,.doc,.docx,.png,.jpg,.jpeg" />
              </div>
              <button
                type="button"
                class="btn btn-primary btn-sm"
                [disabled]="!selectedFile() || uploadingDoc()"
                (click)="uploadDoc(a)">
                {{ (uploadingDoc() ? 'fileDetail.uploading' : 'fileDetail.uploadHeading') | t }}
              </button>
            </div>
            <p class="field-hint">{{ 'fileDetail.formatsHint' | t }}</p>
            @if (uploadError()) {
              <p class="alert-error" role="alert" aria-live="polite">{{ uploadError() }}</p>
            }
          </div>
        </section>

        <div #previewAnchor>
          <app-document-preview [document]="previewDoc()" (closed)="previewDoc.set(null)" />
        </div>

        <section class="surface surface-pad" aria-labelledby="rx-heading">
          <h2 id="rx-heading">{{ 'apptDetail.prescriptions' | t }}</h2>

          @for (rx of prescriptions(); track rx.id) {
            <article class="rx-block">
              <div class="row">
                <strong>{{ rx.title }}</strong>
                <span class="muted small num">
                  {{ rx.items.length === 1 ? ('apptDetail.medSingle' | t) : ('apptDetail.medMany' | t: { count: rx.items.length }) }}
                </span>
              </div>
              @if (rx.instructions) {
                <p class="muted small">{{ rx.instructions }}</p>
              }
              <ul class="med-list">
                @for (i of rx.items; track i.id) {
                  <li>
                    <strong>{{ i.medication }}</strong>
                    @if (i.dosage) { · {{ i.dosage }} }
                    @if (i.frequency) { · {{ i.frequency }} }
                    @if (i.duration) { · {{ i.duration }} }
                  </li>
                }
              </ul>
            </article>
          } @empty {
            <p class="muted small">{{ 'apptDetail.noPrescriptions' | t }}</p>
          }

          @if (auth.hasRole('Doctor')) {
            <form [formGroup]="rxForm" (ngSubmit)="addPrescription(a)" class="inline-subform" novalidate>
              <h3>{{ 'apptDetail.addRx' | t }}</h3>
              <div class="form-grid">
                <div class="field">
                  <label for="rx-title">{{ 'apptDetail.rxTitle' | t }}</label>
                  <input
                    id="rx-title"
                    formControlName="title"
                    [placeholder]="'apptDetail.rxTitlePlaceholder' | t"
                    [attr.aria-invalid]="rxInvalid('title') ? 'true' : null" />
                  @if (rxInvalid('title')) {
                    <span class="field-error" role="alert">{{ 'apptDetail.rxTitleRequired' | t }}</span>
                  }
                </div>
                <div class="field">
                  <label for="rx-instructions">{{ 'apptDetail.rxInstructions' | t }}</label>
                  <input id="rx-instructions" formControlName="instructions" [placeholder]="'apptDetail.rxInstructionsPlaceholder' | t" />
                </div>
              </div>
              <div class="form-grid-3">
                <div class="field">
                  <label for="rx-med">{{ 'apptDetail.rxMedication' | t }}</label>
                  <input
                    id="rx-med"
                    formControlName="medication"
                    [placeholder]="'apptDetail.rxMedicationPlaceholder' | t"
                    [attr.aria-invalid]="rxInvalid('medication') ? 'true' : null" />
                  @if (rxInvalid('medication')) {
                    <span class="field-error" role="alert">{{ 'apptDetail.rxMedicationRequired' | t }}</span>
                  }
                </div>
                <div class="field">
                  <label for="rx-dosage">{{ 'apptDetail.rxDosage' | t }}</label>
                  <input id="rx-dosage" formControlName="dosage" [placeholder]="'apptDetail.rxDosagePlaceholder' | t" />
                </div>
                <div class="field">
                  <label for="rx-freq">{{ 'apptDetail.rxFrequency' | t }}</label>
                  <input id="rx-freq" formControlName="frequency" [placeholder]="'apptDetail.rxFrequencyPlaceholder' | t" />
                </div>
              </div>
              <div class="row">
                <span class="spacer"></span>
                <button type="submit" class="btn btn-primary btn-sm" [disabled]="savingRx()">
                  {{ (savingRx() ? 'apptDetail.addingRx' : 'apptDetail.addRx') | t }}
                </button>
              </div>
            </form>
          }
        </section>
      } @else if (!error()) {
        <div class="surface surface-pad">
          <p class="muted">{{ 'apptDetail.loading' | t }}</p>
        </div>
      }
    </main>
  `,
  styles: `
    .page-detail {
      max-width: 56rem;
    }

    .patient-sub-link {
      font-weight: 600;
      text-decoration: none;
    }

    .patient-sub-link:hover {
      text-decoration: underline;
    }

    .detail-dl {
      display: grid;
      grid-template-columns: 9rem minmax(0, 1fr);
      gap: 0.45rem 1rem;
      margin: 0;
      font-size: 0.9rem;
    }

    .detail-dl dt {
      font-weight: 600;
      color: var(--ink-muted);
    }

    .detail-dl dd {
      margin: 0;
      color: var(--ink-primary);
    }

    .action-bar {
      padding-top: 0.85rem;
      border-top: 1px solid var(--border-subtle);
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

    .clean-list {
      list-style: none;
      margin: 0;
      padding: 0;
      display: grid;
      gap: 0.5rem;
    }

    .test-card {
      display: grid;
      gap: 0.55rem;
      padding: 0.65rem 0.8rem;
      border-radius: var(--radius-md);
      background: var(--bg-toolbar);
      border: 1px solid var(--border-subtle);
      font-size: 0.875rem;
    }

    .test-card-top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 0.75rem;
      flex-wrap: wrap;
    }

    .test-docs-list {
      list-style: none;
      margin: 0;
      padding: 0.45rem 0 0 1.65rem;
      border-top: 1px dashed var(--border-subtle);
      display: grid;
      gap: 0.35rem;
    }

    .test-doc-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 0.65rem;
      padding: 0.4rem 0.6rem;
      border-radius: var(--radius-sm);
      background: var(--bg-surface);
      border: 1px solid var(--border-subtle);
      flex-wrap: wrap;
    }

    .list-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 0.75rem;
      padding: 0.6rem 0.75rem;
      border-radius: var(--radius-md);
      background: var(--bg-toolbar);
      border: 1px solid var(--border-subtle);
      font-size: 0.875rem;
      flex-wrap: wrap;
    }

    .list-row.row-active,
    .test-doc-row.row-active {
      border-color: var(--brand-border);
      background: var(--brand-tint);
    }

    .test-check-label {
      display: inline-flex;
      align-items: center;
      gap: 0.6rem;
      cursor: pointer;
      flex: 1;
      min-width: 12rem;
    }

    .test-checkbox {
      width: 1rem;
      height: 1rem;
      accent-color: var(--brand-primary);
      cursor: pointer;
      flex-shrink: 0;
    }

    .test-done {
      text-decoration: line-through;
      color: var(--ink-muted);
    }

    .catalog-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 0.45rem;
      max-height: 12rem;
      overflow-y: auto;
    }

    .catalog-option {
      display: flex;
      align-items: center;
      gap: 0.5rem;
      padding: 0.45rem 0.65rem;
      border-radius: var(--radius-md);
      border: 1px solid var(--border-subtle);
      background: var(--bg-toolbar);
      cursor: pointer;
    }

    .catalog-option.selected {
      border-color: var(--brand-ink);
      background: var(--brand-tint);
    }

    .cat-pill {
      display: inline-flex;
      margin-left: 0.4rem;
      padding: 0.05rem 0.4rem;
      border-radius: 999px;
      background: var(--bg-surface);
      border: 1px solid var(--border-subtle);
      color: var(--ink-muted);
      font-size: 0.7rem;
      font-weight: 500;
    }

    .custom-test-form {
      display: grid;
      gap: 0.65rem;
      padding-top: 0.5rem;
      border-top: 1px solid var(--border-subtle);
    }

    .doc-meta-col {
      display: grid;
      gap: 0.15rem;
      flex: 1;
      min-width: 12rem;
    }

    .doc-submeta {
      display: flex;
      align-items: center;
      gap: 0.45rem;
      flex-wrap: wrap;
    }

    .test-pill {
      display: inline-flex;
      align-items: center;
      padding: 0.08rem 0.45rem;
      border-radius: 999px;
      border: 1px solid var(--brand-border);
      background: var(--brand-tint-soft);
      color: var(--brand-ink);
      font-size: 0.72rem;
      font-weight: 600;
    }

    .link-btn {
      background: none;
      border: 0;
      padding: 0;
      color: var(--brand-ink);
      font: inherit;
      font-weight: 600;
      text-decoration: underline;
      cursor: pointer;
      text-align: left;
    }

    .link-btn:hover {
      color: var(--brand-ink-hover);
    }

    .chart-select {
      max-width: 22rem;
    }

    .upload-bar {
      display: flex;
      align-items: flex-end;
      gap: 0.75rem;
      flex-wrap: wrap;
    }

    .upload-field {
      flex: 1;
      min-width: 14rem;
    }

    input[type='file'] {
      font: inherit;
      font-size: 0.875rem;
      padding: 0.4rem 0.5rem;
      border: 1px dashed var(--border-strong);
      border-radius: var(--radius-md);
      background: var(--bg-toolbar);
    }

    .rx-block {
      padding-bottom: 0.85rem;
      border-bottom: 1px solid var(--border-subtle);
      display: grid;
      gap: 0.35rem;
    }

    .med-list {
      margin: 0.2rem 0 0;
      padding-left: 1.2rem;
      font-size: 0.875rem;
      color: var(--ink-secondary);
    }

    .inline-subform {
      padding-top: 0.85rem;
      border-top: 1px dashed var(--border-strong);
      display: grid;
      gap: 0.75rem;
    }

    @media (max-width: 640px) {
      .catalog-grid,
      .detail-dl {
        grid-template-columns: 1fr;
      }

      .detail-dl {
        gap: 0.2rem;
      }

      .detail-dl dd {
        margin-bottom: 0.5rem;
      }
    }
  `,
})
export class AppointmentDetail implements OnInit, HasUnsavedChanges {
  readonly auth = inject(AuthService);
  private readonly route = inject(ActivatedRoute);
  private readonly appointments = inject(AppointmentsService);
  private readonly clinicTestsSvc = inject(ClinicTestsService);
  private readonly patientsSvc = inject(PatientsService);
  private readonly files = inject(FilesService);
  private readonly fb = inject(FormBuilder);
  private readonly dialog = inject(DialogService);
  private readonly toast = inject(ToastService);
  private readonly i18n = inject(I18nService);
  private readonly hostEl = inject<ElementRef<HTMLElement>>(ElementRef);

  private readonly fileInput = viewChild<ElementRef<HTMLInputElement>>('fileInput');
  private readonly testFileInput = viewChild<ElementRef<HTMLInputElement>>('testFileInput');
  private readonly previewAnchor = viewChild<ElementRef<HTMLElement>>('previewAnchor');

  appt = signal<Appointment | null>(null);
  patient = signal<Patient | null>(null);
  clinicTests = signal<ClinicTest[]>([]);
  prescriptions = signal<Prescription[]>([]);
  appointmentDocs = signal<DocumentMeta[]>([]);
  patientFiles = signal<PatientFile[]>([]);
  previewDoc = signal<DocumentMeta | null>(null);

  notesDraft = signal('');
  savedNotes = signal('');
  savingNotes = signal(false);
  readonly notesDirty = computed(() => this.notesDraft() !== this.savedNotes());

  pickedCatalogIds = signal<Set<string>>(new Set());
  addingCatalogTests = signal(false);
  addingTest = signal(false);
  togglingTestId = signal<string | null>(null);
  uploadingTestId = signal<string | null>(null);
  testUploadError = signal('');
  private pendingTestForUpload: AppointmentTest | null = null;

  selectedPatientFileId = signal('');
  selectedFile = signal<File | null>(null);
  uploadingDoc = signal(false);
  uploadError = signal('');

  savingRx = signal(false);
  error = signal('');

  readonly availableCatalogTests = computed(() => {
    const existingNames = new Set(
      (this.appt()?.tests ?? []).map((t) => t.testName.trim().toLowerCase()),
    );
    return this.clinicTests().filter((ct) => !existingNames.has(ct.name.trim().toLowerCase()));
  });

  testForm = this.fb.nonNullable.group({
    testName: ['', [Validators.required, Validators.maxLength(200)]],
    notes: ['', [Validators.maxLength(2000)]],
  });

  rxForm = this.fb.nonNullable.group({
    title: ['', [Validators.required, Validators.maxLength(200)]],
    instructions: [''],
    medication: ['', [Validators.required, Validators.maxLength(200)]],
    dosage: [''],
    frequency: [''],
  });

  private id = '';

  ngOnInit(): void {
    this.id = this.route.snapshot.paramMap.get('id') ?? '';
    this.clinicTestsSvc.list(false).subscribe({
      next: (list) => this.clinicTests.set(list),
      error: () => {
        /* Non-blocking */
      },
    });
    this.load();
  }

  hasUnsavedChanges(): boolean {
    return this.auth.hasRole('Doctor') && this.notesDirty();
  }

  onBeforeUnload(event: BeforeUnloadEvent): void {
    if (this.hasUnsavedChanges()) {
      event.preventDefault();
    }
  }

  testNameInvalid(): boolean {
    const c = this.testForm.controls.testName;
    return c.invalid && c.touched;
  }

  rxInvalid(controlName: 'title' | 'medication'): boolean {
    const c = this.rxForm.controls[controlName];
    return c.invalid && c.touched;
  }

  docsForTest(testId: string): DocumentMeta[] {
    return this.appointmentDocs().filter((d) => d.appointmentTestId === testId);
  }

  testNameFor(testId: string | null | undefined): string | null {
    if (!testId) return null;
    return this.appt()?.tests.find((t) => t.id === testId)?.testName ?? null;
  }

  load(): void {
    this.error.set('');
    this.appointments.get(this.id).subscribe({
      next: (a) => {
        this.appt.set(a);
        const notes = a.notes ?? '';
        this.savedNotes.set(notes);
        this.notesDraft.set(notes);

        this.patientsSvc.get(a.patientId).subscribe({
          next: (p) => this.patient.set(p),
          error: () => {
            /* Non-blocking */
          },
        });

        this.loadPatientFiles(a.patientId);
        this.loadAppointmentDocs();

        this.appointments.listPrescriptions(this.id).subscribe({
          next: (rx) => this.prescriptions.set(rx),
          error: () => this.toast.error(this.i18n.t('apptDetail.rxLoadError')),
        });
      },
      error: () => this.error.set(this.i18n.t('apptDetail.loadError')),
    });
  }

  private loadPatientFiles(patientId: string): void {
    this.files.listFiles({ patientId, pageSize: 50 }).subscribe({
      next: (r) => {
        this.patientFiles.set(r.items);
        if (r.items.length && !r.items.some((f) => f.id === this.selectedPatientFileId())) {
          this.selectedPatientFileId.set(r.items[0].id);
        }
      },
      error: () => {
        /* Non-blocking */
      },
    });
  }

  private loadAppointmentDocs(): void {
    this.files.listDocumentsByAppointment(this.id).subscribe({
      next: (r) => this.appointmentDocs.set(r.items),
      error: () => this.toast.error(this.i18n.t('apptDetail.docsLoadError')),
    });
  }

  resetNotes(): void {
    this.notesDraft.set(this.savedNotes());
  }

  saveNotes(a: Appointment): void {
    this.savingNotes.set(true);
    const trimmed = this.notesDraft().trim();
    this.appointments.updateNotes(a.id, trimmed || null).subscribe({
      next: (updated) => {
        this.savingNotes.set(false);
        this.appt.set(updated);
        const nextNotes = updated.notes ?? '';
        this.savedNotes.set(nextNotes);
        this.notesDraft.set(nextNotes);
        this.toast.success(this.i18n.t('apptDetail.notesSavedToast'));
      },
      error: (err) => {
        this.savingNotes.set(false);
        this.toast.error(err?.error?.detail ?? this.i18n.t('apptDetail.notesSaveError'));
      },
    });
  }

  toggleCatalogPick(id: string): void {
    this.pickedCatalogIds.update((curr) => {
      const next = new Set(curr);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  }

  addPickedCatalogTests(a: Appointment): void {
    const ids = this.pickedCatalogIds();
    const chosen = this.availableCatalogTests().filter((ct) => ids.has(ct.id));
    if (!chosen.length) return;

    this.addingCatalogTests.set(true);
    forkJoin(
      chosen.map((ct) =>
        this.appointments.addTest(a.id, {
          testName: ct.name,
          notes: ct.defaultNotes ?? null,
        }),
      ),
    ).subscribe({
      next: (createdList) => {
        this.addingCatalogTests.set(false);
        this.pickedCatalogIds.set(new Set());
        this.appt.update((curr) => (curr ? { ...curr, tests: [...curr.tests, ...createdList] } : curr));
        this.toast.success(this.i18n.t('apptDetail.testAddedToast'));
      },
      error: (err) => {
        this.addingCatalogTests.set(false);
        this.toast.error(err?.error?.detail ?? this.i18n.t('apptDetail.testAddError'));
      },
    });
  }

  addTest(a: Appointment): void {
    if (this.testForm.invalid) {
      this.testForm.markAllAsTouched();
      const el = this.hostEl.nativeElement.querySelector<HTMLElement>('#ad-test-name');
      el?.focus();
      return;
    }

    const v = this.testForm.getRawValue();
    this.addingTest.set(true);
    this.appointments
      .addTest(a.id, {
        testName: v.testName.trim(),
        notes: v.notes.trim() || null,
      })
      .subscribe({
        next: (created) => {
          this.addingTest.set(false);
          this.testForm.reset();
          this.appt.update((curr) => (curr ? { ...curr, tests: [...curr.tests, created] } : curr));
          this.toast.success(this.i18n.t('apptDetail.testAddedToast'));
        },
        error: (err) => {
          this.addingTest.set(false);
          this.toast.error(err?.error?.detail ?? this.i18n.t('apptDetail.testAddError'));
        },
      });
  }

  toggleTest(a: Appointment, t: AppointmentTest): void {
    this.togglingTestId.set(t.id);
    this.appointments
      .updateTest(a.id, t.id, {
        testName: t.testName,
        notes: t.notes ?? null,
        isCompleted: !t.isCompleted,
      })
      .subscribe({
        next: (updated) => {
          this.togglingTestId.set(null);
          this.appt.update((curr) =>
            curr ? { ...curr, tests: curr.tests.map((x) => (x.id === updated.id ? updated : x)) } : curr,
          );
          this.toast.success(this.i18n.t('apptDetail.testUpdatedToast'));
        },
        error: (err) => {
          this.togglingTestId.set(null);
          this.toast.error(err?.error?.detail ?? this.i18n.t('apptDetail.testUpdateError'));
        },
      });
  }

  async removeTest(a: Appointment, t: AppointmentTest): Promise<void> {
    const confirmed = await this.dialog.confirm({
      title: this.i18n.t('apptDetail.testDeleteTitle'),
      message: this.i18n.t('apptDetail.testDeleteMsg', { name: t.testName }),
      confirmLabel: this.i18n.t('apptDetail.testDeleteConfirm'),
      cancelLabel: this.i18n.t('apptDetail.testDeleteCancel'),
      tone: 'danger',
    });
    if (!confirmed) return;

    this.appointments.deleteTest(a.id, t.id).subscribe({
      next: () => {
        this.appt.update((curr) =>
          curr ? { ...curr, tests: curr.tests.filter((x) => x.id !== t.id) } : curr,
        );
        this.toast.success(this.i18n.t('apptDetail.testDeletedToast', { name: t.testName }));
      },
      error: (err) => this.toast.error(err?.error?.detail ?? this.i18n.t('apptDetail.testDeleteError')),
    });
  }

  triggerTestUpload(t: AppointmentTest): void {
    this.testUploadError.set('');
    this.pendingTestForUpload = t;
    const input = this.testFileInput()?.nativeElement;
    if (input) {
      input.value = '';
      input.click();
    }
  }

  onTestFileChosen(event: Event, a: Appointment): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0] ?? null;
    const test = this.pendingTestForUpload;
    this.pendingTestForUpload = null;
    input.value = '';

    if (!file || !test) return;

    if (!ALLOWED_FILE_TYPES.includes(file.type)) {
      this.testUploadError.set(this.i18n.t('fileDetail.unsupportedType'));
      return;
    }

    this.testUploadError.set('');
    this.uploadingTestId.set(test.id);

    this.uploadToAppointment(a, file, test.id).subscribe({
      next: (uploaded) => {
        this.uploadingTestId.set(null);
        this.appointmentDocs.update((curr) => [uploaded, ...curr]);
        this.previewDoc.set(uploaded);
        this.toast.success(this.i18n.t('fileDetail.uploadedToast', { name: file.name }));
        queueMicrotask(() => {
          this.previewAnchor()?.nativeElement.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        });
      },
      error: (e) => {
        this.uploadingTestId.set(null);
        this.testUploadError.set(
          e?.error?.detail ?? e?.error?.errors?.[0]?.message ?? this.i18n.t('fileDetail.uploadError'),
        );
      },
    });
  }

  onFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0] ?? null;
    this.uploadError.set('');
    if (file && !ALLOWED_FILE_TYPES.includes(file.type)) {
      this.uploadError.set(this.i18n.t('fileDetail.unsupportedType'));
      this.selectedFile.set(null);
      input.value = '';
      return;
    }
    this.selectedFile.set(file);
  }

  uploadDoc(a: Appointment): void {
    const file = this.selectedFile();
    if (!file) return;

    this.uploadingDoc.set(true);
    this.uploadError.set('');

    this.uploadToAppointment(a, file).subscribe({
      next: (uploaded) => {
        this.uploadingDoc.set(false);
        this.selectedFile.set(null);
        const el = this.fileInput()?.nativeElement;
        if (el) el.value = '';
        this.appointmentDocs.update((curr) => [uploaded, ...curr]);
        this.previewDoc.set(uploaded);
        this.toast.success(this.i18n.t('fileDetail.uploadedToast', { name: file.name }));
      },
      error: (e) => {
        this.uploadingDoc.set(false);
        this.uploadError.set(
          e?.error?.detail ?? e?.error?.errors?.[0]?.message ?? this.i18n.t('fileDetail.uploadError'),
        );
      },
    });
  }

  private uploadToAppointment(a: Appointment, file: File, appointmentTestId?: string) {
    const targetFileId = this.selectedPatientFileId();
    return targetFileId
      ? this.files.uploadDocument(targetFileId, file, a.id, appointmentTestId)
      : this.files
          .createFile({
            patientId: a.patientId,
            title: this.i18n.t('apptDetail.defaultChartTitle'),
            description: null,
          })
          .pipe(
            switchMap((createdFile) => {
              this.patientFiles.update((curr) => [createdFile, ...curr]);
              this.selectedPatientFileId.set(createdFile.id);
              return this.files.uploadDocument(createdFile.id, file, a.id, appointmentTestId);
            }),
          );
  }

  togglePreview(doc: DocumentMeta): void {
    const opening = this.previewDoc()?.id !== doc.id;
    this.previewDoc.set(opening ? doc : null);
    if (opening) {
      queueMicrotask(() => {
        this.previewAnchor()?.nativeElement.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      });
    }
  }

  downloadDoc(d: DocumentMeta): void {
    this.files.downloadDocument(d.id).subscribe({
      next: (res) => {
        const blob = res.body;
        if (!blob) return;
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = d.fileName;
        a.click();
        URL.revokeObjectURL(url);
      },
      error: (err) =>
        this.toast.error(
          err?.status === 404
            ? this.i18n.t('fileDetail.notFoundStorage', { name: d.fileName })
            : this.i18n.t('fileDetail.downloadError', { name: d.fileName }),
        ),
    });
  }

  async deleteDoc(d: DocumentMeta): Promise<void> {
    const confirmed = await this.dialog.confirm({
      title: this.i18n.t('fileDetail.deleteTitle'),
      message: this.i18n.t('fileDetail.deleteMsg', { name: d.fileName }),
      confirmLabel: this.i18n.t('fileDetail.deleteConfirm'),
      cancelLabel: this.i18n.t('fileDetail.deleteCancel'),
      tone: 'danger',
    });
    if (!confirmed) return;

    this.files.deleteDocument(d.id).subscribe({
      next: () => {
        if (this.previewDoc()?.id === d.id) {
          this.previewDoc.set(null);
        }
        this.appointmentDocs.update((curr) => curr.filter((x) => x.id !== d.id));
        this.toast.success(this.i18n.t('fileDetail.deletedToast', { name: d.fileName }));
      },
      error: () => this.toast.error(this.i18n.t('fileDetail.deleteError')),
    });
  }

  async reschedule(a: Appointment): Promise<void> {
    const result = await this.dialog.promptSchedule({
      title: this.i18n.t('apptDetail.rescheduleTitle'),
      message: this.i18n.t('apptDetail.rescheduleMsg'),
      initialIso: a.scheduledAt,
      initialDuration: a.durationMinutes,
      confirmLabel: this.i18n.t('apptDetail.reschedule'),
    });
    if (!result) return;

    this.appointments.reschedule(a.id, result.scheduledAtIso).subscribe({
      next: () => {
        this.toast.success(this.i18n.t('apptDetail.rescheduledToast'));
        this.load();
      },
      error: (err) => this.toast.error(err?.error?.detail ?? this.i18n.t('apptDetail.rescheduleError')),
    });
  }

  async cancel(a: Appointment): Promise<void> {
    const reason = await this.dialog.promptText({
      title: this.i18n.t('appts.cancelTitle'),
      message: this.i18n.t('apptDetail.cancelDetailMsg'),
      label: this.i18n.t('appts.cancelReasonLabel'),
      placeholder: this.i18n.t('appts.cancelReasonPlaceholder'),
      confirmLabel: this.i18n.t('appts.cancelConfirm'),
      cancelLabel: this.i18n.t('appts.cancelKeep'),
      tone: 'danger',
    });
    if (reason === null) return;

    this.appointments.cancel(a.id, reason || undefined).subscribe({
      next: () => {
        this.toast.success(this.i18n.t('appts.canceledToast'));
        this.load();
      },
      error: (err) => this.toast.error(err?.error?.detail ?? this.i18n.t('appts.cancelError')),
    });
  }

  async complete(a: Appointment): Promise<void> {
    const confirmed = await this.dialog.confirm({
      title: this.i18n.t('appts.completeTitle'),
      message: this.i18n.t('apptDetail.completeDetailMsg'),
      confirmLabel: this.i18n.t('appts.completeConfirm'),
      cancelLabel: this.i18n.t('appts.completeCancel'),
    });
    if (!confirmed) return;

    this.appointments.complete(a.id).subscribe({
      next: () => {
        this.toast.success(this.i18n.t('appts.completedToast'));
        this.load();
      },
      error: (err) => this.toast.error(err?.error?.detail ?? this.i18n.t('appts.completeError')),
    });
  }

  async scheduleNext(a: Appointment): Promise<void> {
    const result = await this.dialog.promptSchedule({
      title: this.i18n.t('apptDetail.followUpTitle'),
      message: this.i18n.t('apptDetail.followUpMsg'),
      initialDuration: a.durationMinutes,
      showDuration: true,
      confirmLabel: this.i18n.t('apptDetail.scheduleFollowUp'),
    });
    if (!result) return;

    this.appointments.scheduleNext(a.id, result.scheduledAtIso, result.durationMinutes).subscribe({
      next: () => {
        this.toast.success(this.i18n.t('apptDetail.followUpToast'));
        this.load();
      },
      error: (err) => this.toast.error(err?.error?.detail ?? this.i18n.t('apptDetail.followUpError')),
    });
  }

  addPrescription(a: Appointment): void {
    if (this.rxForm.invalid) {
      this.rxForm.markAllAsTouched();
      const firstInvalid = this.hostEl.nativeElement.querySelector<HTMLElement>(
        '.inline-subform input.ng-invalid',
      );
      firstInvalid?.focus();
      return;
    }

    const v = this.rxForm.getRawValue();
    this.savingRx.set(true);
    this.appointments
      .addPrescription(a.id, {
        title: v.title.trim(),
        instructions: v.instructions.trim() || null,
        items: [
          {
            medication: v.medication.trim(),
            dosage: v.dosage.trim() || null,
            frequency: v.frequency.trim() || null,
            duration: null,
          },
        ],
      })
      .subscribe({
        next: () => {
          this.savingRx.set(false);
          this.rxForm.reset();
          this.toast.success(this.i18n.t('apptDetail.rxAddedToast'));
          this.load();
        },
        error: (err) => {
          this.savingRx.set(false);
          this.toast.error(err?.error?.detail ?? this.i18n.t('apptDetail.rxAddError'));
        },
      });
  }
}
