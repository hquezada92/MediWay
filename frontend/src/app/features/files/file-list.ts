import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { DocumentMeta, PagedResult, Patient, PatientFile } from '../../core/api/api.models';
import { FilesService } from '../../core/api/files.service';
import { PatientsService } from '../../core/api/patients.service';
import { I18nService } from '../../core/i18n/i18n.service';
import { ClinicalDatePipe, FileSizePipe } from '../../shared/pipes/clinical-format.pipe';
import { TranslatePipe } from '../../shared/pipes/translate.pipe';
import { DocumentPreview } from '../../shared/ui/document-preview';
import { ToastService } from '../../shared/ui/toast.service';

@Component({
  selector: 'app-file-list',
  standalone: true,
  imports: [FormsModule, RouterLink, ClinicalDatePipe, FileSizePipe, TranslatePipe, DocumentPreview],
  template: `
    <main class="page">
      <div class="page-header">
        <div class="page-heading">
          <h1>{{ 'files.title' | t }}</h1>
          <p class="page-subtitle">{{ 'files.subtitle' | t }}</p>
        </div>
        <div class="page-actions">
          <button
            type="button"
            class="btn btn-primary"
            [attr.aria-expanded]="showNew"
            (click)="toggleNew()">
            {{ (showNew ? 'common.closeForm' : 'files.new') | t }}
          </button>
        </div>
      </div>

      @if (showNew) {
        <form class="surface surface-pad" (ngSubmit)="create()" novalidate>
          <h2>{{ 'files.createHeading' | t }}</h2>
          <div class="form-grid">
            <div class="field">
              <label for="fl-new-patient">{{ 'common.patient' | t }}</label>
              <select id="fl-new-patient" [(ngModel)]="newPatientId" name="patient" required>
                <option value="">{{ 'common.selectPatient' | t }}</option>
                @for (p of patients(); track p.id) {
                  <option [value]="p.id">{{ p.lastName }}, {{ p.firstName }}</option>
                }
              </select>
            </div>
            <div class="field">
              <label for="fl-new-title">{{ 'files.col.title' | t }}</label>
              <input
                id="fl-new-title"
                [(ngModel)]="newTitle"
                name="title"
                required
                maxlength="200"
                [placeholder]="'files.titlePlaceholder' | t" />
            </div>
          </div>
          <div class="field">
            <label for="fl-new-desc">{{ 'files.descOptional' | t }}</label>
            <input
              id="fl-new-desc"
              [(ngModel)]="newDescription"
              name="description"
              maxlength="2000"
              [placeholder]="'files.descPlaceholder' | t" />
          </div>
          @if (formError()) {
            <p class="alert-error" role="alert" aria-live="polite">{{ formError() }}</p>
          }
          <div class="row">
            <button type="button" class="btn" (click)="showNew = false">{{ 'common.cancel' | t }}</button>
            <span class="spacer"></span>
            <button type="submit" class="btn btn-primary" [disabled]="creating()">
              {{ (creating() ? 'common.creating' : 'files.createBtn') | t }}
            </button>
          </div>
        </form>
      }

      @if (loadError()) {
        <p class="alert-error" role="alert" aria-live="polite">{{ loadError() }}</p>
      }

      <section class="surface" aria-label="Patient files list">
        <div class="toolbar">
          <div class="field filter-patient">
            <label for="fl-filter-patient">{{ 'common.patient' | t }}</label>
            <select id="fl-filter-patient" name="filterPatient" [(ngModel)]="patientId" (ngModelChange)="applyFilter()">
              <option value="">{{ 'common.allPatients' | t }}</option>
              @for (p of patients(); track p.id) {
                <option [value]="p.id">{{ p.lastName }}, {{ p.firstName }}</option>
              }
            </select>
          </div>
          @if (patientId) {
            <button type="button" class="btn btn-sm btn-ghost" (click)="clearFilter()">{{ 'files.clearFilter' | t }}</button>
          }
        </div>

        @if (loading()) {
          <div class="empty-state">
            <p>{{ 'files.loading' | t }}</p>
          </div>
        } @else if (result()?.items.length) {
          <div class="table-wrap">
            <table class="data-table">
              <thead>
                <tr>
                  <th>{{ 'files.col.title' | t }}</th>
                  <th>{{ 'common.patient' | t }}</th>
                  <th>{{ 'common.created' | t }}</th>
                  <th class="actions-cell"><span class="sr-only">{{ 'common.actions' | t }}</span></th>
                </tr>
              </thead>
              <tbody>
                @for (f of result()!.items; track f.id) {
                  <tr [class.row-active]="activeFile()?.id === f.id">
                    <td>
                      <a class="file-link" [routerLink]="['/files', f.id]">{{ f.title }}</a>
                    </td>
                    <td>{{ patientName(f.patientId) }}</td>
                    <td class="num muted">{{ f.createdAt | clinicalDate: 'date' }}</td>
                    <td class="actions-cell">
                      <div class="actions-group">
                        <button
                          type="button"
                          class="btn btn-sm"
                          [class.btn-primary]="activeFile()?.id === f.id"
                          [attr.aria-pressed]="activeFile()?.id === f.id"
                          (click)="selectFile(f)">
                          {{ (activeFile()?.id === f.id ? 'files.viewingDocs' : 'files.viewDocs') | t }}
                        </button>
                        <a class="btn btn-sm" [routerLink]="['/files', f.id]">{{ 'common.open' | t }}</a>
                      </div>
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
          <div class="pager">
            <span class="muted num">{{ 'common.pageOf' | t: { page: result()!.page, totalPages: result()!.totalPages } }}</span>
            <div class="row">
              <button type="button" class="btn btn-sm" [disabled]="!result()!.hasPrevious" (click)="goto(result()!.page - 1)">
                {{ 'common.previous' | t }}
              </button>
              <button type="button" class="btn btn-sm" [disabled]="!result()!.hasNext" (click)="goto(result()!.page + 1)">
                {{ 'common.next' | t }}
              </button>
            </div>
          </div>
        } @else {
          <div class="empty-state">
            <p>{{ (patientId ? 'files.emptyPatient' : 'files.empty') | t }}</p>
            <button type="button" class="btn btn-sm btn-primary" (click)="openNewForSelected()">{{ 'files.new' | t }}</button>
          </div>
        }
      </section>

      @if (activeFile(); as file) {
        <section class="surface" aria-labelledby="inline-docs-heading">
          <div class="section-head">
            <div>
              <h2 id="inline-docs-heading">{{ 'files.docsInFile' | t: { title: file.title } }}</h2>
              <p class="muted small">{{ patientName(file.patientId) }}</p>
            </div>
            <div class="row">
              <a class="btn btn-sm" [routerLink]="['/files', file.id]">{{ 'files.manageUpload' | t }}</a>
              <button type="button" class="btn btn-sm btn-ghost" (click)="clearSelection()">{{ 'common.close' | t }}</button>
            </div>
          </div>

          @if (loadingDocs()) {
            <div class="empty-state">
              <p>{{ 'files.loadingDocs' | t }}</p>
            </div>
          } @else if (activeDocs().length) {
            <div class="table-wrap">
              <table class="data-table">
                <thead>
                  <tr>
                    <th>{{ 'files.col.fileName' | t }}</th>
                    <th>{{ 'files.col.type' | t }}</th>
                    <th class="num align-right">{{ 'files.col.size' | t }}</th>
                    <th>{{ 'files.col.uploaded' | t }}</th>
                    <th class="actions-cell"><span class="sr-only">{{ 'common.actions' | t }}</span></th>
                  </tr>
                </thead>
                <tbody>
                  @for (d of activeDocs(); track d.id) {
                    <tr [class.row-active]="previewDoc()?.id === d.id">
                      <td>
                        <button type="button" class="doc-name-btn" (click)="togglePreview(d)">
                          {{ d.fileName }}
                        </button>
                      </td>
                      <td class="muted small">{{ d.contentType }}</td>
                      <td class="num align-right">{{ d.sizeBytes | fileSize }}</td>
                      <td class="num muted">{{ d.createdAt | clinicalDate }}</td>
                      <td class="actions-cell">
                        <div class="actions-group">
                          <button
                            type="button"
                            class="btn btn-sm"
                            [class.btn-primary]="previewDoc()?.id === d.id"
                            [attr.aria-pressed]="previewDoc()?.id === d.id"
                            (click)="togglePreview(d)">
                            {{ (previewDoc()?.id === d.id ? 'common.previewing' : 'common.preview') | t }}
                          </button>
                          <button type="button" class="btn btn-sm" (click)="download(d)">{{ 'common.download' | t }}</button>
                        </div>
                      </td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          } @else {
            <div class="empty-state">
              <p>{{ 'files.emptyDocs' | t }}</p>
              <a class="btn btn-sm btn-primary" [routerLink]="['/files', file.id]">{{ 'files.uploadDoc' | t }}</a>
            </div>
          }
        </section>

        <app-document-preview [document]="previewDoc()" (closed)="previewDoc.set(null)" />
      }
    </main>
  `,
  styles: `
    .filter-patient {
      width: min(16rem, 100%);
    }

    .file-link {
      font-weight: 600;
      text-decoration: none;
    }

    .file-link:hover {
      text-decoration: underline;
    }

    .section-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 0.75rem;
      flex-wrap: wrap;
      padding: 0.9rem 1.25rem;
      background: var(--bg-toolbar);
      border-bottom: 1px solid var(--border-subtle);
    }

    .doc-name-btn {
      background: none;
      border: 0;
      padding: 0;
      color: var(--brand-ink);
      font: inherit;
      font-weight: 600;
      cursor: pointer;
      text-align: left;
    }

    .doc-name-btn:hover {
      color: var(--brand-ink-hover);
      text-decoration: underline;
    }

    tr.row-active td {
      background: var(--brand-tint);
    }
  `,
})
export class FileList implements OnInit {
  private readonly files = inject(FilesService);
  private readonly patientsSvc = inject(PatientsService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);
  private readonly i18n = inject(I18nService);

  patients = signal<Patient[]>([]);
  result = signal<PagedResult<PatientFile> | null>(null);
  loading = signal(false);
  creating = signal(false);
  formError = signal('');
  loadError = signal('');

  activeFile = signal<PatientFile | null>(null);
  activeDocs = signal<DocumentMeta[]>([]);
  loadingDocs = signal(false);
  previewDoc = signal<DocumentMeta | null>(null);

  patientId = '';
  page = 1;
  showNew = false;
  newPatientId = '';
  newTitle = '';
  newDescription = '';

  private patientMap = new Map<string, string>();

  ngOnInit(): void {
    const qp = this.route.snapshot.queryParamMap;
    this.patientId = qp.get('patientId') ?? '';
    this.page = Math.max(1, Number(qp.get('page')) || 1);

    this.patientsSvc.list({ pageSize: 100 }).subscribe((r) => {
      this.patients.set(r.items);
      this.patientMap = new Map(r.items.map((p) => [p.id, `${p.lastName}, ${p.firstName}`]));
    });
    this.reload(this.page);
  }

  toggleNew(): void {
    this.showNew = !this.showNew;
    this.formError.set('');
    if (this.showNew && !this.newPatientId && this.patientId) {
      this.newPatientId = this.patientId;
    }
  }

  openNewForSelected(): void {
    this.showNew = true;
    this.formError.set('');
    if (this.patientId) this.newPatientId = this.patientId;
  }

  applyFilter(): void {
    this.page = 1;
    this.clearSelection();
    this.syncUrl();
    this.reload(1);
  }

  clearFilter(): void {
    this.patientId = '';
    this.page = 1;
    this.clearSelection();
    this.syncUrl();
    this.reload(1);
  }

  goto(page: number): void {
    this.page = page;
    this.syncUrl();
    this.reload(page);
  }

  patientName(id: string): string {
    return this.patientMap.get(id) ?? id.slice(0, 8);
  }

  selectFile(f: PatientFile): void {
    if (this.activeFile()?.id === f.id) {
      this.clearSelection();
      return;
    }
    this.activeFile.set(f);
    this.previewDoc.set(null);
    this.loadingDocs.set(true);
    this.files.listDocuments(f.id).subscribe({
      next: (r) => {
        this.activeDocs.set(r.items);
        this.loadingDocs.set(false);
      },
      error: () => {
        this.loadingDocs.set(false);
        this.toast.error(this.i18n.t('files.docsLoadError'));
      },
    });
  }

  clearSelection(): void {
    this.activeFile.set(null);
    this.activeDocs.set([]);
    this.previewDoc.set(null);
  }

  togglePreview(d: DocumentMeta): void {
    this.previewDoc.set(this.previewDoc()?.id === d.id ? null : d);
  }

  download(d: DocumentMeta): void {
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

  reload(page: number): void {
    this.loading.set(true);
    this.loadError.set('');
    this.files.listFiles({ patientId: this.patientId || undefined, page, pageSize: 10 }).subscribe({
      next: (r) => {
        this.result.set(r);
        this.loading.set(false);
        if (this.patientId && r.items.length === 1 && !this.activeFile()) {
          this.selectFile(r.items[0]);
        }
      },
      error: () => {
        this.loading.set(false);
        this.loadError.set(this.i18n.t('files.loadError'));
      },
    });
  }

  create(): void {
    this.formError.set('');
    if (!this.newPatientId) {
      this.formError.set(this.i18n.t('apptForm.patientRequired'));
      return;
    }
    if (!this.newTitle.trim()) {
      this.formError.set(this.i18n.t('files.titleRequired'));
      return;
    }

    this.creating.set(true);
    this.files
      .createFile({
        patientId: this.newPatientId,
        title: this.newTitle.trim(),
        description: this.newDescription.trim() || null,
      })
      .subscribe({
        next: () => {
          this.creating.set(false);
          this.showNew = false;
          this.newTitle = '';
          this.newDescription = '';
          this.toast.success(this.i18n.t('files.createdToast'));
          this.reload(1);
        },
        error: (e) => {
          this.creating.set(false);
          this.formError.set(e?.error?.detail ?? this.i18n.t('files.createError'));
        },
      });
  }

  private syncUrl(): void {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: {
        patientId: this.patientId || null,
        page: this.page > 1 ? this.page : null,
      },
      replaceUrl: true,
    });
  }
}
