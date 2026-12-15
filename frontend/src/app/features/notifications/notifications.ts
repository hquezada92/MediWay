import { DatePipe } from '@angular/common';
import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { NotificationItem, NotificationTemplate, PagedResult } from '../../core/api/api.models';
import { AuthService } from '../../core/auth/auth.service';
import { NotificationsService } from '../../core/api/history.service';

@Component({
  selector: 'app-notifications',
  standalone: true,
  imports: [DatePipe, FormsModule],
  template: `
    <main class="content">
      <h1>Notifications</h1>

      <div class="card">
        <h2>History</h2>
        @if (loading()) {
          <p class="muted">Loading…</p>
        } @else if (result()?.items.length) {
          <table>
            <thead><tr><th>When</th><th>Kind</th><th>Title</th><th>Status</th></tr></thead>
            <tbody>
              @for (n of result()!.items; track n.id) {
                <tr>
                  <td>{{ n.createdAt | date: 'medium' }}</td>
                  <td class="muted">{{ n.kind }}</td>
                  <td>{{ n.title }}</td>
                  <td><span class="badge" [class]="'badge-' + n.status.toLowerCase()">{{ n.status }}</span></td>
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
          <p class="muted">No notifications yet.</p>
        }
      </div>

      @if (auth.hasRole('AppAdmin')) {
        <div class="card">
          <h2>Templates (auto-generation config)</h2>
          <label>Kind
            <select [(ngModel)]="selectedKind" (ngModelChange)="pickTemplate()">
              @for (t of templates(); track t.kind) {
                <option [value]="t.kind">{{ t.kind }}</option>
              }
            </select>
          </label>

          @if (editing(); as e) {
            <label>Subject
              <input [(ngModel)]="editSubject" />
            </label>
            <label>Body
              <textarea rows="4" [(ngModel)]="editBody"></textarea>
            </label>
            <label class="check">
              <input type="checkbox" [(ngModel)]="editActive" /> Auto-generate this notification
            </label>
            <p class="muted small">Placeholders: &#123;tenant&#125; &#123;patient&#125; &#123;doctor&#125; &#123;when&#125; &#123;reason&#125;</p>
            <div class="row">
              <span class="spacer"></span>
              <button class="btn primary" (click)="saveTemplate()">Save template</button>
            </div>
            @if (saved()) {
              <p class="ok">Saved.</p>
            }
          }
        </div>
      }
    </main>
  `,
  styles: `
    .content { max-width: 56rem; margin: 2rem auto; padding: 0 1rem; display: grid; gap: 1rem; }
    .card { background: #fff; border-radius: 12px; padding: 1.2rem 1.4rem; box-shadow: 0 4px 14px rgb(0 0 0 / .08); display: grid; gap: .8rem; }
    .row { display: flex; align-items: center; gap: .8rem; }
    .spacer { flex: 1; }
    label { display: grid; gap: .3rem; font-size: .85rem; font-weight: 600; color: #334155; }
    .check { display: flex; align-items: center; gap: .5rem; }
    select, input, textarea { padding: .45rem .6rem; border: 1px solid #cbd5e1; border-radius: 8px; font: inherit; }
    table { width: 100%; border-collapse: collapse; }
    th, td { text-align: left; padding: .5rem .6rem; border-bottom: 1px solid #e2e8f0; font-size: .9rem; }
    th { color: #475569; }
    .badge { padding: .12rem .5rem; border-radius: 999px; font-size: .72rem; font-weight: 700; }
    .badge-sent { background: #dcfce7; color: #166534; }
    .badge-pending { background: #fef3c7; color: #92400e; }
    .badge-failed { background: #fee2e2; color: #991b1b; }
    .btn { padding: .45rem .9rem; border-radius: 8px; border: 1px solid #cbd5e1; background: #fff; cursor: pointer; font: inherit; }
    .btn.primary { background: #0f766e; border-color: #0f766e; color: #fff; font-weight: 600; }
    .btn.small { padding: .25rem .6rem; font-size: .82rem; }
    .btn:disabled { opacity: .5; cursor: not-allowed; }
    .pager { margin-top: .4rem; }
    .muted { color: #64748b; }
    .small { font-size: .78rem; }
    .ok { color: #166534; margin: 0; }
    h1, h2 { margin: 0; }
    h2 { font-size: 1.05rem; }
  `,
})
export class Notifications implements OnInit {
  readonly auth = inject(AuthService);
  private readonly notifications = inject(NotificationsService);

  result = signal<PagedResult<NotificationItem> | null>(null);
  loading = signal(false);
  templates = signal<NotificationTemplate[]>([]);
  editing = signal<NotificationTemplate | null>(null);
  selectedKind = '';
  editSubject = '';
  editBody = '';
  editActive = true;
  saved = signal(false);

  ngOnInit(): void {
    this.load(1);
    if (this.auth.hasRole('AppAdmin')) {
      this.notifications.listTemplates().subscribe((t) => {
        this.templates.set(t);
        if (t.length) {
          this.selectedKind = t[0].kind;
          this.pickTemplate();
        }
      });
    }
  }

  load(page: number): void {
    this.loading.set(true);
    this.notifications.list({ page, pageSize: 15 }).subscribe({
      next: (r) => {
        this.result.set(r);
        this.loading.set(false);
      },
      error: () => this.loading.set(false),
    });
  }

  pickTemplate(): void {
    const t = this.templates().find((x) => x.kind === this.selectedKind) ?? null;
    this.editing.set(t);
    this.saved.set(false);
    if (t) {
      this.editSubject = t.subjectTemplate;
      this.editBody = t.bodyTemplate;
      this.editActive = t.isActive;
    }
  }

  saveTemplate(): void {
    if (!this.selectedKind) return;
    this.notifications
      .updateTemplate(this.selectedKind, {
        subjectTemplate: this.editSubject,
        bodyTemplate: this.editBody,
        isActive: this.editActive,
      })
      .subscribe((t) => {
        this.templates.update((list) => list.map((x) => (x.kind === t.kind ? t : x)));
        this.editing.set(t);
        this.saved.set(true);
      });
  }
}
