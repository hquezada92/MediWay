import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { Subscription } from 'rxjs';
import { AuditLogItem, Tenant } from '../../core/api/api.models';
import { AdminService } from '../../core/api/billing.service';
import { AuthService } from '../../core/auth/auth.service';
import { I18nService } from '../../core/i18n/i18n.service';
import { TranslationKey } from '../../core/i18n/translations.en';
import { ClinicalDatePipe } from '../../shared/pipes/clinical-format.pipe';
import { TranslatePipe } from '../../shared/pipes/translate.pipe';

type TimePreset = '24h' | '7d' | '30d' | 'all' | 'custom';

function presetFromIso(preset: TimePreset): string | undefined {
  if (preset === '24h') return new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  if (preset === '7d') return new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
  if (preset === '30d') return new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
  return undefined;
}

@Component({
  selector: 'app-audit-logs',
  standalone: true,
  imports: [FormsModule, ClinicalDatePipe, TranslatePipe],
  template: `
    <main class="page">
      <div class="page-header">
        <div class="page-heading">
          <h1>{{ 'audit.title' | t }}</h1>
          <p class="page-subtitle">
            {{ (auth.hasRole('AppAdmin') ? 'audit.subtitle.appAdmin' : 'audit.subtitle.tenantAdmin') | t }}
          </p>
        </div>
        <div class="preset-group" role="group" aria-label="Time range presets">
          @for (p of presets; track p.key) {
            <button
              type="button"
              class="btn btn-sm"
              [class.btn-primary]="preset() === p.key"
              [attr.aria-pressed]="preset() === p.key"
              (click)="selectPreset(p.key)">
              {{ p.labelKey | t }}
            </button>
          }
        </div>
      </div>

      @if (error()) {
        <p class="alert-error" role="alert" aria-live="polite">{{ error() }}</p>
      }

      <section class="surface" aria-label="Audit trail">
        <div class="toolbar">
          @if (auth.hasRole('AppAdmin')) {
            <div class="field filter-sm">
              <label for="al-scope">{{ 'audit.clinic' | t }}</label>
              <select id="al-scope" name="scope" [(ngModel)]="scope" (ngModelChange)="applyFilters()">
                <option value="">{{ 'common.allClinics' | t }}</option>
                <option value="__platform__">{{ 'common.platformOnly' | t }}</option>
                @for (t of tenants(); track t.id) {
                  <option [value]="t.id">{{ t.name }}</option>
                }
              </select>
            </div>
          }
          <div class="field filter-sm">
            <label for="al-entity">{{ 'audit.entityType' | t }}</label>
            <input
              id="al-entity"
              name="entityType"
              [(ngModel)]="entityType"
              (ngModelChange)="onTextFilter()"
              [placeholder]="'audit.entityPlaceholder' | t"
              autocomplete="off"
              spellcheck="false" />
          </div>
          <div class="field filter-sm">
            <label for="al-action">{{ 'audit.action' | t }}</label>
            <input
              id="al-action"
              name="action"
              [(ngModel)]="action"
              (ngModelChange)="onTextFilter()"
              [placeholder]="'audit.actionPlaceholder' | t"
              autocomplete="off"
              spellcheck="false" />
          </div>
          <div class="field filter-date">
            <label for="al-from">{{ 'common.from' | t }}</label>
            <input id="al-from" type="date" name="from" [(ngModel)]="from" (ngModelChange)="onCustomDate()" />
          </div>
          <div class="field filter-date">
            <label for="al-to">{{ 'common.to' | t }}</label>
            <input id="al-to" type="date" name="to" [(ngModel)]="to" (ngModelChange)="onCustomDate()" />
          </div>
          @if (hasCustomFilters()) {
            <button type="button" class="btn btn-sm btn-ghost" (click)="clearFilters()">{{ 'common.reset' | t }}</button>
          }
        </div>

        @if (loading()) {
          <div class="empty-state">
            <p>{{ 'audit.loading' | t }}</p>
          </div>
        } @else if (items().length) {
          <div class="table-wrap">
            <table class="data-table">
              <thead>
                <tr>
                  <th>{{ 'common.when' | t }}</th>
                  <th>{{ 'audit.col.actor' | t }}</th>
                  <th>{{ 'audit.action' | t }}</th>
                  <th>{{ 'audit.col.entity' | t }}</th>
                  @if (auth.hasRole('AppAdmin') && !scope) {
                    <th>{{ 'audit.clinic' | t }}</th>
                  }
                  <th>{{ 'audit.col.details' | t }}</th>
                </tr>
              </thead>
              <tbody>
                @for (row of items(); track row.id) {
                  <tr>
                    <td class="num muted">{{ row.occurredAt | clinicalDate }}</td>
                    <td>
                      <div>{{ row.actorEmail ?? ('common.system' | t) }}</div>
                      @if (row.ipAddress) {
                        <div class="muted small mono">{{ row.ipAddress }}</div>
                      }
                    </td>
                    <td>
                      <span class="badge" [class]="actionBadgeClass(row.action)">{{ row.action }}</span>
                    </td>
                    <td>
                      <div>{{ row.entityType }}</div>
                      @if (row.entityId) {
                        <div class="muted small mono">{{ row.entityId.slice(0, 8) }}</div>
                      }
                    </td>
                    @if (auth.hasRole('AppAdmin') && !scope) {
                      <td class="muted">{{ row.tenantId ? tenantName(row.tenantId) : ('common.platform' | t) }}</td>
                    }
                    <td class="muted small details-cell">
                      @if (row.changedFields) {
                        <div class="mono">{{ row.changedFields }}</div>
                      }
                      @if (row.details) {
                        <div>{{ row.details }}</div>
                      }
                      @if (!row.changedFields && !row.details) {
                        <span>—</span>
                      }
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>

          <div class="pager">
            <span class="muted num">
              {{ 'audit.pageShowing' | t: { page: pageIndex() + 1, count: items().length } }}
            </span>
            <div class="row">
              <button type="button" class="btn btn-sm" [disabled]="pageIndex() === 0" (click)="prevPage()">
                {{ 'common.previous' | t }}
              </button>
              <button type="button" class="btn btn-sm" [disabled]="!hasNext()" (click)="nextPage()">
                {{ 'common.next' | t }}
              </button>
            </div>
          </div>
        } @else {
          <div class="empty-state">
            <p>{{ 'audit.empty' | t }}</p>
            @if (preset() !== 'all') {
              <button type="button" class="btn btn-sm" (click)="selectPreset('all')">{{ 'audit.searchAllTime' | t }}</button>
            } @else if (hasCustomFilters()) {
              <button type="button" class="btn btn-sm" (click)="clearFilters()">{{ 'audit.resetFilters' | t }}</button>
            }
          </div>
        }
      </section>
    </main>
  `,
  styles: `
    .preset-group {
      display: inline-flex;
      align-items: center;
      gap: 0.35rem;
      flex-wrap: wrap;
    }

    .filter-sm {
      width: min(12rem, 100%);
    }

    .filter-date {
      width: 10rem;
    }

    .details-cell {
      max-width: 18rem;
      overflow-wrap: anywhere;
    }
  `,
})
export class AuditLogs implements OnInit {
  readonly auth = inject(AuthService);
  private readonly admin = inject(AdminService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly i18n = inject(I18nService);

  readonly presets: { key: Exclude<TimePreset, 'custom'>; labelKey: TranslationKey }[] = [
    { key: '24h', labelKey: 'audit.preset.24h' },
    { key: '7d', labelKey: 'audit.preset.7d' },
    { key: '30d', labelKey: 'audit.preset.30d' },
    { key: 'all', labelKey: 'audit.preset.all' },
  ];

  tenants = signal<Tenant[]>([]);
  items = signal<AuditLogItem[]>([]);
  loading = signal(false);
  error = signal('');
  preset = signal<TimePreset>('7d');
  pageIndex = signal(0);
  hasNext = signal(false);

  scope = '';
  entityType = '';
  action = '';
  from = '';
  to = '';

  private cursorStack: (string | undefined)[] = [undefined];
  private nextCursor: string | null = null;
  private tenantMap = new Map<string, string>();
  private debounce?: ReturnType<typeof setTimeout>;
  private activeSub?: Subscription;

  ngOnInit(): void {
    const qp = this.route.snapshot.queryParamMap;
    this.scope = qp.get('scope') ?? qp.get('tenantId') ?? '';
    this.entityType = qp.get('entityType') ?? '';
    this.action = qp.get('action') ?? '';
    this.from = qp.get('from') ?? '';
    this.to = qp.get('to') ?? '';

    const w = qp.get('window') as TimePreset | null;
    if (this.from || this.to) {
      this.preset.set('custom');
    } else if (w && ['24h', '7d', '30d', 'all'].includes(w)) {
      this.preset.set(w);
    } else {
      this.preset.set('7d');
    }

    if (this.auth.hasRole('AppAdmin')) {
      this.admin.listTenants({ pageSize: 100 }).subscribe((r) => {
        this.tenants.set(r.items);
        this.tenantMap = new Map(r.items.map((t) => [t.id, t.name]));
      });
    }

    this.resetAndLoad();
  }

  hasCustomFilters(): boolean {
    return Boolean(this.scope || this.entityType.trim() || this.action.trim() || this.from || this.to || this.preset() !== '7d');
  }

  tenantName(id: string): string {
    return this.tenantMap.get(id) ?? id.slice(0, 8);
  }

  actionBadgeClass(action: string): string {
    const lower = action.toLowerCase();
    if (lower.includes('fail') || lower.includes('delete') || lower.includes('cancel')) return 'badge-failed';
    if (lower.includes('create') || lower.includes('login') || lower.includes('paid')) return 'badge-active';
    if (lower.includes('update') || lower.includes('reschedule')) return 'badge-pending';
    return 'badge-archived';
  }

  selectPreset(key: Exclude<TimePreset, 'custom'>): void {
    this.preset.set(key);
    this.from = '';
    this.to = '';
    this.applyFilters();
  }

  onCustomDate(): void {
    this.preset.set(this.from || this.to ? 'custom' : '7d');
    this.applyFilters();
  }

  onTextFilter(): void {
    clearTimeout(this.debounce);
    this.debounce = setTimeout(() => this.applyFilters(), 300);
  }

  applyFilters(): void {
    this.syncUrl();
    this.resetAndLoad();
  }

  clearFilters(): void {
    this.scope = '';
    this.entityType = '';
    this.action = '';
    this.from = '';
    this.to = '';
    this.preset.set('7d');
    this.syncUrl();
    this.resetAndLoad();
  }

  nextPage(): void {
    if (!this.hasNext() || !this.nextCursor) return;
    const nextIdx = this.pageIndex() + 1;
    this.cursorStack[nextIdx] = this.nextCursor;
    this.pageIndex.set(nextIdx);
    this.fetchPage(this.nextCursor);
  }

  prevPage(): void {
    const prevIdx = this.pageIndex() - 1;
    if (prevIdx < 0) return;
    this.pageIndex.set(prevIdx);
    this.fetchPage(this.cursorStack[prevIdx]);
  }

  private resetAndLoad(): void {
    this.cursorStack = [undefined];
    this.nextCursor = null;
    this.pageIndex.set(0);
    this.fetchPage(undefined);
  }

  private fetchPage(cursor: string | undefined): void {
    this.activeSub?.unsubscribe();
    this.loading.set(true);
    this.error.set('');

    const platformOnly = this.auth.hasRole('AppAdmin') && this.scope === '__platform__';
    const tenantId = this.auth.hasRole('AppAdmin') && !platformOnly && this.scope ? this.scope : undefined;
    const effectiveFrom = this.from ? new Date(this.from).toISOString() : presetFromIso(this.preset());
    const effectiveTo = this.to ? new Date(this.to + 'T23:59:59Z').toISOString() : undefined;

    // Keyset cursor pagination + includeTotal=false keeps reads O(log N) even at millions of rows.
    this.activeSub = this.admin
      .listAuditLogs({
        tenantId,
        platformOnly,
        entityType: this.entityType.trim() || undefined,
        action: this.action.trim() || undefined,
        from: effectiveFrom,
        to: effectiveTo,
        cursor,
        includeTotal: false,
        pageSize: 25,
      })
      .subscribe({
        next: (r) => {
          this.items.set(r.items);
          this.hasNext.set(r.hasNext);
          this.nextCursor = r.nextCursor ?? null;
          this.loading.set(false);
        },
        error: () => {
          this.loading.set(false);
          this.error.set(this.i18n.t('audit.loadError'));
        },
      });
  }

  private syncUrl(): void {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: {
        scope: this.scope || null,
        window: this.preset() !== 'custom' && this.preset() !== '7d' ? this.preset() : null,
        entityType: this.entityType.trim() || null,
        action: this.action.trim() || null,
        from: this.from || null,
        to: this.to || null,
      },
      replaceUrl: true,
    });
  }
}
