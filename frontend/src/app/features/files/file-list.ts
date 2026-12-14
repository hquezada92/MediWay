import { DatePipe } from '@angular/common';
import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { PagedResult, Patient, PatientFile } from '../../core/api/api.models';
import { FilesService } from '../../core/api/files.service';
import { PatientsService } from '../../core/api/patients.service';

@Component({
  selector: 'app-file-list',
  standalone: true,
  imports: [DatePipe, FormsModule, RouterLink],
  template: `
    <main class="content">
      <div class="row">
        <h1>Patient files</h1>
        <span class="spacer"></span>
        <button class="btn primary" (click)="showNew = !showNew">+ New file</button>
      </div>

      @if (showNew) {
        <form class="card" (ngSubmit)="create()">
          <div class="grid">
            <label>Patient
              <select [(ngModel)]="newPatientId" name="patient">
                <option value="">Select…</option>
                @for (p of patients(); track p.id) {
                  <option [value]="p.id">{{ p.lastName }}, {{ p.firstName }}</option>
                }
              </select>
            </label>
            <label>Title
              <input [(ngModel)]="newTitle" name="title" required maxlength="200" />
            </label>
          </div>
          <label>Description
            <input [(ngModel)]="newDescription" name="description" maxlength="2000" />
          </label>
          @if (error()) {
            <p class="error">{{ error() }}</p>
          }
          <div class="row">
            <span class="spacer"></span>
            <button type="submit" class="btn primary" [disabled]="!newPatientId || !newTitle">Create</button>
          </div>
        </form>
      }

      <div class="card filters">
        <label>Patient
          <select [(ngModel)]="patientId" (ngModelChange)="reload(1)">
            <option value="">All patients</option>
            @for (p of patients(); track p.id) {
              <option [value]="p.id">{{ p.lastName }}, {{ p.firstName }}</option>
            }
          </select>
        </label>
      </div>

      <div class="card">
        @if (loading()) {
          <p class="muted">Loading…</p>
        } @else if (result()?.items.length) {
          <table>
            <thead><tr><th>Title</th><th>Patient</th><th>Created</th><th></th></tr></thead>
            <tbody>
              @for (f of result()!.items; track f.id) {
                <tr>
                  <td><a [routerLink]="['/files', f.id]">{{ f.title }}</a></td>
                  <td>{{ patientName(f.patientId) }}</td>
                  <td>{{ f.createdAt | date: 'mediumDate' }}</td>
                  <td class="actions"><a class="btn small" [routerLink]="['/files', f.id]">Open</a></td>
                </tr>
              }
            </tbody>
          </table>
          <div class="row pager">
            <span class="muted">Page {{ result()!.page }} / {{ result()!.totalPages }}</span>
            <span class="spacer"></span>
            <button class="btn small" [disabled]="!result()!.hasPrevious" (click)="reload(result()!.page - 1)">Prev</button>
            <button class="btn small" [disabled]="!result()!.hasNext" (click)="reload(result()!.page + 1)">Next</button>
          </div>
        } @else {
          <p class="muted">No patient files.</p>
        }
      </div>
    </main>
  `,
  styles: `
    .content { max-width: 56rem; margin: 2rem auto; padding: 0 1rem; display: grid; gap: 1rem; }
    .row { display: flex; align-items: center; gap: .8rem; }
    .spacer { flex: 1; }
    .card { background: #fff; border-radius: 12px; padding: 1.1rem 1.3rem; box-shadow: 0 4px 14px rgb(0 0 0 / .08); display: grid; gap: .9rem; }
    .grid { display: grid; grid-template-columns: 1fr 1fr; gap: .9rem; }
    label { display: grid; gap: .3rem; font-size: .85rem; font-weight: 600; color: #334155; }
    select, input { padding: .45rem .6rem; border: 1px solid #cbd5e1; border-radius: 8px; font: inherit; }
    table { width: 100%; border-collapse: collapse; }
    th, td { text-align: left; padding: .5rem .6rem; border-bottom: 1px solid #e2e8f0; font-size: .92rem; }
    th { color: #475569; }
    a { color: #0f766e; }
    .actions { text-align: right; }
    .btn { padding: .4rem .8rem; border-radius: 8px; border: 1px solid #cbd5e1; background: #fff; cursor: pointer; font: inherit; text-decoration: none; color: #0f172a; }
    .btn.primary { background: #0f766e; border-color: #0f766e; color: #fff; font-weight: 600; }
    .btn.small { padding: .25rem .6rem; font-size: .82rem; }
    .btn:disabled { opacity: .5; cursor: not-allowed; }
    .pager { margin-top: .4rem; }
    .muted { color: #64748b; }
    .error { color: #b91c1c; margin: 0; }
    h1 { margin: 0; }
  `,
})
export class FileList implements OnInit {
  private readonly files = inject(FilesService);
  private readonly patientsSvc = inject(PatientsService);

  patients = signal<Patient[]>([]);
  result = signal<PagedResult<PatientFile> | null>(null);
  loading = signal(false);
  error = signal('');
  patientId = '';
  showNew = false;
  newPatientId = '';
  newTitle = '';
  newDescription = '';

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

  reload(page: number): void {
    this.loading.set(true);
    this.files.listFiles({ patientId: this.patientId || undefined, page, pageSize: 10 }).subscribe({
      next: (r) => {
        this.result.set(r);
        this.loading.set(false);
      },
      error: () => this.loading.set(false),
    });
  }

  create(): void {
    if (!this.newPatientId || !this.newTitle) return;
    this.error.set('');
    this.files
      .createFile({ patientId: this.newPatientId, title: this.newTitle, description: this.newDescription || null })
      .subscribe({
        next: () => {
          this.showNew = false;
          this.newTitle = '';
          this.newDescription = '';
          this.reload(1);
        },
        error: (e) => this.error.set(e?.error?.detail ?? 'Create failed.'),
      });
  }
}
