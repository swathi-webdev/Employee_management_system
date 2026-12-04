import { AttendanceStatus, LatePermissionStatus } from '@prisma/client';

export interface AttendanceDTO {
  id: string;
  employeeId: string;
  attendanceDate: Date;
  punchInAt: Date;
  punchOutAt: Date | null;
  workMinutes: number | null;
  isLate: boolean;
  latePermissionId: string | null;
  status: AttendanceStatus;
  employee?: {
    id: string;
    employeeCode: string;
    firstName: string;
    lastName: string;
    department: { id: string; name: string } | null;
  };
}

export interface LatePunchRequestDTO {
  id: string;
  employeeId: string;
  targetDate: Date;
  requestedWindowStart: Date;
  requestedWindowEnd: Date;
  reason: string;
  status: LatePermissionStatus;
  reviewedById: string | null;
  reviewedAt: Date | null;
  adminRemarks: string | null;
  approvedUntil: Date | null;
  consumed: boolean;
  createdAt: Date;
}
