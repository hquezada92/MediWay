import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { environment } from '../../../environments/environment';
import { PagedResult, Payment, Tenant, User } from './api.models';

@Injectable({ providedIn: 'root' })
export class BillingService {
  private readonly http = inject(HttpClient);
  private readonly base = `${environment.apiUrl}/api/v1/billing/payments`;

  list(opts: { patientId?: string; page?: number; pageSize?: number } = {}) {
    let params = new HttpParams()
      .set('page', String(opts.page ?? 1))
      .set('pageSize', String(opts.pageSize ?? 10));
    if (opts.patientId) params = params.set('patientId', opts.patientId);
    return this.http.get<PagedResult<Payment>>(this.base, { params });
  }

  create(req: { patientId: string; appointmentId?: string | null; amountCents: number; description?: string | null }) {
    return this.http.post<Payment>(this.base, req);
  }

  sendLink(id: string) {
    return this.http.post<Payment>(`${this.base}/${id}/send-link`, {});
  }
}

@Injectable({ providedIn: 'root' })
export class AdminService {
  private readonly http = inject(HttpClient);
  private readonly base = environment.apiUrl;

  listTenants(opts: { page?: number; pageSize?: number } = {}) {
    return this.http.get<PagedResult<Tenant>>(`${this.base}/api/v1/tenants`, {
      params: new HttpParams()
        .set('page', String(opts.page ?? 1))
        .set('pageSize', String(opts.pageSize ?? 20)),
    });
  }

  createTenant(req: { name: string; slug?: string | null; status?: string | null }) {
    return this.http.post<Tenant>(`${this.base}/api/v1/tenants`, req);
  }

  updateTenant(id: string, req: { name: string; slug?: string | null; status?: string | null }) {
    return this.http.put<Tenant>(`${this.base}/api/v1/tenants/${id}`, req);
  }

  deleteTenant(id: string) {
    return this.http.delete<void>(`${this.base}/api/v1/tenants/${id}`);
  }

  listUsers(opts: { page?: number; pageSize?: number } = {}) {
    return this.http.get<PagedResult<User>>(`${this.base}/api/v1/users`, {
      params: new HttpParams()
        .set('page', String(opts.page ?? 1))
        .set('pageSize', String(opts.pageSize ?? 20)),
    });
  }

  createUser(req: {
    email: string;
    password: string;
    displayName: string;
    role: string;
    tenantId?: string | null;
  }) {
    return this.http.post<User>(`${this.base}/api/v1/users`, req);
  }
}
