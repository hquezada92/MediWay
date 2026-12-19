import { CurrencyPipe } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Subscription, forkJoin, of } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { Appointment, AuditLogItem, NotificationItem, Patient, Payment, Tenant } from '../../core/api/api.models';
import { AppointmentsService } from '../../core/api/appointments.service';
import { AdminService, BillingService } from '../../core/api/billing.service';
import { NotificationsService } from '../../core/api/history.service';
import { PatientsService } from '../../core/api/patients.service';
import { AuthService } from '../../core/auth/auth.service';
import { I18nService } from '../../core/i18n/i18n.service';
import { ClinicalDatePipe, NotificationKindPipe } from '../../shared/pipes/clinical-format.pipe';
import { StatusLabelPipe, TranslatePipe } from '../../shared/pipes/translate.pipe';
import { AppointmentCalendar } from '../../shared/ui/appointment-calendar';

type AuditWindow = '24h' | '7d' | '30d';

function windowStartIso(window: AuditWindow): string {
  const hours = window === '24h' ? 24 : window === '7d' ? 24 * 7 : 24 * 30;
  return new Date(Date.now() - hours * 60 * 60 * 1000).toISOString();
}

@Component({
  selector: 'app-home',
  standalone: true,
  imports: [
    CurrencyPipe,
    FormsModule,
    RouterLink,
    ClinicalDatePipe,
    NotificationKindPipe,
    TranslatePipe,
    StatusLabelPipe,
    AppointmentCalendar,
  ],
  template: `
    <main class="page">
      <div class="page-header">
        <div class="page-heading">
          <h1>{{ greeting() }}</h1>
          <p class="page-subtitle">{{ todayLabel() }}</p>
        </div>
        <div class="page-actions">
          @if (isClinical()) {
            <a class="btn" routerLink="/patients/new">{{ 'home.addPatient' | t }}</a>
            <a class="btn btn-primary" routerLink="/appointments/new">{{ 'home.scheduleAppointment' | t }}</a>
          } @else if (isTenantAdmin()) {
            <a class="btn" routerLink="/audit-logs">{{ 'home.viewAuditTrail' | t }}</a>
            <a class="btn btn-primary" routerLink="/users">{{ 'home.manageAccounts' | t }}</a>
          } @else {
            <a class="btn" routerLink="/users">{{ 'home.manageAccounts' | t }}</a>
            <a class="btn btn-primary" routerLink="/tenants">{{ 'home.manageClinics' | t }}</a>
          }
        </div>
      </div>

      @if (loading()) {
        <div class="surface surface-pad">
          <p class="muted">{{ 'home.loading' | t }}</p>
        </div>
      } @else if (isClinical()) {
        <section class="metrics" aria-label="Clinic overview">
          <div class="metric surface">
            <span class="metric-label">{{ 'home.metric.patients' | t }}</span>
            <strong class="metric-value num">{{ patientCount() }}</strong>
            <a class="metric-link" routerLink="/patients">{{ 'home.metric.patientsLink' | t }}</a>
          </div>
          <div class="metric surface">
            <span class="metric-label">{{ 'home.metric.scheduled' | t }}</span>
            <strong class="metric-value num">{{ scheduledCount() }}</strong>
            <a class="metric-link" routerLink="/appointments">{{ 'home.metric.scheduledLink' | t }}</a>
          </div>
          <div class="metric surface">
            <span class="metric-label">{{ 'home.metric.pendingBalance' | t }}</span>
            <strong class="metric-value num">{{ pendingTotalCents() / 100 | currency: 'USD' }}</strong>
            <a class="metric-link" routerLink="/billing">{{ 'home.metric.pendingBalanceLink' | t }}</a>
          </div>
        </section>

        <app-appointment-calendar />

        <div class="home-grid">
          <section class="surface" aria-labelledby="upcoming-heading">
            <div class="section-head">
              <h2 id="upcoming-heading">{{ 'home.upcoming' | t }}</h2>
              <a class="btn btn-sm btn-ghost" routerLink="/appointments">{{ 'common.seeAll' | t }}</a>
            </div>

            @if (upcomingAppointments().length) {
              <div class="table-wrap">
                <table class="data-table">
                  <thead>
                    <tr>
                      <th>{{ 'common.when' | t }}</th>
                      <th>{{ 'common.patient' | t }}</th>
                      <th>{{ 'common.status' | t }}</th>
                      <th></th>
                    </tr>
                  </thead>
                  <tbody>
                    @for (a of upcomingAppointments(); track a.id) {
                      <tr>
                        <td class="num">
                          <a [routerLink]="['/appointments', a.id]">{{ a.scheduledAt | clinicalDate }}</a>
                          @if (a.reason) {
                            <div class="muted small truncate reason-cell">{{ a.reason }}</div>
                          }
                        </td>
                        <td>{{ patientName(a.patientId) }}</td>
                        <td>
                          <span class="badge" [class]="'badge-' + a.status.toLowerCase()">{{ a.status | statusLabel }}</span>
                        </td>
                        <td class="actions-cell">
                          <a class="btn btn-sm" [routerLink]="['/appointments', a.id]">{{ 'common.open' | t }}</a>
                        </td>
                      </tr>
                    }
                  </tbody>
                </table>
              </div>
            } @else {
              <div class="empty-state">
                <p>{{ 'home.noUpcoming' | t }}</p>
                <a class="btn btn-sm btn-primary" routerLink="/appointments/new">{{ 'home.scheduleAppointment' | t }}</a>
              </div>
            }
          </section>

          <section class="surface" aria-labelledby="activity-heading">
            <div class="section-head">
              <h2 id="activity-heading">{{ 'home.recentNotifications' | t }}</h2>
              <a class="btn btn-sm btn-ghost" routerLink="/notifications">{{ 'common.seeAll' | t }}</a>
            </div>

            @if (recentNotifications().length) {
              <ul class="activity-list">
                @for (n of recentNotifications(); track n.id) {
                  <li class="activity-item">
                    <div class="activity-top">
                      <span class="activity-title">{{ n.title }}</span>
                      <span class="badge" [class]="'badge-' + n.status.toLowerCase()">{{ n.status | statusLabel }}</span>
                    </div>
                    <div class="muted small num">
                      {{ n.kind | notificationKind }} · {{ n.createdAt | clinicalDate }}
                    </div>
                  </li>
                }
              </ul>
            } @else {
              <div class="empty-state">
                <p>{{ 'home.noNotifications' | t }}</p>
              </div>
            }
          </section>
        </div>
      } @else {
        <section class="metrics" [attr.aria-label]="(isTenantAdmin() ? 'brand.subtitle.tenantAdmin' : 'brand.subtitle.platform') | t">
          @if (isAppAdmin()) {
            <div class="metric surface">
              <span class="metric-label">{{ 'home.metric.clinics' | t }}</span>
              <strong class="metric-value num">{{ tenantCount() }}</strong>
              <a class="metric-link" routerLink="/tenants">{{ 'home.metric.clinicsLink' | t }}</a>
            </div>
          }
          <div class="metric surface">
            <span class="metric-label">{{ (isAppAdmin() ? 'home.metric.allAccounts' : 'home.metric.clinicAccounts') | t }}</span>
            <strong class="metric-value num">{{ userCount() }}</strong>
            <a class="metric-link" routerLink="/users">{{ 'home.metric.accountsLink' | t }}</a>
          </div>
          <div class="metric surface">
            <span class="metric-label">{{ 'home.metric.audits24h' | t }}</span>
            <strong class="metric-value num">{{ audit24hCount() }}</strong>
            <a class="metric-link" routerLink="/audit-logs" [queryParams]="auditLinkParams()">{{ 'home.metric.auditsLink' | t }}</a>
          </div>
          @if (isTenantAdmin()) {
            <div class="metric surface">
              <span class="metric-label">{{ 'home.metric.templates' | t }}</span>
              <strong class="metric-value">{{ 'home.metric.templatesValue' | t }}</strong>
              <a class="metric-link" routerLink="/notifications">{{ 'home.metric.templatesLink' | t }}</a>
            </div>
          }
        </section>

        <section class="surface" aria-labelledby="recent-audit-heading">
          <div class="section-head audit-head">
            <div class="row">
              <h2 id="recent-audit-heading">{{ 'home.recentAudit' | t }}</h2>
              @if (loadingAudits()) {
                <span class="muted small">{{ 'common.updating' | t }}</span>
              }
            </div>
            <div class="audit-controls">
              @if (isAppAdmin()) {
                <label class="sr-only" for="home-audit-scope">{{ 'audit.clinic' | t }}</label>
                <select
                  id="home-audit-scope"
                  class="compact-select"
                  name="auditScope"
                  [(ngModel)]="auditScope"
                  (ngModelChange)="loadRecentAudits()">
                  <option value="">{{ 'common.allClinics' | t }}</option>
                  <option value="__platform__">{{ 'common.platformOnly' | t }}</option>
                  @for (t of tenants(); track t.id) {
                    <option [value]="t.id">{{ t.name }}</option>
                  }
                </select>
              }
              <label class="sr-only" for="home-audit-window">{{ 'home.window.7d' | t }}</label>
              <select
                id="home-audit-window"
                class="compact-select"
                name="auditWindow"
                [(ngModel)]="auditWindow"
                (ngModelChange)="loadRecentAudits()">
                <option value="24h">{{ 'home.window.24h' | t }}</option>
                <option value="7d">{{ 'home.window.7d' | t }}</option>
                <option value="30d">{{ 'home.window.30d' | t }}</option>
              </select>
              <a class="btn btn-sm btn-ghost" routerLink="/audit-logs" [queryParams]="auditLinkParams()">
                {{ 'home.viewFullTrail' | t }}
              </a>
            </div>
          </div>

          @if (recentAudits().length) {
            <div class="table-wrap">
              <table class="data-table">
                <thead>
                  <tr>
                    <th>{{ 'common.when' | t }}</th>
                    <th>{{ 'audit.col.actor' | t }}</th>
                    <th>{{ 'audit.action' | t }}</th>
                    <th>{{ 'audit.col.entity' | t }}</th>
                    @if (isAppAdmin() && !auditScope) {
                      <th>{{ 'audit.clinic' | t }}</th>
                    }
                  </tr>
                </thead>
                <tbody>
                  @for (ev of recentAudits(); track ev.id) {
                    <tr>
                      <td class="num muted">{{ ev.occurredAt | clinicalDate }}</td>
                      <td>{{ ev.actorEmail ?? ('common.system' | t) }}</td>
                      <td><span class="badge" [class]="auditBadgeClass(ev.action)">{{ ev.action }}</span></td>
                      <td class="muted">{{ ev.entityType }}</td>
                      @if (isAppAdmin() && !auditScope) {
                        <td class="muted">{{ ev.tenantId ? tenantName(ev.tenantId) : ('common.platform' | t) }}</td>
                      }
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          } @else if (!loadingAudits()) {
            <div class="empty-state">
              <p>{{ 'home.noAuditSelection' | t }}</p>
            </div>
          }
        </section>
      }
    </main>
  `,
  styles: `
    .metrics {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 1rem;
    }

    .metric {
      padding: 1.15rem 1.25rem;
      display: grid;
      gap: 0.35rem;
    }

    .metric-label {
      font-size: 0.8125rem;
      font-weight: 600;
      color: var(--ink-muted);
    }

    .metric-value {
      font-size: 1.75rem;
      font-weight: 600;
      line-height: 1.2;
      color: var(--ink-primary);
      letter-spacing: -0.02em;
    }

    .metric-link {
      margin-top: 0.2rem;
      font-size: 0.8125rem;
      font-weight: 500;
      text-decoration: none;
    }

    .metric-link:hover {
      text-decoration: underline;
    }

    .home-grid {
      display: grid;
      grid-template-columns: 1.35fr 1fr;
      gap: 1rem;
      align-items: start;
    }

    .section-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 0.75rem;
      flex-wrap: wrap;
      padding: 0.85rem 1.25rem;
      border-bottom: 1px solid var(--border-subtle);
      background: var(--bg-toolbar);
    }

    .audit-controls {
      display: flex;
      align-items: center;
      gap: 0.55rem;
      flex-wrap: wrap;
    }

    .compact-select {
      width: auto;
      min-width: 9.5rem;
      height: 2.05rem;
      padding: 0.25rem 0.6rem;
      font-size: 0.8125rem;
    }

    .reason-cell {
      max-width: 16rem;
    }

    .activity-list {
      list-style: none;
      margin: 0;
      padding: 0;
    }

    .activity-item {
      padding: 0.85rem 1.25rem;
      border-bottom: 1px solid var(--border-subtle);
      display: grid;
      gap: 0.25rem;
    }

    .activity-item:last-child {
      border-bottom: 0;
    }

    .activity-top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 0.6rem;
    }

    .activity-title {
      font-size: 0.875rem;
      font-weight: 500;
      color: var(--ink-primary);
      min-width: 0;
    }

    @media (max-width: 960px) {
      .metrics,
      .home-grid {
        grid-template-columns: 1fr;
      }
    }
  `,
})
export class Home implements OnInit {
  readonly auth = inject(AuthService);
  private readonly i18n = inject(I18nService);
  private readonly patientsSvc = inject(PatientsService);
  private readonly appointmentsSvc = inject(AppointmentsService);
  private readonly billingSvc = inject(BillingService);
  private readonly notificationsSvc = inject(NotificationsService);
  private readonly adminSvc = inject(AdminService);

  readonly todayLabel = computed(() => {
    const locale = this.i18n.locale();
    const formatted = new Intl.DateTimeFormat(locale, {
      weekday: 'long',
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    }).format(new Date());
    return formatted.charAt(0).toLocaleUpperCase(locale) + formatted.slice(1);
  });

  readonly isAppAdmin = computed(() => this.auth.hasRole('AppAdmin'));
  readonly isTenantAdmin = computed(() => this.auth.hasRole('TenantAdmin'));
  readonly isClinical = computed(() => this.auth.hasRole('Doctor', 'Assistant'));

  readonly loading = signal(true);
  readonly loadingAudits = signal(false);
  readonly patientCount = signal(0);
  readonly upcomingAppointments = signal<Appointment[]>([]);
  readonly scheduledCount = signal(0);
  readonly pendingTotalCents = signal(0);
  readonly recentNotifications = signal<NotificationItem[]>([]);
  readonly tenants = signal<Tenant[]>([]);
  readonly tenantCount = signal(0);
  readonly userCount = signal(0);
  readonly audit24hCount = signal(0);
  readonly recentAudits = signal<AuditLogItem[]>([]);

  auditScope = '';
  auditWindow: AuditWindow = '7d';

  private patientMap = new Map<string, string>();
  private tenantMap = new Map<string, string>();
  private auditSub?: Subscription;

  greeting(): string {
    const user = this.auth.user();
    const display = user?.name || user?.email?.split('@')[0] || '';
    return display ? this.i18n.t('home.welcome', { name: display }) : this.i18n.t('home.overview');
  }

  patientName(id: string): string {
    return this.patientMap.get(id) ?? this.i18n.t('common.patient');
  }

  tenantName(id: string): string {
    return this.tenantMap.get(id) ?? id.slice(0, 8);
  }

  auditBadgeClass(action: string): string {
    const lower = action.toLowerCase();
    if (lower.includes('fail') || lower.includes('delete') || lower.includes('cancel')) return 'badge-failed';
    if (lower.includes('create') || lower.includes('login') || lower.includes('paid')) return 'badge-active';
    if (lower.includes('update') || lower.includes('reschedule')) return 'badge-pending';
    return 'badge-archived';
  }

  auditLinkParams(): Record<string, string | null> {
    return {
      scope: this.auditScope || null,
      window: this.auditWindow,
    };
  }

  ngOnInit(): void {
    if (this.isClinical()) {
      forkJoin({
        patients: this.patientsSvc.list({ pageSize: 100 }).pipe(catchError(() => of(null))),
        appointments: this.appointmentsSvc.list({ page: 1, pageSize: 20 }).pipe(catchError(() => of(null))),
        payments: this.billingSvc.list({ page: 1, pageSize: 50 }).pipe(catchError(() => of(null))),
        notifications: this.notificationsSvc.list({ page: 1, pageSize: 6 }).pipe(catchError(() => of(null))),
      }).subscribe(({ patients, appointments, payments, notifications }) => {
        if (patients) {
          this.patientCount.set(patients.totalCount);
          this.patientMap = new Map(patients.items.map((p: Patient) => [p.id, `${p.lastName}, ${p.firstName}`]));
        }
        if (appointments) {
          const scheduled = appointments.items.filter((a) => a.status === 'Scheduled');
          this.scheduledCount.set(scheduled.length);
          this.upcomingAppointments.set(scheduled.slice(0, 6));
        }
        if (payments) {
          const pending = payments.items
            .filter((p: Payment) => p.status === 'Pending')
            .reduce((sum: number, p: Payment) => sum + p.amountCents, 0);
          this.pendingTotalCents.set(pending);
        }
        if (notifications) {
          this.recentNotifications.set(notifications.items);
        }
        this.loading.set(false);
      });
    } else {
      forkJoin({
        tenants: this.isAppAdmin()
          ? this.adminSvc.listTenants({ page: 1, pageSize: 100 }).pipe(catchError(() => of(null)))
          : of(null),
        users: this.adminSvc.listUsers({ page: 1, pageSize: 1 }).pipe(catchError(() => of(null))),
        // Time-bounded 24h count uses OccurredAt DESC index instead of full-table COUNT(*).
        audits24h: this.adminSvc
          .listAuditLogs({ from: windowStartIso('24h'), pageSize: 1, includeTotal: true })
          .pipe(catchError(() => of(null))),
        recent: this.adminSvc
          .listAuditLogs({ from: windowStartIso(this.auditWindow), pageSize: 8, includeTotal: false })
          .pipe(catchError(() => of(null))),
      }).subscribe(({ tenants, users, audits24h, recent }) => {
        if (tenants) {
          this.tenants.set(tenants.items);
          this.tenantCount.set(tenants.totalCount);
          this.tenantMap = new Map(tenants.items.map((t) => [t.id, t.name]));
        }
        if (users) this.userCount.set(users.totalCount);
        if (audits24h && audits24h.totalCount >= 0) this.audit24hCount.set(audits24h.totalCount);
        if (recent) this.recentAudits.set(recent.items);
        this.loading.set(false);
      });
    }
  }

  loadRecentAudits(): void {
    this.auditSub?.unsubscribe();
    this.loadingAudits.set(true);
    const platformOnly = this.auditScope === '__platform__';
    const tenantId = !platformOnly && this.auditScope ? this.auditScope : undefined;

    this.auditSub = this.adminSvc
      .listAuditLogs({
        tenantId,
        platformOnly,
        from: windowStartIso(this.auditWindow),
        pageSize: 8,
        includeTotal: false,
      })
      .pipe(catchError(() => of(null)))
      .subscribe((res) => {
        if (res) this.recentAudits.set(res.items);
        this.loadingAudits.set(false);
      });
  }
}
