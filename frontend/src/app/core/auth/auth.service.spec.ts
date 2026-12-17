import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideRouter } from '@angular/router';
import { AuthService } from './auth.service';

function makeJwt(payload: Record<string, unknown>): string {
  const header = btoa(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const body = btoa(JSON.stringify(payload)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return `${header}.${body}.sig`;
}

describe('AuthService', () => {
  let service: AuthService;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideRouter([])],
    });
    service = TestBed.inject(AuthService);
  });

  afterEach(() => {
    localStorage.clear();
  });

  it('decodes JWT claims and exposes roles and tenantId', () => {
    const futureExp = Math.floor(Date.now() / 1000) + 3600;
    const token = makeJwt({
      exp: futureExp,
      tenant_id: '11111111-1111-1111-1111-111111111111',
      'http://schemas.xmlsoap.org/ws/2005/05/identity/claims/nameidentifier': 'user-1',
      'http://schemas.xmlsoap.org/ws/2005/05/identity/claims/emailaddress': 'doctor@democlinic.local',
      'http://schemas.microsoft.com/ws/2008/06/identity/claims/role': ['Doctor'],
    });

    service.handleLogin({
      accessToken: token,
      refreshToken: 'refresh-1',
      accessTokenExpiresAt: new Date(futureExp * 1000).toISOString(),
    });

    expect(service.isAuthenticated()).toBe(true);
    expect(service.user()?.tenantId).toBe('11111111-1111-1111-1111-111111111111');
    expect(service.hasRole('Doctor')).toBe(true);
    expect(service.hasRole('AppAdmin')).toBe(false);

    service.clear();
    expect(service.isAuthenticated()).toBe(false);
    expect(service.accessToken).toBeNull();
  });

  it('treats expired access tokens as unauthenticated', () => {
    const pastExp = Math.floor(Date.now() / 1000) - 60;
    const expired = makeJwt({ exp: pastExp });

    service.handleLogin({
      accessToken: expired,
      refreshToken: 'refresh-2',
      accessTokenExpiresAt: new Date(pastExp * 1000).toISOString(),
    });

    expect(service.isAuthenticated()).toBe(false);
    expect(service.user()).toBeNull();
  });
});
