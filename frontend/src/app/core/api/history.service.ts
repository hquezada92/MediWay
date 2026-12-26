import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { environment } from '../../../environments/environment';
import {
  AppointmentHistoryDetail,
  AppointmentHistoryItem,
  HistoryPatientFileItem,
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

  getPatientFiles(patientId: string) {
    return this.http.get<HistoryPatientFileItem[]>(
      `${this.base}/api/v1/patients/${patientId}/history/files`,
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

  list(opts: { appointmentId?: string; unreadOnly?: boolean; page?: number; pageSize?: number } = {}) {
    let params = new HttpParams()
      .set('page', String(opts.page ?? 1))
      .set('pageSize', String(opts.pageSize ?? 20));
    if (opts.appointmentId) params = params.set('appointmentId', opts.appointmentId);
    if (opts.unreadOnly) params = params.set('unreadOnly', 'true');
    return this.http.get<PagedResult<NotificationItem>>(`${this.base}/api/v1/notifications`, { params });
  }

  get(id: string) {
    return this.http.get<NotificationItem>(`${this.base}/api/v1/notifications/${id}`);
  }

  getUnreadCount() {
    return this.http.get<{ unreadCount: number }>(`${this.base}/api/v1/notifications/unread-count`);
  }

  markRead(id: string) {
    return this.http.post<{ notificationId: string; isRead: boolean; readAt: string }>(
      `${this.base}/api/v1/notifications/${id}/read`,
      {},
    );
  }

  markAllRead() {
    return this.http.post<{ markedCount: number }>(`${this.base}/api/v1/notifications/read-all`, {});
  }

  listTemplates() {
    return this.http.get<NotificationTemplate[]>(`${this.base}/api/v1/notification-templates`);
  }

  updateTemplate(kind: string, req: { subjectTemplate: string; bodyTemplate: string; isActive: boolean }) {
    return this.http.put<NotificationTemplate>(`${this.base}/api/v1/notification-templates/${kind}`, req);
  }
}
