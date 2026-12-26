import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { environment } from '../../../environments/environment';
import {
  Appointment,
  AppointmentTest,
  AppointmentTestRequest,
  CreateAppointmentRequest,
  PagedResult,
  Prescription,
  UpdateAppointmentTestRequest,
} from './api.models';

export interface AppointmentListFilters {
  patientId?: string;
  doctorId?: string;
  from?: string;
  to?: string;
  page?: number;
  pageSize?: number;
}

@Injectable({ providedIn: 'root' })
export class AppointmentsService {
  private readonly http = inject(HttpClient);
  private readonly base = `${environment.apiUrl}/api/v1/appointments`;

  list(f: AppointmentListFilters = {}) {
    let params = new HttpParams()
      .set('page', String(f.page ?? 1))
      .set('pageSize', String(f.pageSize ?? 10));
    if (f.patientId) params = params.set('patientId', f.patientId);
    if (f.doctorId) params = params.set('doctorId', f.doctorId);
    if (f.from) params = params.set('from', f.from);
    if (f.to) params = params.set('to', f.to);
    return this.http.get<PagedResult<Appointment>>(this.base, { params });
  }

  get(id: string) {
    return this.http.get<Appointment>(`${this.base}/${id}`);
  }

  create(req: CreateAppointmentRequest) {
    return this.http.post<Appointment>(this.base, req);
  }

  reschedule(id: string, newScheduledAt: string, reason?: string) {
    return this.http.put<Appointment>(`${this.base}/${id}/reschedule`, { newScheduledAt, reason });
  }

  cancel(id: string, reason?: string) {
    return this.http.put<Appointment>(`${this.base}/${id}/cancel`, { reason });
  }

  complete(id: string) {
    return this.http.put<Appointment>(`${this.base}/${id}/complete`, {});
  }

  updateNotes(id: string, notes: string | null) {
    return this.http.put<Appointment>(`${this.base}/${id}/notes`, { notes });
  }

  addTest(id: string, req: AppointmentTestRequest) {
    return this.http.post<AppointmentTest>(`${this.base}/${id}/tests`, req);
  }

  updateTest(id: string, testId: string, req: UpdateAppointmentTestRequest) {
    return this.http.put<AppointmentTest>(`${this.base}/${id}/tests/${testId}`, req);
  }

  deleteTest(id: string, testId: string) {
    return this.http.delete<void>(`${this.base}/${id}/tests/${testId}`);
  }

  scheduleNext(id: string, scheduledAt: string, durationMinutes: number, reason?: string) {
    return this.http.post<Appointment>(`${this.base}/${id}/next`, { scheduledAt, durationMinutes, reason });
  }

  addPrescription(id: string, req: { title: string; instructions?: string | null; items: { medication: string; dosage?: string | null; frequency?: string | null; duration?: string | null }[] }) {
    return this.http.post<Prescription>(`${this.base}/${id}/prescriptions`, req);
  }

  listPrescriptions(id: string) {
    return this.http.get<Prescription[]>(`${this.base}/${id}/prescriptions`);
  }
}
