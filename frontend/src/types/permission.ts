import type { RequestStatus } from './leave';

export interface PermissionRequestItem {
  id: string;
  employeeId: string;
  requestDate: string;
  startTime: string;
  endTime: string;
  durationMinutes: number;
  reason: string;
  status: RequestStatus;
  reviewedAt: string | null;
  adminRemarks: string | null;
  createdAt: string;
  employee: {
    id: string;
    employeeCode: string;
    firstName: string;
    lastName: string;
  };
  reviewedBy: { id: string; email: string } | null;
}
