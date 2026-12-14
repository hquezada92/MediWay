import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { environment } from '../../../environments/environment';
import { PagedResult, Patient, PatientRequest } from './api.models';

@Injectable({ providedIn: 'root' })
export class PatientsService {
  private readonly http = inject(HttpClient);
  private readonly base = `${environment.apiUrl}/api/v1/patients`;

  list(opts: { search?: string; page?: number; pageSize?: number } = {}) {
    let params = new HttpParams()
      .set('page', String(opts.page ?? 1))
      .set('pageSize', String(opts.pageSize ?? 10));
    if (opts.search) params = params.set('search', opts.search);
    return this.http.get<PagedResult<Patient>>(this.base, { params });
  }

  get(id: string) {
    return this.http.get<Patient>(`${this.base}/${id}`);
  }

  create(req: PatientRequest) {
    return this.http.post<Patient>(this.base, req);
  }

  update(id: string, req: PatientRequest) {
    return this.http.put<Patient>(`${this.base}/${id}`, req);
  }

  remove(id: string) {
    return this.http.delete<void>(`${this.base}/${id}`);
  }
}
