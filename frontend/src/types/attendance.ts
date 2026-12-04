export type AttendanceStatus = 'OPEN' | 'PRESENT' | 'LATE_PRESENT' | 'HALF_DAY' | 'ABSENT';
export type LatePermissionStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'EXPIRED';

export interface AttendanceRecord {
  id: string;
  employeeId: string;
  attendanceDate: string;
  punchInAt: string;
  punchOutAt: string | null;
  workMinutes: number | null;
  isLate: boolean;
  status: AttendanceStatus;
  employee?: {
    id: string;
    employeeCode: string;
    firstName: string;
    lastName: string;
    department: { id: string; name: string } | null;
  };
}

export interface LatePunchRequest {
  id: string;
  employeeId: string;
  targetDate: string;
  requestedWindowStart: string;
  requestedWindowEnd: string;
  reason: string;
  status: LatePermissionStatus;
  adminRemarks: string | null;
  approvedUntil: string | null;
  consumed: boolean;
  createdAt: string;
  employee?: {
    id: string;
    employeeCode: string;
    firstName: string;
    lastName: string;
  };
}

export interface TodayAttendanceStatus {
  serverTimeUtc: string;
  organizationDate: string;
  timezone: string;
  cutoffTime: string;
  isAfterCutoff: boolean;
  attendance: AttendanceRecord | null;
  lateRequest: LatePunchRequest | null;
}
