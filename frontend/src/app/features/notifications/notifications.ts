import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { NotificationItem, NotificationTemplate, PagedResult } from '../../core/api/api.models';
import { NotificationsService } from '../../core/api/history.service';
import { AuthService } from '../../core/auth/auth.service';
import { I18nService } from '../../core/i18n/i18n.service';
import { HasUnsavedChanges } from '../../shared/guards/unsaved-changes.guard';
import { ClinicalDatePipe, NotificationKindPipe } from '../../shared/pipes/clinical-format.pipe';
import { StatusLabelPipe, TranslatePipe } from '../../shared/pipes/translate.pipe';
import { ToastService } from '../../shared/ui/toast.service';

@Component({
  selector: 'app-notifications',
  standalone: true,
  imports: [FormsModule, ClinicalDatePipe, NotificationKindPipe, TranslatePipe, StatusLabelPipe],
  host: {
    '(window:beforeunload)': 'onBeforeUnload($event)',
  },
  template: `
    <main class="page">
      <div class="page-header">
        <div class="page-heading">
          <h1>{{ (isClinical() ? 'notif.title' : 'notif.templatesTitle') | t }}</h1>
          <p class="page-subtitle">
            @if (isClinical()) {
              {{ 'notif.subtitle.clinical' | t }}
            } @else if (auth.hasRole('AppAdmin')) {
              {{ 'notif.subtitle.appAdmin' | t }}
            } @else {
              {{ 'notif.subtitle.tenantAdmin' | t }}
            }
          </p>
        </div>
      </div>

      @if (isClinical()) {
        @if (loadError()) {
          <p class="alert-error" role="alert" aria-live="polite">{{ loadError() }}</p>
        }

        <section class="surface" aria-labelledby="notif-history-heading">
          <div class="section-head">
            <h2 id="notif-history-heading">{{ 'notif.logHeading' | t }}</h2>
            @if (result(); as r) {
              <span class="muted small num">{{ 'notif.total' | t: { count: r.totalCount } }}</span>
            }
          </div>

          @if (loading()) {
            <div class="empty-state">
              <p>{{ 'notif.loading' | t }}</p>
            </div>
          } @else if (result()?.items.length) {
            <div class="table-wrap">
              <table class="data-table">
                <thead>
                  <tr>
                    <th>{{ 'common.when' | t }}</th>
                    <th>{{ 'notif.col.type' | t }}</th>
                    <th>{{ 'notif.col.message' | t }}</th>
                    <th>{{ 'common.status' | t }}</th>
                  </tr>
                </thead>
                <tbody>
                  @for (n of result()!.items; track n.id) {
                    <tr>
                      <td class="num muted">{{ n.createdAt | clinicalDate }}</td>
                      <td>{{ n.kind | notificationKind }}</td>
                      <td>{{ n.title }}</td>
                      <td>
                        <span class="badge" [class]="'badge-' + n.status.toLowerCase()">{{ n.status | statusLabel }}</span>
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
              <p>{{ 'notif.empty' | t }}</p>
            </div>
          }
        </section>
      }

      @if (auth.hasRole('AppAdmin', 'TenantAdmin')) {
        <section class="surface surface-pad" aria-labelledby="templates-heading">
          <div>
            <h2 id="templates-heading">{{ (auth.hasRole('AppAdmin') ? 'notif.editHeading' : 'notif.viewHeading') | t }}</h2>
            <p class="muted small">
              {{ (auth.hasRole('AppAdmin') ? 'notif.editHint' : 'notif.viewHint') | t }}
            </p>
          </div>

          <div class="field template-select">
            <label for="nt-kind">{{ 'notif.eventType' | t }}</label>
            <select id="nt-kind" name="selectedKind" [(ngModel)]="selectedKind" (ngModelChange)="pickTemplate()">
              @for (t of templates(); track t.kind) {
                <option [value]="t.kind">{{ t.kind | notificationKind }}</option>
              }
            </select>
          </div>

          @if (editing(); as tpl) {
            @if (auth.hasRole('AppAdmin')) {
              <form class="template-form" (ngSubmit)="saveTemplate()" novalidate>
                <div class="field">
                  <label for="nt-subject">{{ 'notif.subject' | t }}</label>
                  <input
                    id="nt-subject"
                    name="subject"
                    [(ngModel)]="editSubject"
                    (ngModelChange)="markDirty()"
                    required />
                </div>

                <div class="field">
                  <label for="nt-body">{{ 'notif.body' | t }}</label>
                  <textarea
                    id="nt-body"
                    name="body"
                    rows="4"
                    [(ngModel)]="editBody"
                    (ngModelChange)="markDirty()"
                    required></textarea>
                  <span class="field-hint mono">{{ 'notif.placeholders' | t }}</span>
                </div>

                <label class="checkbox-row">
                  <input type="checkbox" name="isActive" [(ngModel)]="editActive" (ngModelChange)="markDirty()" />
                  <span>{{ 'notif.autoSend' | t }}</span>
                </label>

                @if (templateError()) {
                  <p class="alert-error" role="alert" aria-live="polite">{{ templateError() }}</p>
                }

                <div class="row">
                  <span class="spacer"></span>
                  <button type="submit" class="btn btn-primary" [disabled]="savingTemplate()">
                    {{ (savingTemplate() ? 'common.saving' : 'notif.saveTemplate') | t }}
                  </button>
                </div>
              </form>
            } @else {
              <dl class="tpl-readonly">
                <dt>{{ 'common.status' | t }}</dt>
                <dd>
                  <span class="badge" [class]="tpl.isActive ? 'badge-active' : 'badge-inactive'">
                    {{ (tpl.isActive ? 'notif.autoEnabled' : 'notif.disabled') | t }}
                  </span>
                </dd>
                <dt>{{ 'notif.subject' | t }}</dt>
                <dd>{{ tpl.subjectTemplate }}</dd>
                <dt>{{ 'notif.body' | t }}</dt>
                <dd class="tpl-body">{{ tpl.bodyTemplate }}</dd>
              </dl>
            }
          }
        </section>
      }
    </main>
  `,
  styles: `
    .section-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 0.9rem 1.25rem;
      background: var(--bg-toolbar);
      border-bottom: 1px solid var(--border-subtle);
    }

    .template-select {
      width: min(20rem, 100%);
    }

    .template-form {
      display: grid;
      gap: 0.9rem;
    }

    .checkbox-row {
      display: inline-flex;
      align-items: center;
      gap: 0.55rem;
      font-size: 0.875rem;
      font-weight: 500;
      color: var(--ink-primary);
      cursor: pointer;
    }

    .checkbox-row input {
      width: 1rem;
      height: 1rem;
      accent-color: var(--brand-primary);
    }

    .tpl-readonly {
      display: grid;
      grid-template-columns: 7rem minmax(0, 1fr);
      gap: 0.6rem 1rem;
      margin: 0;
      font-size: 0.9rem;
    }

    .tpl-readonly dt {
      font-weight: 600;
      color: var(--ink-muted);
    }

    .tpl-readonly dd {
      margin: 0;
    }

    .tpl-body {
      white-space: pre-wrap;
      padding: 0.7rem 0.85rem;
      background: var(--bg-toolbar);
      border: 1px solid var(--border-subtle);
      border-radius: var(--radius-md);
    }
  `,
})
export class Notifications implements OnInit, HasUnsavedChanges {
  readonly auth = inject(AuthService);
  private readonly notifications = inject(NotificationsService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);
  private readonly i18n = inject(I18nService);

  readonly isClinical = computed(() => this.auth.hasRole('Doctor', 'Assistant'));

  result = signal<PagedResult<NotificationItem> | null>(null);
  loading = signal(false);
  loadError = signal('');
  templates = signal<NotificationTemplate[]>([]);
  editing = signal<NotificationTemplate | null>(null);
  savingTemplate = signal(false);
  templateError = signal('');

  page = 1;
  selectedKind = '';
  editSubject = '';
  editBody = '';
  editActive = true;
  private templateDirty = false;

  ngOnInit(): void {
    this.page = Math.max(1, Number(this.route.snapshot.queryParamMap.get('page')) || 1);
    if (this.isClinical()) {
      this.load(this.page);
    }
    if (this.auth.hasRole('AppAdmin', 'TenantAdmin')) {
      this.notifications.listTemplates().subscribe({
        next: (t) => {
          this.templates.set(t);
          if (t.length) {
            this.selectedKind = t[0].kind;
            this.pickTemplate();
          }
        },
        error: () => this.templateError.set(this.i18n.t('notif.templatesLoadError')),
      });
    }
  }

  hasUnsavedChanges(): boolean {
    return this.templateDirty;
  }

  onBeforeUnload(event: BeforeUnloadEvent): void {
    if (this.templateDirty) {
      event.preventDefault();
    }
  }

  markDirty(): void {
    this.templateDirty = true;
  }

  goto(page: number): void {
    this.page = page;
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { page: page > 1 ? page : null },
      replaceUrl: true,
    });
    this.load(page);
  }

  load(page: number): void {
    this.loading.set(true);
    this.loadError.set('');
    this.notifications.list({ page, pageSize: 15 }).subscribe({
      next: (r) => {
        this.result.set(r);
        this.loading.set(false);
      },
      error: () => {
        this.loading.set(false);
        this.loadError.set(this.i18n.t('notif.loadError'));
      },
    });
  }

  pickTemplate(): void {
    const t = this.templates().find((x) => x.kind === this.selectedKind) ?? null;
    this.editing.set(t);
    this.templateError.set('');
    this.templateDirty = false;
    if (t) {
      this.editSubject = t.subjectTemplate;
      this.editBody = t.bodyTemplate;
      this.editActive = t.isActive;
    }
  }

  saveTemplate(): void {
    if (!this.selectedKind) return;
    this.templateError.set('');
    if (!this.editSubject.trim() || !this.editBody.trim()) {
      this.templateError.set(this.i18n.t('notif.requiredFields'));
      return;
    }

    this.savingTemplate.set(true);
    this.notifications
      .updateTemplate(this.selectedKind, {
        subjectTemplate: this.editSubject,
        bodyTemplate: this.editBody,
        isActive: this.editActive,
      })
      .subscribe({
        next: (t) => {
          this.savingTemplate.set(false);
          this.templateDirty = false;
          this.templates.update((list) => list.map((x) => (x.kind === t.kind ? t : x)));
          this.editing.set(t);
          this.toast.success(this.i18n.t('notif.savedToast'));
        },
        error: (err) => {
          this.savingTemplate.set(false);
          this.templateError.set(err?.error?.detail ?? this.i18n.t('notif.saveError'));
        },
      });
  }
}
