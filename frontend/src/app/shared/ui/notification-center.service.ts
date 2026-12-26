import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { Subscription, interval } from 'rxjs';
import { NotificationItem } from '../../core/api/api.models';
import { NotificationsService } from '../../core/api/history.service';
import { AuthService } from '../../core/auth/auth.service';
import { I18nService } from '../../core/i18n/i18n.service';
import { ToastService } from './toast.service';

export type NotificationFilter = 'all' | 'unread';

@Injectable({ providedIn: 'root' })
export class NotificationCenterService {
  private readonly api = inject(NotificationsService);
  private readonly auth = inject(AuthService);
  private readonly toast = inject(ToastService);
  private readonly i18n = inject(I18nService);

  readonly canReadNotifications = computed(
    () => this.auth.isAuthenticated() && this.auth.hasRole('Doctor', 'Assistant'),
  );

  readonly unreadCount = signal(0);
  readonly drawerOpen = signal(false);
  readonly items = signal<NotificationItem[]>([]);
  readonly loading = signal(false);
  readonly error = signal('');
  readonly filter = signal<NotificationFilter>('all');
  readonly selected = signal<NotificationItem | null>(null);
  readonly markingAll = signal(false);

  /** Incremented whenever read state changes so pages (e.g. /notifications) can stay in sync. */
  readonly version = signal(0);

  private pollSub?: Subscription;

  constructor() {
    effect(() => {
      const enabled = this.canReadNotifications();
      untracked(() => {
        this.stopPolling();
        if (enabled) {
          this.refreshUnreadCount();
          this.pollSub = interval(30_000).subscribe(() => this.refreshUnreadCount());
        } else {
          this.unreadCount.set(0);
          this.items.set([]);
          this.drawerOpen.set(false);
          this.selected.set(null);
        }
      });
    });
  }

  refreshUnreadCount(): void {
    if (!this.canReadNotifications()) return;
    this.api.getUnreadCount().subscribe({
      next: (r) => this.unreadCount.set(r.unreadCount),
      error: () => {
        /* Non-blocking background poll */
      },
    });
  }

  openDrawer(): void {
    if (!this.canReadNotifications()) return;
    this.drawerOpen.set(true);
    this.loadDrawerItems();
    this.refreshUnreadCount();
  }

  closeDrawer(): void {
    this.drawerOpen.set(false);
  }

  toggleDrawer(): void {
    if (this.drawerOpen()) {
      this.closeDrawer();
    } else {
      this.openDrawer();
    }
  }

  setFilter(next: NotificationFilter): void {
    if (this.filter() === next) return;
    this.filter.set(next);
    this.loadDrawerItems();
  }

  loadDrawerItems(): void {
    if (!this.canReadNotifications()) return;
    this.loading.set(true);
    this.error.set('');
    this.api
      .list({
        unreadOnly: this.filter() === 'unread',
        page: 1,
        pageSize: 30,
      })
      .subscribe({
        next: (r) => {
          this.items.set(r.items);
          this.loading.set(false);
        },
        error: () => {
          this.loading.set(false);
          this.error.set(this.i18n.t('notif.loadError'));
        },
      });
  }

  inspect(item: NotificationItem): void {
    this.selected.set(item);
    if (!item.isRead) {
      this.markRead(item.id);
    }
  }

  closeDetail(): void {
    this.selected.set(null);
  }

  closeAll(): void {
    this.selected.set(null);
    this.drawerOpen.set(false);
  }

  markRead(id: string): void {
    this.api.markRead(id).subscribe({
      next: (res) => {
        this.items.update((list) => {
          const updated = list.map((n) =>
            n.id === id ? { ...n, isRead: true, readAt: res.readAt } : n,
          );
          return this.filter() === 'unread' ? updated.filter((n) => !n.isRead) : updated;
        });
        this.selected.update((curr) =>
          curr && curr.id === id ? { ...curr, isRead: true, readAt: res.readAt } : curr,
        );
        this.unreadCount.update((c) => Math.max(0, c - 1));
        this.version.update((v) => v + 1);
      },
      error: () => {
        /* Non-blocking */
      },
    });
  }

  markAllRead(): void {
    if (this.markingAll()) return;
    this.markingAll.set(true);
    this.api.markAllRead().subscribe({
      next: () => {
        this.markingAll.set(false);
        const now = new Date().toISOString();
        this.unreadCount.set(0);
        this.items.update((list) =>
          this.filter() === 'unread'
            ? []
            : list.map((n) => (n.isRead ? n : { ...n, isRead: true, readAt: now })),
        );
        this.selected.update((curr) =>
          curr && !curr.isRead ? { ...curr, isRead: true, readAt: now } : curr,
        );
        this.version.update((v) => v + 1);
        this.toast.success(this.i18n.t('notif.markedAllReadToast'));
      },
      error: () => {
        this.markingAll.set(false);
      },
    });
  }

  private stopPolling(): void {
    this.pollSub?.unsubscribe();
    this.pollSub = undefined;
  }
}
