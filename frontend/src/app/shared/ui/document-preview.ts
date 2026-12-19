import {
  Component,
  OnDestroy,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { Subscription } from 'rxjs';
import { FilesService } from '../../core/api/files.service';
import { I18nService } from '../../core/i18n/i18n.service';
import { FileSizePipe } from '../pipes/clinical-format.pipe';
import { TranslatePipe } from '../pipes/translate.pipe';

export interface PreviewableDocument {
  id: string;
  fileName: string;
  contentType: string;
  sizeBytes: number;
}

@Component({
  selector: 'app-document-preview',
  standalone: true,
  imports: [FileSizePipe, TranslatePipe],
  template: `
    @if (document(); as doc) {
      <section class="surface preview-panel" aria-labelledby="doc-preview-title">
        <div class="preview-head">
          <div class="preview-meta min-w-0">
            <h2 id="doc-preview-title" class="truncate">{{ doc.fileName }}</h2>
            <span class="muted small num">{{ doc.contentType }} · {{ doc.sizeBytes | fileSize }}</span>
          </div>
          <div class="preview-actions">
            @if (isImage() && rawObjectUrl()) {
              <button type="button" class="btn btn-sm" (click)="toggleZoom()">
                {{ (zoomed() ? 'docPreview.fitWidth' : 'docPreview.actualSize') | t }}
              </button>
            }
            @if (rawObjectUrl()) {
              <a
                class="btn btn-sm"
                [href]="rawObjectUrl()"
                target="_blank"
                rel="noopener noreferrer">
                {{ 'common.openInNewTab' | t }}
              </a>
            }
            <button type="button" class="btn btn-sm btn-primary" (click)="downloadCurrent(doc)">
              {{ 'common.download' | t }}
            </button>
            <button
              type="button"
              class="btn btn-sm btn-ghost"
              (click)="closed.emit()"
              [attr.aria-label]="'docPreview.closeAria' | t">
              {{ 'common.close' | t }}
            </button>
          </div>
        </div>

        <div class="preview-stage">
          @if (loading()) {
            <div class="preview-state">
              <p class="muted">{{ 'docPreview.loading' | t }}</p>
            </div>
          } @else if (error()) {
            <div class="preview-state">
              <p class="alert-error" role="alert">{{ error() }}</p>
              <button type="button" class="btn btn-sm" (click)="reload()">{{ 'common.retry' | t }}</button>
            </div>
          } @else if (isPdf() && safeResourceUrl()) {
            <iframe
              class="pdf-frame"
              [src]="safeResourceUrl()"
              [title]="doc.fileName"></iframe>
          } @else if (isImage() && rawObjectUrl()) {
            <div class="img-wrap" [class.zoomed]="zoomed()">
              <img [src]="rawObjectUrl()" [alt]="doc.fileName" />
            </div>
          } @else {
            <div class="preview-state">
              <p class="muted">{{ 'docPreview.unsupported' | t }}</p>
              <button type="button" class="btn btn-primary btn-sm" (click)="downloadCurrent(doc)">
                {{ 'docPreview.downloadFile' | t: { name: doc.fileName } }}
              </button>
            </div>
          }
        </div>
      </section>
    }
  `,
  styles: `
    .preview-panel {
      display: grid;
    }

    .preview-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 0.9rem;
      flex-wrap: wrap;
      padding: 0.85rem 1.25rem;
      background: var(--bg-toolbar);
      border-bottom: 1px solid var(--border-subtle);
    }

    .preview-meta {
      display: grid;
      gap: 0.12rem;
    }

    .preview-actions {
      display: flex;
      align-items: center;
      gap: 0.45rem;
      flex-wrap: wrap;
    }

    .preview-stage {
      background: var(--bg-subtle);
      min-height: 18rem;
      display: grid;
    }

    .preview-state {
      padding: 2.5rem 1.5rem;
      display: grid;
      justify-items: center;
      align-content: center;
      gap: 0.8rem;
      text-align: center;
    }

    .pdf-frame {
      width: 100%;
      height: 38rem;
      border: 0;
      display: block;
      background: #ffffff;
    }

    .img-wrap {
      padding: 1.25rem;
      display: grid;
      place-items: center;
      overflow: auto;
      max-height: 40rem;
    }

    .img-wrap img {
      max-width: 100%;
      max-height: 36rem;
      width: auto;
      height: auto;
      border-radius: var(--radius-md);
      border: 1px solid var(--border-subtle);
      background: #ffffff;
      display: block;
    }

    .img-wrap.zoomed {
      place-items: start center;
    }

    .img-wrap.zoomed img {
      max-width: none;
      max-height: none;
    }

    @media (max-width: 720px) {
      .pdf-frame {
        height: 28rem;
      }
    }
  `,
})
export class DocumentPreview implements OnDestroy {
  private readonly files = inject(FilesService);
  private readonly sanitizer = inject(DomSanitizer);
  private readonly i18n = inject(I18nService);

  readonly document = input<PreviewableDocument | null>(null);
  readonly closed = output<void>();

  readonly loading = signal(false);
  readonly error = signal('');
  readonly zoomed = signal(false);
  readonly rawObjectUrl = signal<string | null>(null);
  readonly safeResourceUrl = signal<SafeResourceUrl | null>(null);

  readonly isPdf = computed(() => this.document()?.contentType === 'application/pdf');
  readonly isImage = computed(() => {
    const ct = this.document()?.contentType ?? '';
    return ct === 'image/png' || ct === 'image/jpeg' || ct === 'image/jpg';
  });

  private activeSub?: Subscription;
  private cachedBlob: Blob | null = null;
  private cachedDocId: string | null = null;

  constructor() {
    effect(() => {
      const doc = this.document();
      untracked(() => this.loadPreview(doc));
    });
  }

  ngOnDestroy(): void {
    this.activeSub?.unsubscribe();
    this.revokeUrl();
  }

  toggleZoom(): void {
    this.zoomed.update((v) => !v);
  }

  reload(): void {
    this.loadPreview(this.document());
  }

  downloadCurrent(doc: PreviewableDocument): void {
    if (this.cachedBlob && this.cachedDocId === doc.id) {
      this.triggerDownload(this.cachedBlob, doc.fileName);
      return;
    }
    this.files.downloadDocument(doc.id).subscribe({
      next: (res) => {
        if (!res.body) return;
        this.triggerDownload(res.body, doc.fileName);
      },
      error: () => {
        this.error.set(this.i18n.t('docPreview.retrieveError'));
      },
    });
  }

  private loadPreview(doc: PreviewableDocument | null): void {
    this.activeSub?.unsubscribe();
    this.revokeUrl();
    this.cachedBlob = null;
    this.cachedDocId = null;
    this.zoomed.set(false);
    this.error.set('');
    this.loading.set(false);

    if (!doc) return;

    const canInline =
      doc.contentType === 'application/pdf' ||
      doc.contentType === 'image/png' ||
      doc.contentType === 'image/jpeg' ||
      doc.contentType === 'image/jpg';

    if (!canInline) return;

    this.loading.set(true);
    this.activeSub = this.files.downloadDocument(doc.id).subscribe({
      next: (res) => {
        this.loading.set(false);
        const body = res.body;
        if (!body) {
          this.error.set(this.i18n.t('docPreview.emptyFile'));
          return;
        }
        const typedBlob = new Blob([body], { type: doc.contentType });
        const url = URL.createObjectURL(typedBlob);
        this.cachedBlob = typedBlob;
        this.cachedDocId = doc.id;
        this.rawObjectUrl.set(url);
        if (doc.contentType === 'application/pdf') {
          this.safeResourceUrl.set(this.sanitizer.bypassSecurityTrustResourceUrl(url));
        }
      },
      error: (err) => {
        this.loading.set(false);
        this.error.set(
          err?.status === 404
            ? this.i18n.t('docPreview.notFound')
            : this.i18n.t('docPreview.loadError'),
        );
      },
    });
  }

  private triggerDownload(blob: Blob, fileName: string): void {
    const url = URL.createObjectURL(blob);
    const a = globalThis.document.createElement('a');
    a.href = url;
    a.download = fileName;
    a.click();
    URL.revokeObjectURL(url);
  }

  private revokeUrl(): void {
    const current = this.rawObjectUrl();
    if (current) {
      URL.revokeObjectURL(current);
      this.rawObjectUrl.set(null);
      this.safeResourceUrl.set(null);
    }
  }
}
