import { RequestStatus } from '@prisma/client';

export interface PermissionRequestDTO {
  id: string;
  employeeId: string;
  requestDate: Date;
  startTime: string;
  endTime: string;
  durationMinutes: number;
  reason: string;
  status: RequestStatus;
  reviewedById: string | null;
  reviewedAt: Date | null;
  adminRemarks: string | null;
  createdAt: Date;
}
