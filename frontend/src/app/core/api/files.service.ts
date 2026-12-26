import { HttpClient, HttpParams, HttpResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { environment } from '../../../environments/environment';
import { DocumentMeta, PagedResult, PatientFile } from './api.models';

@Injectable({ providedIn: 'root' })
export class FilesService {
  private readonly http = inject(HttpClient);
  private readonly filesBase = `${environment.apiUrl}/api/v1/patient-files`;
  private readonly docsBase = `${environment.apiUrl}/api/v1/documents`;

  listFiles(opts: { patientId?: string; page?: number; pageSize?: number } = {}) {
    let params = new HttpParams()
      .set('page', String(opts.page ?? 1))
      .set('pageSize', String(opts.pageSize ?? 10));
    if (opts.patientId) params = params.set('patientId', opts.patientId);
    return this.http.get<PagedResult<PatientFile>>(this.filesBase, { params });
  }

  createFile(req: { patientId: string; title: string; description?: string | null }) {
    return this.http.post<PatientFile>(this.filesBase, req);
  }

  getFile(id: string) {
    return this.http.get<PatientFile>(`${this.filesBase}/${id}`);
  }

  deleteFile(id: string) {
    return this.http.delete<void>(`${this.filesBase}/${id}`);
  }

  listDocuments(fileId: string, page = 1, pageSize = 20) {
    return this.http.get<PagedResult<DocumentMeta>>(`${this.filesBase}/${fileId}/documents`, {
      params: new HttpParams().set('page', String(page)).set('pageSize', String(pageSize)),
    });
  }

  listDocumentsByAppointment(appointmentId: string, page = 1, pageSize = 50) {
    return this.http.get<PagedResult<DocumentMeta>>(`${this.docsBase}/by-appointment/${appointmentId}`, {
      params: new HttpParams().set('page', String(page)).set('pageSize', String(pageSize)),
    });
  }

  uploadDocument(fileId: string, file: File, appointmentId?: string, appointmentTestId?: string) {
    const form = new FormData();
    form.append('file', file, file.name);
    let params = new HttpParams();
    if (appointmentId) params = params.set('appointmentId', appointmentId);
    if (appointmentTestId) params = params.set('appointmentTestId', appointmentTestId);
    return this.http.post<DocumentMeta>(`${this.filesBase}/${fileId}/documents`, form, { params });
  }

  getDocumentMeta(id: string) {
    return this.http.get<DocumentMeta>(`${this.docsBase}/${id}`);
  }

  /** Downloads the decrypted blob (app-mediated) with response headers for filename/type. */
  downloadDocument(id: string) {
    return this.http.get(`${this.docsBase}/${id}/content`, {
      responseType: 'blob',
      observe: 'response',
    }) as import('rxjs').Observable<HttpResponse<Blob>>;
  }

  deleteDocument(id: string) {
    return this.http.delete<void>(`${this.docsBase}/${id}`);
  }
}
