import { Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { filter } from 'rxjs';
import { AuthService } from '../auth/auth.service';
import { AppLang, I18nService } from '../i18n/i18n.service';
import { TranslationKey } from '../i18n/translations.en';
import { ThemePreference, ThemeService } from '../theme/theme.service';
import { TranslatePipe } from '../../shared/pipes/translate.pipe';
import { NotificationCenterService } from '../../shared/ui/notification-center.service';
import { NotificationDrawer } from '../../shared/ui/notification-drawer';

@Component({
  selector: 'app-shell',
  standalone: true,
  imports: [RouterLink, RouterLinkActive, RouterOutlet, TranslatePipe, NotificationDrawer],
  host: {
    '(document:keydown.escape)': 'closeMenu()',
  },
  template: `
    <a class="skip-link" href="#main">{{ 'shell.skipToMain' | t }}</a>

    <div class="layout">
      <header class="mobile-bar">
        <button
          type="button"
          class="menu-btn"
          (click)="toggleMenu()"
          [attr.aria-expanded]="menuOpen()"
          aria-controls="primary-sidebar"
          [attr.aria-label]="'shell.openNav' | t">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
            <line x1="3" y1="6" x2="21" y2="6" />
            <line x1="3" y1="12" x2="21" y2="12" />
            <line x1="3" y1="18" x2="21" y2="18" />
          </svg>
        </button>
        <a routerLink="/" class="mobile-brand" translate="no">
          <span class="brand-mark" aria-hidden="true">+</span>
          <span>MediWay</span>
        </a>
        <span class="spacer"></span>
        @if (notifCenter.canReadNotifications()) {
          <button
            type="button"
            class="menu-btn bell-btn"
            (click)="notifCenter.toggleDrawer()"
            [attr.aria-expanded]="notifCenter.drawerOpen()"
            [attr.aria-label]="notifCenter.unreadCount() > 0 ? ('notif.bellAriaUnread' | t: { count: notifCenter.unreadCount() }) : ('notif.bellAria' | t)">
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M18 8a6 6 0 1 0-12 0c0 7-3 8-3 8h18s-3-1-3-8" />
              <path d="M10.3 20a2 2 0 0 0 3.4 0" />
            </svg>
            @if (notifCenter.unreadCount() > 0) {
              <span class="bell-badge num">{{ notifCenter.unreadCount() > 99 ? '99+' : notifCenter.unreadCount() }}</span>
            }
          </button>
        }
        <button
          type="button"
          class="menu-btn lang-mini"
          (click)="toggleLang()"
          [attr.aria-label]="'shell.lang.label' | t">
          {{ i18n.lang().toUpperCase() }}
        </button>
        <button
          type="button"
          class="menu-btn"
          (click)="theme.toggle()"
          [attr.aria-label]="(theme.isDark() ? 'shell.theme.toLight' : 'shell.theme.toDark') | t"
          [title]="(theme.isDark() ? 'shell.theme.toLight' : 'shell.theme.toDark') | t">
          @if (theme.isDark()) {
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <circle cx="12" cy="12" r="4" />
              <path d="M12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32 1.41 1.41M2 12h2m16 0h2M4.93 19.07l1.41-1.41m11.32-11.32 1.41-1.41" />
            </svg>
          } @else {
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79Z" />
            </svg>
          }
        </button>
        <span class="mobile-role">{{ primaryRole() }}</span>
      </header>

      @if (menuOpen()) {
        <div class="drawer-backdrop" (click)="closeMenu()" aria-hidden="true"></div>
      }

      <aside
        id="primary-sidebar"
        class="sidebar"
        [class.open]="menuOpen()"
        aria-label="Workspace navigation">
        <div class="sidebar-head">
          <a routerLink="/" class="brand">
            <span class="brand-mark" aria-hidden="true">+</span>
            <span class="brand-text">
              <strong translate="no">MediWay</strong>
              <span class="brand-sub">{{ workspaceLabel() }}</span>
            </span>
          </a>
          <button
            type="button"
            class="close-drawer"
            (click)="closeMenu()"
            [attr.aria-label]="'shell.closeNav' | t">
            &times;
          </button>
        </div>

        <nav class="nav" aria-label="Primary">
          <div class="nav-group">
            <span class="nav-group-label">{{ (auth.hasRole('Doctor', 'Assistant') ? 'shell.group.clinical' : 'shell.group.overview') | t }}</span>
            <a routerLink="/" routerLinkActive="active" [routerLinkActiveOptions]="{ exact: true }">
              <svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M3 10.5 12 3l9 7.5" />
                <path d="M5 9.5V20h14V9.5" />
              </svg>
              <span>{{ 'shell.nav.home' | t }}</span>
            </a>
            @if (auth.hasRole('Doctor', 'Assistant')) {
              <a routerLink="/patients" routerLinkActive="active">
                <svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <circle cx="9" cy="8" r="3.5" />
                  <path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6" />
                  <path d="M16 11a3 3 0 1 0 0-6" />
                  <path d="M21 20c0-2.5-1.6-4.6-3.8-5.4" />
                </svg>
                <span>{{ 'shell.nav.patients' | t }}</span>
              </a>
              <a routerLink="/appointments" routerLinkActive="active">
                <svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <rect x="3" y="5" width="18" height="16" rx="2" />
                  <line x1="16" y1="3" x2="16" y2="7" />
                  <line x1="8" y1="3" x2="8" y2="7" />
                  <line x1="3" y1="11" x2="21" y2="11" />
                </svg>
                <span>{{ 'shell.nav.appointments' | t }}</span>
              </a>
              <a routerLink="/files" routerLinkActive="active">
                <svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z" />
                </svg>
                <span>{{ 'shell.nav.files' | t }}</span>
              </a>
              <a routerLink="/history" routerLinkActive="active">
                <svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <circle cx="12" cy="12" r="9" />
                  <polyline points="12 7 12 12 15.5 14" />
                </svg>
                <span>{{ 'shell.nav.history' | t }}</span>
              </a>
            }
          </div>

          @if (auth.hasRole('Doctor', 'Assistant')) {
            <div class="nav-group">
              <span class="nav-group-label">{{ 'shell.group.practice' | t }}</span>
              <a routerLink="/notifications" routerLinkActive="active">
                <svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path d="M18 8a6 6 0 1 0-12 0c0 7-3 8-3 8h18s-3-1-3-8" />
                  <path d="M10.3 20a2 2 0 0 0 3.4 0" />
                </svg>
                <span>{{ 'shell.nav.notifications' | t }}</span>
              </a>
              <a routerLink="/billing" routerLinkActive="active">
                <svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <rect x="2" y="5" width="20" height="14" rx="2" />
                  <line x1="2" y1="10" x2="22" y2="10" />
                </svg>
                <span>{{ 'shell.nav.billing' | t }}</span>
              </a>
            </div>
          }

          @if (auth.hasRole('AppAdmin', 'TenantAdmin', 'Doctor')) {
            <div class="nav-group">
              <span class="nav-group-label">{{ (auth.hasRole('Doctor') ? 'shell.group.team' : 'shell.group.admin') | t }}</span>
              @if (auth.hasRole('AppAdmin')) {
                <a routerLink="/tenants" routerLinkActive="active">
                  <svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <path d="M3 21h18" />
                    <path d="M5 21V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16" />
                    <path d="M9 8h1m4 0h1M9 12h1m4 0h1M10 21v-4h4v4" />
                  </svg>
                  <span>{{ 'shell.nav.tenants' | t }}</span>
                </a>
              }
              <a routerLink="/users" routerLinkActive="active">
                <svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path d="M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z" />
                  <path d="M4 20c0-3.5 3.6-6 8-6s8 2.5 8 6" />
                </svg>
                <span>{{ 'shell.nav.users' | t }}</span>
              </a>
              @if (auth.hasRole('TenantAdmin', 'Doctor')) {
                <a routerLink="/clinic-tests" routerLinkActive="active">
                  <svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <path d="M9 3h6" />
                    <path d="M10 3v6.5L5.5 18a2 2 0 0 0 1.7 3h9.6a2 2 0 0 0 1.7-3L14 9.5V3" />
                    <path d="M8.5 14h7" />
                  </svg>
                  <span>{{ 'shell.nav.clinicTests' | t }}</span>
                </a>
              }
              @if (auth.hasRole('AppAdmin', 'TenantAdmin')) {
                <a routerLink="/notifications" routerLinkActive="active">
                  <svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <path d="M18 8a6 6 0 1 0-12 0c0 7-3 8-3 8h18s-3-1-3-8" />
                    <path d="M10.3 20a2 2 0 0 0 3.4 0" />
                  </svg>
                  <span>{{ 'shell.nav.templates' | t }}</span>
                </a>
                <a routerLink="/audit-logs" routerLinkActive="active">
                  <svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z" />
                    <polyline points="14 2 14 8 20 8" />
                    <line x1="8" y1="13" x2="16" y2="13" />
                    <line x1="8" y1="17" x2="13" y2="17" />
                  </svg>
                  <span>{{ 'shell.nav.auditLogs' | t }}</span>
                </a>
              }
            </div>
          }
        </nav>

        <div class="sidebar-foot">
          <div class="seg-switch" role="group" [attr.aria-label]="'shell.lang.label' | t">
            @for (opt of langOptions; track opt.key) {
              <button
                type="button"
                class="seg-opt"
                [class.active]="i18n.lang() === opt.key"
                [attr.aria-pressed]="i18n.lang() === opt.key"
                (click)="i18n.setLang(opt.key)">
                {{ opt.label }}
              </button>
            }
          </div>
          <div class="seg-switch" role="group" [attr.aria-label]="'shell.theme.label' | t">
            @for (opt of themeOptions; track opt.key) {
              <button
                type="button"
                class="seg-opt"
                [class.active]="theme.preference() === opt.key"
                [attr.aria-pressed]="theme.preference() === opt.key"
                (click)="theme.setPreference(opt.key)">
                {{ opt.labelKey | t }}
              </button>
            }
          </div>
          <div class="user-block min-w-0">
            <span class="user-name truncate">{{ auth.user()?.name || auth.user()?.email }}</span>
            <span class="user-role">{{ primaryRole() }}</span>
          </div>
          <button type="button" class="btn btn-sm signout-btn" (click)="auth.logout()">{{ 'shell.signOut' | t }}</button>
        </div>
      </aside>

      <div id="main" class="workspace" tabindex="-1">
        @if (notifCenter.canReadNotifications()) {
          <div class="workspace-topbar">
            <button
              type="button"
              class="bell-trigger"
              (click)="notifCenter.toggleDrawer()"
              [attr.aria-expanded]="notifCenter.drawerOpen()"
              [attr.aria-label]="notifCenter.unreadCount() > 0 ? ('notif.bellAriaUnread' | t: { count: notifCenter.unreadCount() }) : ('notif.bellAria' | t)">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M18 8a6 6 0 1 0-12 0c0 7-3 8-3 8h18s-3-1-3-8" />
                <path d="M10.3 20a2 2 0 0 0 3.4 0" />
              </svg>
              @if (notifCenter.unreadCount() > 0) {
                <span class="bell-badge num">{{ notifCenter.unreadCount() > 99 ? '99+' : notifCenter.unreadCount() }}</span>
              }
            </button>
          </div>
        }
        <router-outlet />
      </div>
    </div>

    <app-notification-drawer />
  `,
  styles: `
    .layout {
      min-height: 100vh;
      display: grid;
      grid-template-columns: var(--sidebar-width) minmax(0, 1fr);
    }

    .mobile-bar {
      display: none;
    }

    .drawer-backdrop {
      display: none;
    }

    .sidebar {
      position: sticky;
      top: 0;
      height: 100dvh;
      display: flex;
      flex-direction: column;
      background: var(--bg-surface);
      border-right: 1px solid var(--border-subtle);
      overflow-y: auto;
      overscroll-behavior: contain;
    }

    .sidebar-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 1.1rem 1rem 0.95rem;
      border-bottom: 1px solid var(--border-subtle);
    }

    .brand {
      display: flex;
      align-items: center;
      gap: 0.65rem;
      text-decoration: none;
      color: var(--ink-primary);
      min-width: 0;
    }

    .brand-mark {
      width: 2rem;
      height: 2rem;
      border-radius: var(--radius-md);
      background: var(--brand-primary);
      color: #ffffff;
      display: grid;
      place-items: center;
      font-size: 1.25rem;
      font-weight: 700;
      line-height: 1;
      flex-shrink: 0;
    }

    .brand-text {
      display: grid;
      min-width: 0;
    }

    .brand-text strong {
      font-size: 1rem;
      line-height: 1.2;
      letter-spacing: -0.02em;
    }

    .brand-sub {
      font-size: 0.75rem;
      color: var(--ink-muted);
      line-height: 1.2;
    }

    .close-drawer {
      display: none;
      background: none;
      border: 0;
      color: var(--ink-muted);
      font-size: 1.4rem;
      line-height: 1;
      padding: 0.25rem 0.4rem;
      border-radius: var(--radius-sm);
      cursor: pointer;
    }

    .nav {
      flex: 1;
      padding: 0.9rem 0.7rem;
      display: grid;
      gap: 1.15rem;
      align-content: start;
    }

    .nav-group {
      display: grid;
      gap: 0.18rem;
    }

    .nav-group-label {
      padding: 0 0.6rem 0.25rem;
      font-size: 0.75rem;
      font-weight: 600;
      color: var(--ink-muted);
    }

    .nav a {
      position: relative;
      display: flex;
      align-items: center;
      gap: 0.65rem;
      padding: 0.5rem 0.65rem;
      border-radius: var(--radius-md);
      color: var(--ink-secondary);
      text-decoration: none;
      font-size: 0.885rem;
      font-weight: 500;
      touch-action: manipulation;
      transition: background-color 120ms ease, color 120ms ease;
    }

    .nav a:hover {
      background: var(--bg-subtle);
      color: var(--ink-primary);
    }

    .nav a.active {
      background: var(--brand-tint);
      color: var(--brand-ink);
      font-weight: 600;
    }

    .nav a.active::before {
      content: '';
      position: absolute;
      left: 0;
      top: 0.35rem;
      bottom: 0.35rem;
      width: 3px;
      border-radius: 0 3px 3px 0;
      background: var(--brand-ink);
    }

    .nav-icon {
      width: 1.05rem;
      height: 1.05rem;
      flex-shrink: 0;
    }

    .sidebar-foot {
      padding: 0.85rem 1rem;
      border-top: 1px solid var(--border-subtle);
      background: var(--bg-toolbar);
      display: grid;
      gap: 0.55rem;
    }

    .lang-mini {
      font-size: 0.72rem;
      font-weight: 700;
    }

    .user-block {
      display: grid;
      gap: 0.1rem;
    }

    .user-name {
      font-size: 0.825rem;
      font-weight: 600;
      color: var(--ink-primary);
    }

    .user-role {
      font-size: 0.75rem;
      color: var(--ink-muted);
    }

    .signout-btn {
      width: 100%;
    }

    .workspace {
      min-width: 0;
      outline: none;
    }

    .workspace-topbar {
      position: sticky;
      top: 0;
      z-index: 30;
      display: flex;
      justify-content: flex-end;
      padding: 0.65rem 2rem 0;
      pointer-events: none;
    }

    .bell-trigger {
      pointer-events: auto;
      position: relative;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 2.35rem;
      height: 2.35rem;
      border-radius: 999px;
      border: 1px solid var(--border-subtle);
      background: var(--bg-surface);
      color: var(--ink-secondary);
      cursor: pointer;
      box-shadow: 0 1px 4px rgb(0 0 0 / 0.06);
      transition: background-color 120ms ease, border-color 120ms ease, color 120ms ease;
    }

    .bell-trigger:hover {
      background: var(--bg-subtle);
      border-color: var(--brand-border);
      color: var(--brand-ink);
    }

    .bell-btn {
      position: relative;
    }

    .bell-badge {
      position: absolute;
      top: -0.25rem;
      right: -0.25rem;
      min-width: 1.15rem;
      height: 1.15rem;
      padding: 0 0.28rem;
      border-radius: 999px;
      background: var(--status-danger-solid);
      color: #ffffff;
      font-size: 0.68rem;
      font-weight: 700;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      line-height: 1;
      border: 2px solid var(--bg-surface);
    }

    @media (max-width: 1024px) {
      .workspace-topbar {
        display: none;
      }
      .layout {
        grid-template-columns: 1fr;
        grid-template-rows: auto minmax(0, 1fr);
      }

      .mobile-bar {
        position: sticky;
        top: 0;
        z-index: 40;
        display: flex;
        align-items: center;
        gap: 0.7rem;
        padding: 0.65rem 1rem;
        background: var(--bg-surface);
        border-bottom: 1px solid var(--border-subtle);
      }

      .menu-btn {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 2.25rem;
        height: 2.25rem;
        border-radius: var(--radius-md);
        border: 1px solid var(--border-subtle);
        background: var(--bg-surface);
        color: var(--ink-primary);
        cursor: pointer;
        touch-action: manipulation;
      }

      .menu-btn:hover {
        background: var(--bg-subtle);
      }

      .mobile-brand {
        display: inline-flex;
        align-items: center;
        gap: 0.5rem;
        text-decoration: none;
        color: var(--ink-primary);
        font-weight: 700;
        font-size: 0.98rem;
      }

      .mobile-brand .brand-mark {
        width: 1.65rem;
        height: 1.65rem;
        font-size: 1.05rem;
      }

      .mobile-role {
        font-size: 0.75rem;
        font-weight: 600;
        color: var(--ink-muted);
        padding: 0.2rem 0.55rem;
        border-radius: 999px;
        background: var(--bg-subtle);
      }

      .drawer-backdrop {
        display: block;
        position: fixed;
        inset: 0;
        z-index: 50;
        background: var(--bg-backdrop);
      }

      .sidebar {
        position: fixed;
        top: 0;
        left: 0;
        bottom: 0;
        width: min(82vw, 17rem);
        z-index: 60;
        transform: translateX(-100%);
        transition: transform 180ms ease;
        box-shadow: none;
      }

      .sidebar.open {
        transform: translateX(0);
        box-shadow: var(--shadow-elevated);
      }

      .close-drawer {
        display: inline-flex;
        align-items: center;
        justify-content: center;
      }
    }
  `,
})
export class Shell {
  readonly auth = inject(AuthService);
  readonly theme = inject(ThemeService);
  readonly i18n = inject(I18nService);
  readonly notifCenter = inject(NotificationCenterService);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  readonly langOptions: { key: AppLang; label: string }[] = [
    { key: 'en', label: 'EN' },
    { key: 'es', label: 'ES' },
  ];

  readonly themeOptions: { key: ThemePreference; labelKey: TranslationKey }[] = [
    { key: 'light', labelKey: 'shell.theme.light' },
    { key: 'dark', labelKey: 'shell.theme.dark' },
    { key: 'system', labelKey: 'shell.theme.auto' },
  ];

  readonly menuOpen = signal(false);

  constructor() {
    this.router.events
      .pipe(
        filter((e) => e instanceof NavigationEnd),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(() => this.menuOpen.set(false));
  }

  toggleMenu(): void {
    this.menuOpen.update((v) => !v);
  }

  closeMenu(): void {
    this.menuOpen.set(false);
  }

  toggleLang(): void {
    this.i18n.setLang(this.i18n.lang() === 'en' ? 'es' : 'en');
  }

  primaryRole(): string {
    const roles = this.auth.user()?.roles ?? [];
    if (roles.includes('AppAdmin')) return this.i18n.roleLabel('AppAdmin');
    if (roles.includes('TenantAdmin')) return this.i18n.roleLabel('TenantAdmin');
    if (roles.includes('Doctor')) return this.i18n.roleLabel('Doctor');
    return this.i18n.roleLabel(roles[0] ?? 'Staff');
  }

  workspaceLabel(): string {
    if (this.auth.hasRole('AppAdmin')) return this.i18n.t('brand.subtitle.platform');
    if (this.auth.hasRole('TenantAdmin')) return this.i18n.t('brand.subtitle.tenantAdmin');
    return this.i18n.t('brand.subtitle.clinical');
  }
}
