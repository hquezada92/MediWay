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

export interface Appointment {
  id: string;
  patientId: string;
  doctorId: string;
  scheduledAt: string;
  durationMinutes: number;
  status: string;
  reason?: string | null;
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
  createdAt: string;
}
