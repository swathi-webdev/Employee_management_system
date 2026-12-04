import { apiClient } from '@/services/apiClient';
import type { LeaveBalance, LeaveRequestItem, LeaveType, RequestStatus } from '@/types/leave';

export const leaveService = {
  listTypes() {
    return apiClient.get<LeaveType[]>('/leaves/types');
  },

  createType(payload: {
    code: string;
    name: string;
    defaultDaysPerYear: number;
    isPaid: boolean;
  }) {
    return apiClient.post<LeaveType>('/leaves/types', payload);
  },

  listBalances(params?: { employeeId?: string; year?: number }) {
    const sp = new URLSearchParams();
    if (params?.employeeId) sp.set('employeeId', params.employeeId);
    if (params?.year) sp.set('year', String(params.year));
    const qs = sp.toString();
    return apiClient.get<LeaveBalance[]>(`/leaves/balances${qs ? `?${qs}` : ''}`);
  },

  listRequests(params?: {
    employeeId?: string;
    status?: RequestStatus | '';
    page?: number;
    limit?: number;
  }) {
    const sp = new URLSearchParams();
    if (params?.employeeId) sp.set('employeeId', params.employeeId);
    if (params?.status) sp.set('status', params.status);
    if (params?.page) sp.set('page', String(params.page));
    if (params?.limit) sp.set('limit', String(params.limit));
    const qs = sp.toString();
    return apiClient.get<LeaveRequestItem[]>(`/leaves/requests${qs ? `?${qs}` : ''}`);
  },

  submitRequest(payload: {
    leaveTypeId: string;
    startDate: string;
    endDate: string;
    reason?: string;
  }) {
    return apiClient.post<LeaveRequestItem>('/leaves/requests', payload);
  },

  approveRequest(id: string, adminRemarks?: string | null) {
    return apiClient.patch<LeaveRequestItem>(`/leaves/requests/${id}/approve`, { adminRemarks });
  },

  rejectRequest(id: string, adminRemarks?: string | null) {
    return apiClient.patch<LeaveRequestItem>(`/leaves/requests/${id}/reject`, { adminRemarks });
  },

  cancelRequest(id: string) {
    return apiClient.patch<LeaveRequestItem>(`/leaves/requests/${id}/cancel`, {});
  }
};
