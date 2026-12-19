import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { environment } from '../../../environments/environment';
import { AuditLogPage, PagedResult, Payment, Tenant, User } from './api.models';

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

  listAuditLogs(opts: {
    entityType?: string;
    action?: string;
    tenantId?: string;
    platformOnly?: boolean;
    from?: string;
    to?: string;
    cursor?: string;
    includeTotal?: boolean;
    page?: number;
    pageSize?: number;
  } = {}) {
    let params = new HttpParams().set('pageSize', String(opts.pageSize ?? 25));
    if (opts.page != null) params = params.set('page', String(opts.page));
    if (opts.entityType) params = params.set('entityType', opts.entityType);
    if (opts.action) params = params.set('action', opts.action);
    if (opts.platformOnly) params = params.set('platformOnly', 'true');
    else if (opts.tenantId) params = params.set('tenantId', opts.tenantId);
    if (opts.from) params = params.set('from', opts.from);
    if (opts.to) params = params.set('to', opts.to);
    if (opts.cursor) params = params.set('cursor', opts.cursor);
    if (opts.includeTotal !== undefined) params = params.set('includeTotal', String(opts.includeTotal));
    return this.http.get<AuditLogPage>(`${this.base}/api/v1/audit-logs`, { params });
  }
}
