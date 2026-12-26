import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { environment } from '../../../environments/environment';
import {
  ClinicTest,
  CreateClinicTestRequest,
  UpdateClinicTestRequest,
} from './api.models';

@Injectable({ providedIn: 'root' })
export class ClinicTestsService {
  private readonly http = inject(HttpClient);
  private readonly base = `${environment.apiUrl}/api/v1/clinic-tests`;

  list(includeInactive = false) {
    const params = includeInactive ? new HttpParams().set('includeInactive', 'true') : undefined;
    return this.http.get<ClinicTest[]>(this.base, { params });
  }

  create(req: CreateClinicTestRequest) {
    return this.http.post<ClinicTest>(this.base, req);
  }

  update(id: string, req: UpdateClinicTestRequest) {
    return this.http.put<ClinicTest>(`${this.base}/${id}`, req);
  }

  remove(id: string) {
    return this.http.delete<void>(`${this.base}/${id}`);
  }
}
