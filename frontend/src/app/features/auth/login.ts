import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { AuthService } from '../../core/auth/auth.service';

@Component({
  selector: 'app-login',
  standalone: true,
  imports: [FormsModule],
  template: `
    <main class="login-wrap">
      <form class="card" (ngSubmit)="submit()">
        <h1>MediWay</h1>
        <p class="muted">Sign in to your clinic workspace</p>

        <label>Email
          <input type="email" name="email" [(ngModel)]="email" required autocomplete="username" />
        </label>

        <label>Password
          <input type="password" name="password" [(ngModel)]="password" required autocomplete="current-password" />
        </label>

        @if (error()) {
          <p class="error">{{ error() }}</p>
        }

        <button type="submit" [disabled]="loading()">
          {{ loading() ? 'Signing in…' : 'Sign in' }}
        </button>

        <p class="muted small">
          Dev accounts: admin&#64;mediway.local · admin&#64;democlinic.local · doctor&#64;democlinic.local
          (password MediWay#Dev1)
        </p>
      </form>
    </main>
  `,
  styles: `
    .login-wrap { min-height: 100vh; display: grid; place-items: center; padding: 1rem; }
    .card { width: 100%; max-width: 24rem; display: grid; gap: .9rem; padding: 2rem; border-radius: 12px;
            background: #fff; box-shadow: 0 10px 30px rgb(0 0 0 / .12); }
    label { display: grid; gap: .35rem; font-weight: 600; font-size: .9rem; }
    input { padding: .55rem .7rem; border: 1px solid #cbd5e1; border-radius: 8px; font: inherit; }
    button { padding: .65rem; border: 0; border-radius: 8px; background: #0f766e; color: #fff; font: inherit; font-weight: 600; cursor: pointer; }
    button:disabled { opacity: .6; cursor: not-allowed; }
    .error { color: #b91c1c; margin: 0; }
    .muted { color: #64748b; margin: 0; }
    .small { font-size: .78rem; }
    h1 { margin: 0; }
  `,
})
export class Login {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  email = '';
  password = '';
  loading = signal(false);
  error = signal('');

  submit(): void {
    if (!this.email || !this.password) return;
    this.loading.set(true);
    this.error.set('');
    this.auth.login(this.email, this.password).subscribe({
      next: (tokens) => {
        this.auth.handleLogin(tokens);
        void this.router.navigate(['/']);
      },
      error: (err) => {
        this.loading.set(false);
        this.error.set(err?.error?.detail ?? 'Invalid email or password.');
      },
    });
  }
}
