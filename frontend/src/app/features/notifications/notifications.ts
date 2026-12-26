import { CurrencyPipe } from '@angular/common';
import { Component, OnInit, computed, effect, inject, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { NotificationItem, NotificationTemplate, PagedResult } from '../../core/api/api.models';
import { NotificationsService } from '../../core/api/history.service';
import { AuthService } from '../../core/auth/auth.service';
import { I18nService } from '../../core/i18n/i18n.service';
import { HasUnsavedChanges } from '../../shared/guards/unsaved-changes.guard';
import { ClinicalDatePipe, NotificationKindPipe } from '../../shared/pipes/clinical-format.pipe';
import { StatusLabelPipe, TranslatePipe } from '../../shared/pipes/translate.pipe';
import { NotificationCenterService } from '../../shared/ui/notification-center.service';
import { ToastService } from '../../shared/ui/toast.service';

@Component({
  selector: 'app-notifications',
  standalone: true,
  imports: [CurrencyPipe, FormsModule, ClinicalDatePipe, NotificationKindPipe, TranslatePipe, StatusLabelPipe],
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
        @if (isClinical() && center.unreadCount() > 0) {
          <div class="page-actions">
            <button
              type="button"
              class="btn btn-sm"
              [disabled]="center.markingAll()"
              (click)="center.markAllRead()">
              {{ 'notif.markAllRead' | t }}
            </button>
          </div>
        }
      </div>

      @if (isClinical()) {
        @if (loadError()) {
          <p class="alert-error" role="alert" aria-live="polite">{{ loadError() }}</p>
        }

        <section class="surface" aria-labelledby="notif-history-heading">
          <div class="section-head">
            <div class="row">
              <h2 id="notif-history-heading">{{ 'notif.logHeading' | t }}</h2>
              @if (result(); as r) {
                <span class="muted small num">{{ 'notif.total' | t: { count: r.totalCount } }}</span>
              }
            </div>
            <div class="seg-switch filter-switch" role="tablist">
              <button
                type="button"
                role="tab"
                class="seg-opt"
                [class.active]="!unreadOnly()"
                [attr.aria-selected]="!unreadOnly()"
                (click)="setUnreadOnly(false)">
                {{ 'notif.filterAll' | t }}
              </button>
              <button
                type="button"
                role="tab"
                class="seg-opt"
                [class.active]="unreadOnly()"
                [attr.aria-selected]="unreadOnly()"
                (click)="setUnreadOnly(true)">
                {{ 'notif.filterUnread' | t }}
                @if (center.unreadCount() > 0) {
                  ({{ center.unreadCount() }})
                }
              </button>
            </div>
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
                    <th>{{ 'common.patient' | t }}</th>
                    <th>{{ 'notif.col.type' | t }}</th>
                    <th>{{ 'notif.col.message' | t }}</th>
                    <th>{{ 'common.status' | t }}</th>
                    <th class="actions-cell"><span class="sr-only">{{ 'common.actions' | t }}</span></th>
                  </tr>
                </thead>
                <tbody>
                  @for (n of result()!.items; track n.id) {
                    <tr class="notif-row" [class.row-unread]="!n.isRead" (click)="inspect(n)">
                      <td class="num muted">
                        <span class="when-cell">
                          @if (!n.isRead) {
                            <span class="unread-dot" aria-hidden="true"></span>
                          }
                          <span>{{ n.createdAt | clinicalDate }}</span>
                        </span>
                      </td>
                      <td>
                        <strong>{{ n.patientName || '—' }}</strong>
                      </td>
                      <td>{{ n.kind | notificationKind }}</td>
                      <td>
                        <div class="summary-cell">
                          @if (n.paymentAmountCents != null) {
                            <span class="num">
                              <strong>{{ n.paymentAmountCents / 100 | currency: (n.paymentCurrency || 'USD') }}</strong>
                              @if (n.paymentReference) { · <span class="mono">{{ n.paymentReference }}</span> }
                              @if (n.paymentStatus) { · {{ n.paymentStatus | statusLabel }} }
                            </span>
                          } @else if (n.appointmentScheduledAt) {
                            <span class="num">{{ n.appointmentScheduledAt | clinicalDate }}</span>
                            @if (n.appointmentReason) {
                              <span class="muted"> · {{ n.appointmentReason }}</span>
                            }
                          } @else {
                            <span>{{ n.title }}</span>
                          }
                        </div>
                      </td>
                      <td>
                        <span class="badge" [class]="'badge-' + n.status.toLowerCase()">{{ n.status | statusLabel }}</span>
                      </td>
                      <td class="actions-cell">
                        <button
                          type="button"
                          class="btn btn-sm"
                          (click)="$event.stopPropagation(); inspect(n)">
                          {{ 'notif.inspect' | t }}
                        </button>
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
              <p>{{ (unreadOnly() ? 'notif.emptyUnread' : 'notif.empty') | t }}</p>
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
      gap: 0.75rem;
      flex-wrap: wrap;
      padding: 0.9rem 1.25rem;
      background: var(--bg-toolbar);
      border-bottom: 1px solid var(--border-subtle);
    }

    .filter-switch {
      width: auto;
    }

    .notif-row {
      cursor: pointer;
    }

    .row-unread td {
      background: var(--brand-tint-soft);
    }

    .when-cell {
      display: inline-flex;
      align-items: center;
      gap: 0.45rem;
    }

    .unread-dot {
      width: 0.5rem;
      height: 0.5rem;
      border-radius: 999px;
      background: var(--brand-primary);
      flex-shrink: 0;
    }

    .summary-cell {
      max-width: 24rem;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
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
  readonly center = inject(NotificationCenterService);
  private readonly notifications = inject(NotificationsService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);
  private readonly i18n = inject(I18nService);

  readonly isClinical = computed(() => this.auth.hasRole('Doctor', 'Assistant'));

  result = signal<PagedResult<NotificationItem> | null>(null);
  loading = signal(false);
  loadError = signal('');
  unreadOnly = signal(false);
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
  private initialized = false;

  constructor() {
    effect(() => {
      const v = this.center.version();
      untracked(() => {
        if (this.initialized && this.isClinical() && v > 0) {
          this.load(this.page);
        }
      });
    });
  }

  ngOnInit(): void {
    this.initialized = true;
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

  setUnreadOnly(next: boolean): void {
    if (this.unreadOnly() === next) return;
    this.unreadOnly.set(next);
    this.page = 1;
    this.load(1);
  }

  inspect(n: NotificationItem): void {
    this.center.inspect(n);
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
    this.notifications.list({ unreadOnly: this.unreadOnly(), page, pageSize: 15 }).subscribe({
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
