import { HttpClient } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { environment } from '../../../environments/environment';

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
  accessTokenExpiresAt: string;
  tokenType?: string;
}

export interface UserClaims {
  userId: string;
  name: string;
  email: string;
  tenantId: string | null;
  roles: string[];
}

const ACCESS_KEY = 'mw_access_token';
const REFRESH_KEY = 'mw_refresh_token';

const ROLE_CLAIM = 'http://schemas.microsoft.com/ws/2008/06/identity/claims/role';
const ID_CLAIM = 'http://schemas.xmlsoap.org/ws/2005/05/identity/claims/nameidentifier';
const NAME_CLAIM = 'http://schemas.xmlsoap.org/ws/2005/05/identity/claims/name';
const EMAIL_CLAIM = 'http://schemas.xmlsoap.org/ws/2005/05/identity/claims/emailaddress';

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly claims = signal<UserClaims | null>(this.readClaims());

  readonly user = this.claims.asReadonly();
  readonly isAuthenticated = computed(() => this.claims() !== null);

  get accessToken(): string | null {
    return localStorage.getItem(ACCESS_KEY);
  }

  get refreshToken(): string | null {
    return localStorage.getItem(REFRESH_KEY);
  }

  login(email: string, password: string) {
    return this.http.post<AuthTokens>(`${environment.apiUrl}/api/v1/auth/login`, { email, password });
  }

  refresh() {
    return this.http.post<AuthTokens>(`${environment.apiUrl}/api/v1/auth/refresh`, {
      refreshToken: this.refreshToken,
    });
  }

  /** Stores tokens and refreshes the in-memory claims signal. */
  handleLogin(tokens: AuthTokens): void {
    localStorage.setItem(ACCESS_KEY, tokens.accessToken);
    localStorage.setItem(REFRESH_KEY, tokens.refreshToken);
    this.claims.set(this.decode(tokens.accessToken));
  }

  logout(): void {
    const rt = this.refreshToken;
    if (rt) {
      this.http
        .post(`${environment.apiUrl}/api/v1/auth/logout`, { refreshToken: rt })
        .subscribe({ next: () => void 0, error: () => void 0 });
    }
    this.clear();
    void this.router.navigate(['/login']);
  }

  clear(): void {
    localStorage.removeItem(ACCESS_KEY);
    localStorage.removeItem(REFRESH_KEY);
    this.claims.set(null);
  }

  hasRole(...roles: string[]): boolean {
    const c = this.claims();
    return !!c && roles.some((r) => c.roles.includes(r));
  }

  private readClaims(): UserClaims | null {
    const token = localStorage.getItem(ACCESS_KEY);
    return token ? this.decode(token) : null;
  }

  private decode(token: string): UserClaims | null {
    try {
      const base64 = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
      const payload = JSON.parse(atob(base64));
      if (typeof payload['exp'] === 'number' && payload['exp'] * 1000 < Date.now()) {
        return null; // expired
      }
      const rawRoles = payload[ROLE_CLAIM];
      const roles: string[] = Array.isArray(rawRoles) ? rawRoles : rawRoles ? [rawRoles] : [];
      return {
        userId: payload[ID_CLAIM] ?? '',
        name: payload[NAME_CLAIM] ?? '',
        email: payload[EMAIL_CLAIM] ?? '',
        tenantId: payload['tenant_id'] ?? null,
        roles,
      };
    } catch {
      return null;
    }
  }
}
