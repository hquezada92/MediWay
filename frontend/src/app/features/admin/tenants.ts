import { DatePipe } from '@angular/common';
import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { PagedResult, Tenant } from '../../core/api/api.models';
import { AdminService } from '../../core/api/billing.service';

@Component({
  selector: 'app-tenants',
  standalone: true,
  imports: [DatePipe, FormsModule],
  template: `
    <main class="content">
      <div class="row">
        <h1>Tenants</h1>
        <span class="spacer"></span>
        <button class="btn primary" (click)="startCreate()">+ New tenant</button>
      </div>

      @if (editing() || creating()) {
        <form class="card" (ngSubmit)="save()">
          <div class="grid">
            <label>Name
              <input [(ngModel)]="formName" name="name" required maxlength="200" />
            </label>
            <label>Slug
              <input [(ngModel)]="formSlug" name="slug" placeholder="auto-from-name-if-empty" maxlength="100" />
            </label>
            <label>Status
              <select [(ngModel)]="formStatus" name="status">
                <option value="Active">Active</option>
                <option value="Suspended">Suspended</option>
                <option value="Archived">Archived</option>
              </select>
            </label>
          </div>
          @if (error()) {
            <p class="error">{{ error() }}</p>
          }
          <div class="row">
            <button type="button" class="btn" (click)="cancelEdit()">Cancel</button>
            <span class="spacer"></span>
            <button type="submit" class="btn primary" [disabled]="!formName">Save</button>
          </div>
        </form>
      }

      <div class="card">
        @if (loading()) {
          <p class="muted">Loading…</p>
        } @else if (result()?.items.length) {
          <table>
            <thead><tr><th>Name</th><th>Slug</th><th>Status</th><th>Created</th><th></th></tr></thead>
            <tbody>
              @for (t of result()!.items; track t.id) {
                <tr>
                  <td>{{ t.name }}</td>
                  <td class="muted">{{ t.slug }}</td>
                  <td><span class="badge" [class]="'badge-' + t.status.toLowerCase()">{{ t.status }}</span></td>
                  <td>{{ t.createdAt | date: 'mediumDate' }}</td>
                  <td class="actions">
                    <button class="btn small" (click)="startEdit(t)">Edit</button>
                    <button class="btn small danger" (click)="remove(t)">Delete</button>
                  </td>
                </tr>
              }
            </tbody>
          </table>
          <div class="row pager">
            <span class="muted">Page {{ result()!.page }} / {{ result()!.totalPages }}</span>
            <span class="spacer"></span>
            <button class="btn small" [disabled]="!result()!.hasPrevious" (click)="load(result()!.page - 1)">Prev</button>
            <button class="btn small" [disabled]="!result()!.hasNext" (click)="load(result()!.page + 1)">Next</button>
          </div>
        } @else {
          <p class="muted">No tenants.</p>
        }
      </div>
    </main>
  `,
  styles: `
    .content { max-width: 58rem; margin: 2rem auto; padding: 0 1rem; display: grid; gap: 1rem; }
    .row { display: flex; align-items: center; gap: .8rem; }
    .spacer { flex: 1; }
    .card { background: #fff; border-radius: 12px; padding: 1.2rem 1.4rem; box-shadow: 0 4px 14px rgb(0 0 0 / .08); display: grid; gap: .9rem; }
    .grid { display: grid; grid-template-columns: 1fr 1fr .8fr; gap: .9rem; }
    label { display: grid; gap: .3rem; font-size: .85rem; font-weight: 600; color: #334155; }
    input, select { padding: .45rem .6rem; border: 1px solid #cbd5e1; border-radius: 8px; font: inherit; }
    table { width: 100%; border-collapse: collapse; }
    th, td { text-align: left; padding: .5rem .6rem; border-bottom: 1px solid #e2e8f0; font-size: .9rem; }
    th { color: #475569; }
    .actions { display: flex; gap: .4rem; justify-content: flex-end; }
    .btn { padding: .45rem .9rem; border-radius: 8px; border: 1px solid #cbd5e1; background: #fff; cursor: pointer; font: inherit; }
    .btn.primary { background: #0f766e; border-color: #0f766e; color: #fff; font-weight: 600; }
    .btn.small { padding: .25rem .6rem; font-size: .82rem; }
    .btn.danger { color: #b91c1c; border-color: #fecaca; }
    .btn:disabled { opacity: .5; cursor: not-allowed; }
    .pager { margin-top: .4rem; }
    .muted { color: #64748b; }
    .error { color: #b91c1c; margin: 0; }
    .badge { padding: .12rem .5rem; border-radius: 999px; font-size: .72rem; font-weight: 700; }
    .badge-active { background: #dcfce7; color: #166534; }
    .badge-suspended { background: #fef3c7; color: #92400e; }
    .badge-archived { background: #e2e8f0; color: #334155; }
    h1 { margin: 0; }
  `,
})
export class Tenants implements OnInit {
  private readonly admin = inject(AdminService);

  result = signal<PagedResult<Tenant> | null>(null);
  loading = signal(false);
  error = signal('');
  creating = signal(false);
  editing = signal<Tenant | null>(null);
  formName = '';
  formSlug = '';
  formStatus = 'Active';

  ngOnInit(): void {
    this.load(1);
  }

  load(page: number): void {
    this.loading.set(true);
    this.admin.listTenants({ page, pageSize: 10 }).subscribe({
      next: (r) => {
        this.result.set(r);
        this.loading.set(false);
      },
      error: () => this.loading.set(false),
    });
  }

  startCreate(): void {
    this.creating.set(true);
    this.editing.set(null);
    this.formName = '';
    this.formSlug = '';
    this.formStatus = 'Active';
    this.error.set('');
  }

  startEdit(t: Tenant): void {
    this.creating.set(false);
    this.editing.set(t);
    this.formName = t.name;
    this.formSlug = t.slug;
    this.formStatus = t.status;
    this.error.set('');
  }

  cancelEdit(): void {
    this.creating.set(false);
    this.editing.set(null);
  }

  save(): void {
    this.error.set('');
    const req = { name: this.formName, slug: this.formSlug || null, status: this.formStatus };
    const current = this.editing();
    const request = current ? this.admin.updateTenant(current.id, req) : this.admin.createTenant(req);
    request.subscribe({
      next: () => {
        this.cancelEdit();
        this.load(1);
      },
      error: (e) => this.error.set(e?.error?.detail ?? e?.error?.errors?.[0]?.message ?? 'Save failed.'),
    });
  }

  remove(t: Tenant): void {
    if (!confirm(`Logically delete tenant '${t.name}'?`)) return;
    this.admin.deleteTenant(t.id).subscribe(() => this.load(1));
  }
}
