import { Component, ElementRef, inject, isDevMode, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { AuthService } from '../../core/auth/auth.service';
import { I18nService } from '../../core/i18n/i18n.service';
import { ThemeService } from '../../core/theme/theme.service';
import { TranslatePipe } from '../../shared/pipes/translate.pipe';

@Component({
  selector: 'app-login',
  standalone: true,
  imports: [FormsModule, TranslatePipe],
  template: `
    <main class="login-wrap">
      <div class="corner-controls">
        <div class="seg-switch" role="group" [attr.aria-label]="'shell.lang.label' | t">
          <button
            type="button"
            class="seg-opt"
            [class.active]="i18n.lang() === 'en'"
            [attr.aria-pressed]="i18n.lang() === 'en'"
            (click)="i18n.setLang('en')">
            EN
          </button>
          <button
            type="button"
            class="seg-opt"
            [class.active]="i18n.lang() === 'es'"
            [attr.aria-pressed]="i18n.lang() === 'es'"
            (click)="i18n.setLang('es')">
            ES
          </button>
        </div>
        <button
          type="button"
          class="btn btn-sm"
          (click)="theme.toggle()"
          [attr.aria-label]="(theme.isDark() ? 'shell.theme.toLight' : 'shell.theme.toDark') | t">
          {{ (theme.isDark() ? 'login.lightTheme' : 'login.darkTheme') | t }}
        </button>
      </div>
      <section class="login-shell">
        <div class="login-brand">
          <span class="brand-mark" aria-hidden="true">+</span>
          <div>
            <h1 translate="no">MediWay</h1>
            <p class="muted">{{ 'login.tagline' | t }}</p>
          </div>
        </div>

        <form class="surface surface-pad" (ngSubmit)="submit()" novalidate>
          <div class="form-intro">
            <h2>{{ 'login.title' | t }}</h2>
            <p class="muted small">{{ 'login.subtitle' | t }}</p>
          </div>

          <div class="field">
            <label for="login-email">{{ 'login.email' | t }}</label>
            <input
              #emailInput
              id="login-email"
              type="email"
              inputmode="email"
              name="email"
              [(ngModel)]="email"
              required
              autocomplete="username"
              spellcheck="false"
              [placeholder]="'login.emailPlaceholder' | t"
              [attr.aria-invalid]="emailError() ? 'true' : null" />
            @if (emailError()) {
              <span class="field-error" role="alert">{{ emailError() }}</span>
            }
          </div>

          <div class="field">
            <label for="login-password">{{ 'login.password' | t }}</label>
            <input
              #passwordInput
              id="login-password"
              type="password"
              name="password"
              [(ngModel)]="password"
              required
              autocomplete="current-password"
              [placeholder]="'login.passwordPlaceholder' | t"
              [attr.aria-invalid]="passwordError() ? 'true' : null" />
            @if (passwordError()) {
              <span class="field-error" role="alert">{{ passwordError() }}</span>
            }
          </div>

          @if (error()) {
            <p class="error alert-error" role="alert" aria-live="polite">{{ error() }}</p>
          }

          <button type="submit" class="btn btn-primary submit-btn" [disabled]="loading()">
            {{ (loading() ? 'login.submitting' : 'login.submit') | t }}
          </button>

          @if (devMode) {
            <div class="dev-box">
              <span class="dev-label">{{ 'login.devTitle' | t }}</span>
              <div class="dev-chips">
                <button type="button" class="btn btn-sm" (click)="fillDev('doctor@democlinic.local')">{{ 'role.Doctor' | t }}</button>
                <button type="button" class="btn btn-sm" (click)="fillDev('assistant@democlinic.local')">{{ 'role.Assistant' | t }}</button>
                <button type="button" class="btn btn-sm" (click)="fillDev('admin@democlinic.local')">{{ 'role.TenantAdmin' | t }}</button>
                <button type="button" class="btn btn-sm" (click)="fillDev('admin@mediway.local')">{{ 'role.AppAdmin' | t }}</button>
              </div>
              <p class="muted small mono">{{ 'login.devPassword' | t: { pwd: 'MediWay#Dev1' } }}</p>
            </div>
          }
        </form>
      </section>
    </main>
  `,
  styles: `
    .login-wrap {
      position: relative;
      min-height: 100vh;
      display: grid;
      place-items: center;
      padding: 1.5rem 1rem;
      background:
        radial-gradient(circle at 20% 0%, rgb(14 107 99 / 0.12), transparent 46%),
        var(--bg-canvas);
    }

    .corner-controls {
      position: fixed;
      top: 1rem;
      right: 1rem;
      display: flex;
      align-items: center;
      gap: 0.5rem;
    }

    .login-shell {
      width: 100%;
      max-width: 25.5rem;
      display: grid;
      gap: 1.25rem;
    }

    .login-brand {
      display: flex;
      align-items: center;
      gap: 0.8rem;
    }

    .brand-mark {
      width: 2.6rem;
      height: 2.6rem;
      border-radius: var(--radius-md);
      background: var(--brand-primary);
      color: #ffffff;
      display: grid;
      place-items: center;
      font-size: 1.55rem;
      font-weight: 700;
      line-height: 1;
      flex-shrink: 0;
    }

    .form-intro {
      display: grid;
      gap: 0.2rem;
    }

    .submit-btn {
      width: 100%;
      padding: 0.62rem 1rem;
    }

    .dev-box {
      padding-top: 0.9rem;
      border-top: 1px solid var(--border-subtle);
      display: grid;
      gap: 0.55rem;
    }

    .dev-label {
      font-size: 0.78rem;
      font-weight: 600;
      color: var(--ink-muted);
    }

    .dev-chips {
      display: flex;
      flex-wrap: wrap;
      gap: 0.45rem;
    }
  `,
})
export class Login {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  readonly theme = inject(ThemeService);
  readonly i18n = inject(I18nService);

  private readonly emailInput = viewChild<ElementRef<HTMLInputElement>>('emailInput');
  private readonly passwordInput = viewChild<ElementRef<HTMLInputElement>>('passwordInput');

  readonly devMode = isDevMode();

  email = '';
  password = '';
  loading = signal(false);
  error = signal('');
  emailError = signal('');
  passwordError = signal('');

  fillDev(email: string): void {
    this.email = email;
    this.password = 'MediWay#Dev1';
    this.emailError.set('');
    this.passwordError.set('');
    this.error.set('');
  }

  submit(): void {
    this.emailError.set('');
    this.passwordError.set('');
    this.error.set('');

    if (!this.email.trim()) {
      this.emailError.set(this.i18n.t('login.emailRequired'));
      this.emailInput()?.nativeElement.focus();
      return;
    }
    if (!this.password) {
      this.passwordError.set(this.i18n.t('login.passwordRequired'));
      this.passwordInput()?.nativeElement.focus();
      return;
    }

    this.loading.set(true);
    this.auth.login(this.email.trim(), this.password).subscribe({
      next: (tokens) => {
        this.auth.handleLogin(tokens);
        void this.router.navigate(['/']);
      },
      error: (err) => {
        this.loading.set(false);
        this.error.set(err?.error?.detail ?? this.i18n.t('login.invalidCreds'));
      },
    });
  }
}
