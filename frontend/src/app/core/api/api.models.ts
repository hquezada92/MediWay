export interface PagedResult<T> {
  items: T[];
  page: number;
  pageSize: number;
  totalCount: number;
  totalPages: number;
  hasPrevious: boolean;
  hasNext: boolean;
}

export interface Patient {
  id: string;
  firstName: string;
  lastName: string;
  email?: string | null;
  phone?: string | null;
  dateOfBirth?: string | null;
  nationalId?: string | null;
  tenantId: string;
}

export interface PatientRequest {
  firstName: string;
  lastName: string;
  email?: string | null;
  phone?: string | null;
  dateOfBirth?: string | null;
  nationalId?: string | null;
  notes?: string | null;
}

export interface AppointmentTest {
  id: string;
  testName: string;
  notes?: string | null;
  isCompleted: boolean;
}

export interface ClinicTest {
  id: string;
  name: string;
  category?: string | null;
  defaultNotes?: string | null;
  isActive: boolean;
  createdAt: string;
}

export interface CreateClinicTestRequest {
  name: string;
  category?: string | null;
  defaultNotes?: string | null;
}

export interface UpdateClinicTestRequest {
  name: string;
  category?: string | null;
  defaultNotes?: string | null;
  isActive: boolean;
}

export interface Appointment {
  id: string;
  patientId: string;
  doctorId: string;
  scheduledAt: string;
  durationMinutes: number;
  status: string;
  reason?: string | null;
  notes?: string | null;
  cancelReason?: string | null;
  previousScheduledAt?: string | null;
  previousAppointmentId?: string | null;
  tests: AppointmentTest[];
  createdAt: string;
}

export interface AppointmentTestRequest {
  testName: string;
  notes?: string | null;
}

export interface UpdateAppointmentTestRequest {
  testName: string;
  notes?: string | null;
  isCompleted: boolean;
}

export interface CreateAppointmentRequest {
  patientId: string;
  doctorId?: string | null;
  scheduledAt: string;
  durationMinutes: number;
  reason?: string | null;
  tests?: AppointmentTestRequest[] | null;
}

export interface PrescriptionItem {
  id: string;
  medication: string;
  dosage?: string | null;
  frequency?: string | null;
  duration?: string | null;
}

export interface Prescription {
  id: string;
  appointmentId: string;
  patientId: string;
  title: string;
  instructions?: string | null;
  items: PrescriptionItem[];
  createdAt: string;
}

export interface PatientFile {
  id: string;
  patientId: string;
  title: string;
  description?: string | null;
  createdAt: string;
}

export interface DocumentMeta {
  id: string;
  patientFileId: string;
  fileName: string;
  contentType: string;
  sizeBytes: number;
  sha256Hash: string;
  appointmentId?: string | null;
  appointmentTestId?: string | null;
  createdAt: string;
}

export interface HistoryTestPreview {
  id: string;
  testName: string;
  notes?: string | null;
  isCompleted: boolean;
}

export interface HistoryDocumentPreview {
  id: string;
  patientFileId: string;
  fileName: string;
  contentType: string;
  sizeBytes: number;
  appointmentId?: string | null;
  appointmentTestId?: string | null;
  createdAt: string;
}

export interface HistoryPatientFileItem {
  id: string;
  title: string;
  description?: string | null;
  createdAt: string;
  documents: HistoryDocumentPreview[];
}

export interface AppointmentHistoryItem {
  appointmentId: string;
  scheduledAt: string;
  status: string;
  doctorId: string;
  reason?: string | null;
  notes?: string | null;
  tests: HistoryTestPreview[];
  documents: HistoryDocumentPreview[];
}

export interface HistoryPrescriptionPreview {
  id: string;
  title: string;
  itemCount: number;
  createdAt: string;
}

export interface HistoryNotificationPreview {
  id: string;
  kind: string;
  title: string;
  status: string;
  sentAt?: string | null;
  createdAt: string;
}

export interface AppointmentHistoryDetail {
  appointment: AppointmentHistoryItem;
  prescriptions: HistoryPrescriptionPreview[];
  notifications: HistoryNotificationPreview[];
}

export interface NotificationItem {
  id: string;
  kind: string;
  appointmentId?: string | null;
  patientId?: string | null;
  patientName?: string | null;
  doctorName?: string | null;
  recipientEmail?: string | null;
  channel: string;
  title: string;
  body: string;
  status: string;
  sentAt?: string | null;
  failedReason?: string | null;
  appointmentScheduledAt?: string | null;
  appointmentStatus?: string | null;
  appointmentReason?: string | null;
  paymentId?: string | null;
  paymentReference?: string | null;
  paymentAmountCents?: number | null;
  paymentCurrency?: string | null;
  paymentStatus?: string | null;
  paymentDescription?: string | null;
  isRead: boolean;
  readAt?: string | null;
  createdAt: string;
}

export interface NotificationTemplate {
  id: string;
  kind: string;
  subjectTemplate: string;
  bodyTemplate: string;
  isActive: boolean;
}

export interface Payment {
  id: string;
  reference: string;
  patientId: string;
  appointmentId?: string | null;
  amountCents: number;
  currency: string;
  status: string;
  provider: string;
  paymentUrl?: string | null;
  description?: string | null;
  paidAt?: string | null;
  createdAt: string;
}

export interface Tenant {
  id: string;
  name: string;
  slug: string;
  status: string;
  createdAt: string;
  updatedAt?: string | null;
}

export interface User {
  id: string;
  email: string;
  displayName?: string | null;
  tenantId?: string | null;
  roles: string[];
  isActive: boolean;
}

export interface AuditLogItem {
  id: string;
  tenantId?: string | null;
  occurredAt: string;
  actorUserId?: string | null;
  actorEmail?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  changedFields?: string | null;
  correlationId?: string | null;
  ipAddress?: string | null;
  details?: string | null;
}

export interface AuditLogPage extends PagedResult<AuditLogItem> {
  nextCursor?: string | null;
}
