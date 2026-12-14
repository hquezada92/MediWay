import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { PagedResult, Patient } from '../../core/api/api.models';
import { PatientsService } from '../../core/api/patients.service';

@Component({
  selector: 'app-patient-list',
  standalone: true,
  imports: [FormsModule, RouterLink],
  template: `
    <main class="content">
      <div class="row">
        <h1>Patients</h1>
        <span class="spacer"></span>
        <a class="btn primary" routerLink="/patients/new">+ New patient</a>
      </div>

      <div class="card">
        <div class="row">
          <input
            class="search"
            type="search"
            placeholder="Search by name…"
            [(ngModel)]="search"
            (ngModelChange)="onSearch()" />
        </div>

        @if (loading()) {
          <p class="muted">Loading…</p>
        } @else if (result()?.items.length) {
          <table>
            <thead>
              <tr><th>Name</th><th>Email</th><th>Phone</th><th>DOB</th><th></th></tr>
            </thead>
            <tbody>
              @for (p of result()!.items; track p.id) {
                <tr>
                  <td><a [routerLink]="['/patients', p.id, 'edit']">{{ p.lastName }}, {{ p.firstName }}</a></td>
                  <td>{{ p.email ?? '—' }}</td>
                  <td>{{ p.phone ?? '—' }}</td>
                  <td>{{ p.dateOfBirth ?? '—' }}</td>
                  <td class="actions">
                    <a class="btn small" [routerLink]="['/patients', p.id, 'edit']">Edit</a>
                    <button class="btn small danger" (click)="remove(p)">Delete</button>
                  </td>
                </tr>
              }
            </tbody>
          </table>

          <div class="row pager">
            <span class="muted">Page {{ result()!.page }} of {{ result()!.totalPages }} · {{ result()!.totalCount }} total</span>
            <span class="spacer"></span>
            <button class="btn small" [disabled]="!result()!.hasPrevious" (click)="goto(result()!.page - 1)">Prev</button>
            <button class="btn small" [disabled]="!result()!.hasNext" (click)="goto(result()!.page + 1)">Next</button>
          </div>
        } @else {
          <p class="muted">No patients found.</p>
        }
      </div>
    </main>
  `,
  styles: `
    .content { max-width: 60rem; margin: 2rem auto; padding: 0 1rem; display: grid; gap: 1rem; }
    .row { display: flex; align-items: center; gap: .8rem; }
    .spacer { flex: 1; }
    .card { background: #fff; border-radius: 12px; padding: 1.2rem 1.4rem; box-shadow: 0 4px 14px rgb(0 0 0 / .08); display: grid; gap: 1rem; }
    .search { padding: .5rem .7rem; border: 1px solid #cbd5e1; border-radius: 8px; min-width: 16rem; font: inherit; }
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
    .pager { margin-top: .4rem; }
    .muted { color: #64748b; }
    h1 { margin: 0; }
  `,
})
export class PatientList implements OnInit {
  private readonly patients = inject(PatientsService);

  search = '';
  page = 1;
  loading = signal(false);
  result = signal<PagedResult<Patient> | null>(null);

  private debounce?: ReturnType<typeof setTimeout>;

  ngOnInit(): void {
    this.load();
  }

  onSearch(): void {
    clearTimeout(this.debounce);
    this.debounce = setTimeout(() => {
      this.page = 1;
      this.load();
    }, 300);
  }

  goto(page: number): void {
    this.page = page;
    this.load();
  }

  remove(p: Patient): void {
    if (!confirm(`Delete patient ${p.firstName} ${p.lastName}? (logical delete)`)) return;
    this.patients.remove(p.id).subscribe(() => this.load());
  }

  private load(): void {
    this.loading.set(true);
    this.patients.list({ search: this.search || undefined, page: this.page, pageSize: 10 }).subscribe({
      next: (r) => {
        this.result.set(r);
        this.loading.set(false);
      },
      error: () => this.loading.set(false),
    });
  }
}
