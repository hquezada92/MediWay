import { CurrencyPipe } from '@angular/common';
import { Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { NotificationItem } from '../../core/api/api.models';
import { ClinicalDatePipe, NotificationKindPipe } from '../pipes/clinical-format.pipe';
import { StatusLabelPipe, TranslatePipe } from '../pipes/translate.pipe';
import { NotificationCenterService } from './notification-center.service';

@Component({
  selector: 'app-notification-drawer',
  standalone: true,
  imports: [
    CurrencyPipe,
    RouterLink,
    ClinicalDatePipe,
    NotificationKindPipe,
    StatusLabelPipe,
    TranslatePipe,
  ],
  host: {
    '(document:keydown.escape)': 'onEscape()',
  },
  template: `
    @if (center.drawerOpen()) {
      <div class="drawer-backdrop" (click)="center.closeDrawer()" aria-hidden="true"></div>

      <aside
        class="notif-drawer"
        role="dialog"
        aria-modal="true"
        aria-labelledby="notif-drawer-title">
        <div class="drawer-head">
          <div class="row">
            <h2 id="notif-drawer-title">{{ 'notif.title' | t }}</h2>
            @if (center.unreadCount() > 0) {
              <span class="badge badge-scheduled num">
                {{ 'notif.unreadBadge' | t: { count: center.unreadCount() } }}
              </span>
            }
          </div>
          <div class="row">
            @if (center.unreadCount() > 0) {
              <button
                type="button"
                class="btn btn-sm btn-ghost"
                [disabled]="center.markingAll()"
                (click)="center.markAllRead()">
                {{ 'notif.markAllRead' | t }}
              </button>
            }
            <button
              type="button"
              class="icon-close"
              (click)="center.closeDrawer()"
              [attr.aria-label]="'notif.closeDrawer' | t">
              &times;
            </button>
          </div>
        </div>

        <div class="drawer-filter">
          <div class="seg-switch" role="tablist">
            <button
              type="button"
              role="tab"
              class="seg-opt"
              [class.active]="center.filter() === 'all'"
              [attr.aria-selected]="center.filter() === 'all'"
              (click)="center.setFilter('all')">
              {{ 'notif.filterAll' | t }}
            </button>
            <button
              type="button"
              role="tab"
              class="seg-opt"
              [class.active]="center.filter() === 'unread'"
              [attr.aria-selected]="center.filter() === 'unread'"
              (click)="center.setFilter('unread')">
              {{ 'notif.filterUnread' | t }}
              @if (center.unreadCount() > 0) {
                ({{ center.unreadCount() }})
              }
            </button>
          </div>
        </div>

        <div class="drawer-body">
          @if (center.error()) {
            <p class="alert-error" role="alert">{{ center.error() }}</p>
          } @else if (center.loading()) {
            <div class="empty-state">
              <p>{{ 'notif.loading' | t }}</p>
            </div>
          } @else if (center.items().length) {
            <ul class="notif-list">
              @for (n of center.items(); track n.id) {
                <li>
                  <button
                    type="button"
                    class="notif-card"
                    [class.unread]="!n.isRead"
                    (click)="center.inspect(n)">
                    <div class="notif-card-top">
                      <span class="notif-kind-wrap">
                        @if (!n.isRead) {
                          <span class="unread-dot" aria-hidden="true"></span>
                        }
                        <span class="notif-kind">{{ n.kind | notificationKind }}</span>
                      </span>
                      <span class="badge" [class]="'badge-' + n.status.toLowerCase()">
                        {{ n.status | statusLabel }}
                      </span>
                    </div>

                    @if (n.patientName) {
                      <strong class="notif-patient truncate">{{ n.patientName }}</strong>
                    } @else {
                      <strong class="notif-patient truncate">{{ n.title }}</strong>
                    }

                    @if (n.paymentAmountCents != null) {
                      <div class="notif-context num">
                        <span class="payment-chip">
                          {{ n.paymentAmountCents / 100 | currency: (n.paymentCurrency || 'USD') }}
                          @if (n.paymentReference) { · {{ n.paymentReference }} }
                          @if (n.paymentStatus) { · {{ n.paymentStatus | statusLabel }} }
                        </span>
                      </div>
                    } @else if (n.appointmentScheduledAt) {
                      <div class="notif-context muted small num">
                        {{ n.appointmentScheduledAt | clinicalDate }}
                        @if (n.appointmentReason) { · {{ n.appointmentReason }} }
                      </div>
                    } @else {
                      <div class="notif-context muted small truncate">{{ n.body }}</div>
                    }

                    <div class="notif-card-foot muted small num">
                      <span>{{ n.createdAt | clinicalDate }}</span>
                      <span class="inspect-hint">{{ 'notif.inspect' | t }} &rsaquo;</span>
                    </div>
                  </button>
                </li>
              }
            </ul>
          } @else {
            <div class="empty-state">
              <p>{{ (center.filter() === 'unread' ? 'notif.emptyUnread' : 'notif.empty') | t }}</p>
            </div>
          }
        </div>

        <div class="drawer-foot">
          <a
            class="btn btn-sm full-link"
            routerLink="/notifications"
            (click)="center.closeDrawer()">
            {{ 'notif.viewAllLog' | t }}
          </a>
        </div>
      </aside>
    }

    @if (center.selected(); as n) {
      <div class="modal-backdrop" (click)="center.closeDetail()">
        <div
          class="detail-modal"
          role="dialog"
          aria-modal="true"
          aria-labelledby="notif-detail-title"
          (click)="$event.stopPropagation()">
          <div class="modal-head">
            <div class="row">
              <h2 id="notif-detail-title">{{ n.kind | notificationKind }}</h2>
              <span class="badge" [class]="'badge-' + n.status.toLowerCase()">
                {{ n.status | statusLabel }}
              </span>
            </div>
            <button
              type="button"
              class="icon-close"
              (click)="center.closeDetail()"
              [attr.aria-label]="'common.closeDialog' | t">
              &times;
            </button>
          </div>

          <div class="modal-body">
            <div class="detail-subject">
              <h3>{{ n.title }}</h3>
              <span class="muted small num">{{ n.createdAt | clinicalDate }}</span>
            </div>

            @if (n.status === 'Failed' && n.failedReason) {
              <div class="alert-error" role="alert">
                <strong>{{ 'notif.detail.failure' | t }}:</strong> {{ n.failedReason }}
              </div>
            }

            <dl class="detail-dl">
              @if (n.patientName) {
                <dt>{{ 'notif.detail.patient' | t }}</dt>
                <dd>
                  @if (n.patientId) {
                    <a
                      [routerLink]="['/history']"
                      [queryParams]="{ patientId: n.patientId, appointmentId: n.appointmentId || null }"
                      (click)="center.closeAll()">
                      {{ n.patientName }}
                    </a>
                  } @else {
                    {{ n.patientName }}
                  }
                </dd>
              }

              @if (n.doctorName) {
                <dt>{{ 'notif.detail.doctor' | t }}</dt>
                <dd>{{ n.doctorName }}</dd>
              }

              @if (n.appointmentId) {
                <dt>{{ 'notif.detail.appointment' | t }}</dt>
                <dd class="num">
                  <a [routerLink]="['/appointments', n.appointmentId]" (click)="center.closeAll()">
                    @if (n.appointmentScheduledAt) {
                      {{ n.appointmentScheduledAt | clinicalDate }}
                    } @else {
                      {{ 'notif.detail.openAppointment' | t }}
                    }
                  </a>
                  @if (n.appointmentStatus) {
                    <span class="badge inline-badge" [class]="'badge-' + n.appointmentStatus.toLowerCase()">
                      {{ n.appointmentStatus | statusLabel }}
                    </span>
                  }
                  @if (n.appointmentReason) {
                    <div class="muted small">{{ n.appointmentReason }}</div>
                  }
                </dd>
              }

              @if (n.paymentId || n.paymentAmountCents != null) {
                <dt>{{ 'notif.detail.payment' | t }}</dt>
                <dd class="num">
                  @if (n.paymentAmountCents != null) {
                    <strong>{{ n.paymentAmountCents / 100 | currency: (n.paymentCurrency || 'USD') }}</strong>
                  }
                  @if (n.paymentReference) {
                    <span class="mono"> · {{ n.paymentReference }}</span>
                  }
                  @if (n.paymentStatus) {
                    <span class="badge inline-badge" [class]="'badge-' + n.paymentStatus.toLowerCase()">
                      {{ n.paymentStatus | statusLabel }}
                    </span>
                  }
                  @if (n.paymentDescription) {
                    <div class="muted small">{{ n.paymentDescription }}</div>
                  }
                </dd>
              }

              <dt>{{ 'notif.detail.recipient' | t }}</dt>
              <dd>{{ n.recipientEmail || ('notif.detail.noRecipient' | t) }}</dd>

              <dt>{{ 'notif.detail.channel' | t }}</dt>
              <dd>{{ n.channel }}</dd>

              @if (n.sentAt) {
                <dt>{{ 'notif.detail.delivered' | t }}</dt>
                <dd class="num">{{ n.sentAt | clinicalDate }}</dd>
              }
            </dl>

            <div class="message-section">
              <span class="message-label">{{ 'notif.detail.message' | t }}</span>
              <p class="message-box">{{ n.body }}</p>
            </div>
          </div>

          <div class="modal-foot">
            <div class="row">
              @if (n.appointmentId) {
                <a
                  class="btn btn-sm btn-primary"
                  [routerLink]="['/appointments', n.appointmentId]"
                  (click)="center.closeAll()">
                  {{ 'notif.detail.openAppointment' | t }}
                </a>
              }
              @if (n.patientId) {
                <a
                  class="btn btn-sm"
                  [routerLink]="['/history']"
                  [queryParams]="{ patientId: n.patientId, appointmentId: n.appointmentId || null }"
                  (click)="center.closeAll()">
                  {{ 'notif.detail.openHistory' | t }}
                </a>
              }
              @if (n.paymentId) {
                <a
                  class="btn btn-sm"
                  routerLink="/billing"
                  (click)="center.closeAll()">
                  {{ 'notif.detail.openBilling' | t }}
                </a>
              }
            </div>
            <button type="button" class="btn btn-sm" (click)="center.closeDetail()">
              {{ 'common.close' | t }}
            </button>
          </div>
        </div>
      </div>
    }
  `,
  styles: `
    .drawer-backdrop {
      position: fixed;
      inset: 0;
      z-index: 120;
      background: var(--bg-backdrop);
    }

    .notif-drawer {
      position: fixed;
      top: 0;
      right: 0;
      bottom: 0;
      z-index: 130;
      width: min(27rem, 100vw);
      background: var(--bg-surface);
      border-left: 1px solid var(--border-subtle);
      box-shadow: var(--shadow-elevated);
      display: flex;
      flex-direction: column;
      overscroll-behavior: contain;
    }

    .drawer-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 0.5rem;
      padding: 0.95rem 1.1rem;
      border-bottom: 1px solid var(--border-subtle);
      background: var(--bg-toolbar);
    }

    .drawer-filter {
      padding: 0.65rem 1.1rem;
      border-bottom: 1px solid var(--border-subtle);
    }

    .drawer-body {
      flex: 1;
      overflow-y: auto;
      padding: 0.75rem;
      overscroll-behavior: contain;
    }

    .drawer-foot {
      padding: 0.75rem 1.1rem;
      border-top: 1px solid var(--border-subtle);
      background: var(--bg-toolbar);
    }

    .full-link {
      width: 100%;
    }

    .notif-list {
      list-style: none;
      margin: 0;
      padding: 0;
      display: grid;
      gap: 0.5rem;
    }

    .notif-card {
      width: 100%;
      text-align: left;
      display: grid;
      gap: 0.3rem;
      padding: 0.75rem 0.85rem;
      border-radius: var(--radius-md);
      border: 1px solid var(--border-subtle);
      background: var(--bg-surface);
      color: var(--ink-primary);
      font: inherit;
      cursor: pointer;
      touch-action: manipulation;
      transition: background-color 120ms ease, border-color 120ms ease;
    }

    .notif-card:hover {
      border-color: var(--brand-border);
      background: var(--bg-hover);
    }

    .notif-card.unread {
      background: var(--brand-tint-soft);
      border-color: var(--brand-border);
    }

    .notif-card-top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 0.5rem;
    }

    .notif-kind-wrap {
      display: inline-flex;
      align-items: center;
      gap: 0.4rem;
      min-width: 0;
    }

    .unread-dot {
      width: 0.5rem;
      height: 0.5rem;
      border-radius: 999px;
      background: var(--brand-primary);
      flex-shrink: 0;
    }

    .notif-kind {
      font-size: 0.75rem;
      font-weight: 600;
      color: var(--brand-ink);
    }

    .notif-patient {
      font-size: 0.9rem;
      color: var(--ink-primary);
    }

    .notif-context {
      font-size: 0.8125rem;
      min-width: 0;
    }

    .payment-chip {
      display: inline-flex;
      align-items: center;
      padding: 0.14rem 0.5rem;
      border-radius: var(--radius-sm);
      background: var(--bg-subtle);
      border: 1px solid var(--border-subtle);
      color: var(--ink-primary);
      font-size: 0.78rem;
      font-weight: 600;
    }

    .notif-card-foot {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 0.5rem;
      margin-top: 0.15rem;
    }

    .inspect-hint {
      color: var(--brand-ink);
      font-weight: 500;
    }

    .icon-close {
      background: none;
      border: 0;
      color: var(--ink-muted);
      font-size: 1.35rem;
      line-height: 1;
      padding: 0.2rem 0.4rem;
      border-radius: var(--radius-sm);
      cursor: pointer;
    }

    .icon-close:hover {
      background: var(--bg-subtle);
      color: var(--ink-primary);
    }

    .modal-backdrop {
      position: fixed;
      inset: 0;
      z-index: 160;
      background: var(--bg-backdrop);
      display: grid;
      place-items: center;
      padding: 1rem;
      overscroll-behavior: contain;
    }

    .detail-modal {
      width: 100%;
      max-width: 34rem;
      max-height: calc(100vh - 2rem);
      overflow-y: auto;
      overscroll-behavior: contain;
      background: var(--bg-surface);
      border: 1px solid var(--border-subtle);
      border-radius: var(--radius-lg);
      box-shadow: var(--shadow-elevated);
    }

    .modal-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 0.75rem;
      padding: 1rem 1.25rem;
      border-bottom: 1px solid var(--border-subtle);
      background: var(--bg-toolbar);
    }

    .modal-body {
      padding: 1.15rem 1.25rem;
      display: grid;
      gap: 1rem;
    }

    .detail-subject {
      display: grid;
      gap: 0.2rem;
    }

    .detail-subject h3 {
      font-size: 1rem;
      color: var(--ink-primary);
    }

    .detail-dl {
      display: grid;
      grid-template-columns: 7.5rem minmax(0, 1fr);
      gap: 0.55rem 0.9rem;
      margin: 0;
      font-size: 0.875rem;
      padding: 0.85rem 1rem;
      border-radius: var(--radius-md);
      background: var(--bg-toolbar);
      border: 1px solid var(--border-subtle);
    }

    .detail-dl dt {
      font-weight: 600;
      color: var(--ink-muted);
    }

    .detail-dl dd {
      margin: 0;
      color: var(--ink-primary);
    }

    .inline-badge {
      margin-left: 0.45rem;
    }

    .message-section {
      display: grid;
      gap: 0.35rem;
    }

    .message-label {
      font-size: 0.8rem;
      font-weight: 600;
      color: var(--ink-muted);
    }

    .message-box {
      padding: 0.8rem 0.95rem;
      border-radius: var(--radius-md);
      background: var(--bg-toolbar);
      border: 1px solid var(--border-subtle);
      border-left: 3px solid var(--brand-ink);
      white-space: pre-wrap;
      font-size: 0.875rem;
      color: var(--ink-primary);
      line-height: 1.55;
    }

    .modal-foot {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 0.65rem;
      flex-wrap: wrap;
      padding: 0.9rem 1.25rem;
      background: var(--bg-toolbar);
      border-top: 1px solid var(--border-subtle);
    }

    @media (max-width: 540px) {
      .detail-dl {
        grid-template-columns: 1fr;
        gap: 0.2rem;
      }

      .detail-dl dd {
        margin-bottom: 0.45rem;
      }
    }
  `,
})
export class NotificationDrawer {
  readonly center = inject(NotificationCenterService);

  onEscape(): void {
    if (this.center.selected()) {
      this.center.closeDetail();
    } else if (this.center.drawerOpen()) {
      this.center.closeDrawer();
    }
  }
}
