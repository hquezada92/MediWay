import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { environment } from '../../../environments/environment';
import {
  AppointmentHistoryDetail,
  AppointmentHistoryItem,
  NotificationItem,
  NotificationTemplate,
  PagedResult,
} from './api.models';

@Injectable({ providedIn: 'root' })
export class HistoryService {
  private readonly http = inject(HttpClient);
  private readonly base = environment.apiUrl;

  getPatientHistory(patientId: string, page = 1, pageSize = 20) {
    return this.http.get<PagedResult<AppointmentHistoryItem>>(
      `${this.base}/api/v1/patients/${patientId}/history`,
      { params: new HttpParams().set('page', String(page)).set('pageSize', String(pageSize)) },
    );
  }

  getDetail(appointmentId: string) {
    return this.http.get<AppointmentHistoryDetail>(
      `${this.base}/api/v1/appointments/${appointmentId}/history-detail`,
    );
  }
}

@Injectable({ providedIn: 'root' })
export class NotificationsService {
  private readonly http = inject(HttpClient);
  private readonly base = environment.apiUrl;

  list(opts: { appointmentId?: string; page?: number; pageSize?: number } = {}) {
    let params = new HttpParams()
      .set('page', String(opts.page ?? 1))
      .set('pageSize', String(opts.pageSize ?? 20));
    if (opts.appointmentId) params = params.set('appointmentId', opts.appointmentId);
    return this.http.get<PagedResult<NotificationItem>>(`${this.base}/api/v1/notifications`, { params });
  }

  listTemplates() {
    return this.http.get<NotificationTemplate[]>(`${this.base}/api/v1/notification-templates`);
  }

  updateTemplate(kind: string, req: { subjectTemplate: string; bodyTemplate: string; isActive: boolean }) {
    return this.http.put<NotificationTemplate>(`${this.base}/api/v1/notification-templates/${kind}`, req);
  }
}
