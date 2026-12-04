import { RequestStatus } from '@prisma/client';

export interface LeaveBalanceDTO {
  id: string;
  employeeId: string;
  leaveTypeId: string;
  year: number;
  allocatedDays: number;
  usedDays: number;
  pendingDays: number;
  leaveType: {
    id: string;
    code: string;
    name: string;
    isPaid: boolean;
  };
}

export interface LeaveRequestDTO {
  id: string;
  employeeId: string;
  leaveTypeId: string;
  startDate: Date;
  endDate: Date;
  totalDays: number;
  reason: string;
  status: RequestStatus;
  reviewedById: string | null;
  reviewedAt: Date | null;
  adminRemarks: string | null;
  createdAt: Date;
}
