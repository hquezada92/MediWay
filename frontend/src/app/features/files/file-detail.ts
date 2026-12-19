import { Component, ElementRef, OnInit, inject, signal, viewChild } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { DocumentMeta, PatientFile } from '../../core/api/api.models';
import { FilesService } from '../../core/api/files.service';
import { AuthService } from '../../core/auth/auth.service';
import { I18nService } from '../../core/i18n/i18n.service';
import { ClinicalDatePipe, FileSizePipe } from '../../shared/pipes/clinical-format.pipe';
import { TranslatePipe } from '../../shared/pipes/translate.pipe';
import { DialogService } from '../../shared/ui/dialog.service';
import { DocumentPreview } from '../../shared/ui/document-preview';
import { ToastService } from '../../shared/ui/toast.service';

const ALLOWED = [
  'application/pdf',
  'application/msword',
  'image/png',
  'image/jpeg',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
];

@Component({
  selector: 'app-file-detail',
  standalone: true,
  imports: [RouterLink, ClinicalDatePipe, FileSizePipe, TranslatePipe, DocumentPreview],
  template: `
    <main class="page">
      <div class="page-header">
        <div class="page-heading">
          <h1>{{ file()?.title ?? ('fileDetail.fallbackTitle' | t) }}</h1>
          @if (file(); as f) {
            <p class="page-subtitle">{{ f.description || ('fileDetail.noDesc' | t) }}</p>
          }
        </div>
        <div class="page-actions">
          <a class="btn" routerLink="/files">{{ 'fileDetail.back' | t }}</a>
        </div>
      </div>

      @if (loadError()) {
        <p class="alert-error" role="alert" aria-live="polite">{{ loadError() }}</p>
      }

      @if (file()) {
        <section class="surface surface-pad" aria-labelledby="upload-heading">
          <h2 id="upload-heading">{{ 'fileDetail.uploadHeading' | t }}</h2>
          <div class="upload-bar">
            <div class="field upload-field">
              <label for="fd-upload">{{ 'fileDetail.chooseDoc' | t }}</label>
              <input
                #fileInput
                id="fd-upload"
                type="file"
                (change)="onFileSelected($event)"
                accept=".pdf,.doc,.docx,.png,.jpg,.jpeg" />
            </div>
            <button type="button" class="btn btn-primary" [disabled]="!selected() || uploading()" (click)="upload()">
              {{ (uploading() ? 'fileDetail.uploading' : 'fileDetail.uploadHeading') | t }}
            </button>
          </div>
          <p class="field-hint">{{ 'fileDetail.formatsHint' | t }}</p>
          @if (error()) {
            <p class="alert-error" role="alert" aria-live="polite">{{ error() }}</p>
          }
        </section>

        <section class="surface" aria-labelledby="docs-heading">
          <div class="section-head">
            <h2 id="docs-heading">{{ 'fileDetail.docsHeading' | t }}</h2>
            <span class="muted small num">
              {{ docs().length === 1 ? ('fileDetail.fileSingle' | t) : ('fileDetail.fileMany' | t: { count: docs().length }) }}
            </span>
          </div>

          @if (docs().length) {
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
                  @for (d of docs(); track d.id) {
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
                          @if (auth.hasRole('Doctor')) {
                            <button type="button" class="btn btn-sm btn-danger" (click)="remove(d)">{{ 'common.delete' | t }}</button>
                          }
                        </div>
                      </td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          } @else {
            <div class="empty-state">
              <p>{{ 'fileDetail.emptyDocs' | t }}</p>
            </div>
          }
        </section>

        <app-document-preview [document]="previewDoc()" (closed)="previewDoc.set(null)" />
      } @else if (!loadError()) {
        <div class="surface surface-pad">
          <p class="muted">{{ 'fileDetail.loading' | t }}</p>
        </div>
      }
    </main>
  `,
  styles: `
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

    .section-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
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
export class FileDetail implements OnInit {
  readonly auth = inject(AuthService);
  private readonly route = inject(ActivatedRoute);
  private readonly files = inject(FilesService);
  private readonly dialog = inject(DialogService);
  private readonly toast = inject(ToastService);
  private readonly i18n = inject(I18nService);

  private readonly fileInput = viewChild<ElementRef<HTMLInputElement>>('fileInput');

  file = signal<PatientFile | null>(null);
  docs = signal<DocumentMeta[]>([]);
  previewDoc = signal<DocumentMeta | null>(null);
  selected = signal<File | null>(null);
  uploading = signal(false);
  error = signal('');
  loadError = signal('');

  private id = '';

  ngOnInit(): void {
    this.id = this.route.snapshot.paramMap.get('id') ?? '';
    this.load();
  }

  togglePreview(d: DocumentMeta): void {
    this.previewDoc.set(this.previewDoc()?.id === d.id ? null : d);
  }

  load(): void {
    this.loadError.set('');
    this.files.getFile(this.id).subscribe({
      next: (f) => this.file.set(f),
      error: () => this.loadError.set(this.i18n.t('fileDetail.loadError')),
    });
    this.files.listDocuments(this.id).subscribe({
      next: (r) => this.docs.set(r.items),
      error: () => this.toast.error(this.i18n.t('files.docsLoadError')),
    });
  }

  onFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0] ?? null;
    this.error.set('');
    if (file && !ALLOWED.includes(file.type)) {
      this.error.set(this.i18n.t('fileDetail.unsupportedType'));
      this.selected.set(null);
      input.value = '';
      return;
    }
    this.selected.set(file);
  }

  upload(): void {
    const file = this.selected();
    if (!file) return;
    this.uploading.set(true);
    this.error.set('');
    this.files.uploadDocument(this.id, file).subscribe({
      next: (uploaded) => {
        this.uploading.set(false);
        this.selected.set(null);
        const el = this.fileInput()?.nativeElement;
        if (el) el.value = '';
        this.toast.success(this.i18n.t('fileDetail.uploadedToast', { name: file.name }));
        this.files.listDocuments(this.id).subscribe((r) => {
          this.docs.set(r.items);
          this.previewDoc.set(uploaded);
        });
      },
      error: (e) => {
        this.uploading.set(false);
        this.error.set(e?.error?.detail ?? e?.error?.errors?.[0]?.message ?? this.i18n.t('fileDetail.uploadError'));
      },
    });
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

  async remove(d: DocumentMeta): Promise<void> {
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
        this.toast.success(this.i18n.t('fileDetail.deletedToast', { name: d.fileName }));
        this.load();
      },
      error: () => this.toast.error(this.i18n.t('fileDetail.deleteError')),
    });
  }
}
