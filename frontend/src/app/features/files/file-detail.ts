import { DatePipe } from '@angular/common';
import { Component, OnInit, inject, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { DocumentMeta, PatientFile } from '../../core/api/api.models';
import { FilesService } from '../../core/api/files.service';

const ALLOWED = ['application/pdf', 'application/msword', 'image/png', 'image/jpeg',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document'];

@Component({
  selector: 'app-file-detail',
  standalone: true,
  imports: [DatePipe, RouterLink],
  template: `
    <main class="content">
      <div class="row">
        <h1>{{ file()?.title ?? 'File' }}</h1>
        <span class="spacer"></span>
        <a class="btn" routerLink="/files">Back</a>
      </div>

      @if (file(); as f) {
        <div class="card">
          <p class="muted">{{ f.description || 'No description.' }}</p>

          <div class="upload">
            <input type="file" #fileInput (change)="onFileSelected($event)" accept=".pdf,.doc,.docx,.png,.jpg,.jpeg" />
            <button class="btn primary" [disabled]="!selected() || uploading()" (click)="upload()">
              {{ uploading() ? 'Uploading…' : 'Upload document' }}
            </button>
          </div>
          <p class="muted small">Allowed: pdf, doc, docx, png, jpg/jpeg · max 10 MB · encrypted at rest.</p>
          @if (error()) {
            <p class="error">{{ error() }}</p>
          }
        </div>

        <div class="card">
          <h2>Documents</h2>
          @if (docs().length) {
            <table>
              <thead><tr><th>Name</th><th>Type</th><th>Size</th><th>Uploaded</th><th></th></tr></thead>
              <tbody>
                @for (d of docs(); track d.id) {
                  <tr>
                    <td>{{ d.fileName }}</td>
                    <td class="muted">{{ d.contentType }}</td>
                    <td>{{ kb(d.sizeBytes) }} KB</td>
                    <td>{{ d.createdAt | date: 'medium' }}</td>
                    <td class="actions">
                      <button class="btn small" (click)="download(d)">Download</button>
                      <button class="btn small danger" (click)="remove(d)">Delete</button>
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          } @else {
            <p class="muted">No documents uploaded yet.</p>
          }
        </div>
      } @else {
        <p class="muted">Loading…</p>
      }
    </main>
  `,
  styles: `
    .content { max-width: 56rem; margin: 2rem auto; padding: 0 1rem; display: grid; gap: 1rem; }
    .row { display: flex; align-items: center; gap: .8rem; }
    .spacer { flex: 1; }
    .card { background: #fff; border-radius: 12px; padding: 1.2rem 1.4rem; box-shadow: 0 4px 14px rgb(0 0 0 / .08); display: grid; gap: .8rem; }
    .upload { display: flex; gap: .7rem; align-items: center; flex-wrap: wrap; }
    input[type=file] { font: inherit; }
    table { width: 100%; border-collapse: collapse; }
    th, td { text-align: left; padding: .5rem .6rem; border-bottom: 1px solid #e2e8f0; font-size: .92rem; }
    th { color: #475569; }
    .actions { display: flex; gap: .4rem; justify-content: flex-end; }
    .btn { padding: .45rem .9rem; border-radius: 8px; border: 1px solid #cbd5e1; background: #fff; cursor: pointer; font: inherit; text-decoration: none; color: #0f172a; }
    .btn.primary { background: #0f766e; border-color: #0f766e; color: #fff; font-weight: 600; }
    .btn.small { padding: .25rem .6rem; font-size: .82rem; }
    .btn.danger { color: #b91c1c; border-color: #fecaca; }
    .btn:disabled { opacity: .6; cursor: not-allowed; }
    .muted { color: #64748b; }
    .small { font-size: .78rem; }
    .error { color: #b91c1c; margin: 0; }
    h1, h2 { margin: 0; }
    h2 { font-size: 1.05rem; }
  `,
})
export class FileDetail implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly files = inject(FilesService);

  file = signal<PatientFile | null>(null);
  docs = signal<DocumentMeta[]>([]);
  selected = signal<File | null>(null);
  uploading = signal(false);
  error = signal('');

  private id = '';

  ngOnInit(): void {
    this.id = this.route.snapshot.paramMap.get('id') ?? '';
    this.load();
  }

  kb(bytes: number): string {
    return (bytes / 1024).toFixed(1);
  }

  load(): void {
    this.files.getFile(this.id).subscribe((f) => this.file.set(f));
    this.files.listDocuments(this.id).subscribe((r) => this.docs.set(r.items));
  }

  onFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0] ?? null;
    this.error.set('');
    if (file && !ALLOWED.includes(file.type)) {
      this.error.set('Unsupported file type. Allowed: pdf, doc, docx, png, jpg/jpeg.');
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
      next: () => {
        this.uploading.set(false);
        this.selected.set(null);
        this.files.listDocuments(this.id).subscribe((r) => this.docs.set(r.items));
      },
      error: (e) => {
        this.uploading.set(false);
        this.error.set(e?.error?.detail ?? e?.error?.errors?.[0]?.message ?? 'Upload failed.');
      },
    });
  }

  download(d: DocumentMeta): void {
    this.files.downloadDocument(d.id).subscribe((res) => {
      const blob = res.body;
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = d.fileName;
      a.click();
      URL.revokeObjectURL(url);
    });
  }

  remove(d: DocumentMeta): void {
    if (!confirm(`Delete document ${d.fileName}?`)) return;
    this.files.deleteDocument(d.id).subscribe(() => this.load());
  }
}
