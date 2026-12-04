export type RequestStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'CANCELLED';

export interface LeaveType {
  id: string;
  code: string;
  name: string;
  defaultDaysPerYear: number;
  isPaid: boolean;
}

export interface LeaveBalance {
  id: string;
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

export interface LeaveRequestItem {
  id: string;
  employeeId: string;
  leaveTypeId: string;
  startDate: string;
  endDate: string;
  totalDays: number;
  reason: string;
  status: RequestStatus;
  reviewedAt: string | null;
  adminRemarks: string | null;
  createdAt: string;
  leaveType: { id: string; code: string; name: string; isPaid: boolean };
  employee: {
    id: string;
    employeeCode: string;
    firstName: string;
    lastName: string;
  };
  reviewedBy: { id: string; email: string } | null;
}
