import { apiClient } from '@/services/apiClient';
import type { RequestStatus } from '@/types/leave';
import type { PermissionRequestItem } from '@/types/permission';

export const permissionService = {
  list(params?: {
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
    return apiClient.get<PermissionRequestItem[]>(`/permissions${qs ? `?${qs}` : ''}`);
  },

  submit(payload: {
    requestDate: string;
    startTime: string;
    endTime: string;
    reason: string;
  }) {
    return apiClient.post<PermissionRequestItem>('/permissions', payload);
  },

  approve(id: string, adminRemarks?: string | null) {
    return apiClient.patch<PermissionRequestItem>(`/permissions/${id}/approve`, { adminRemarks });
  },

  reject(id: string, adminRemarks?: string | null) {
    return apiClient.patch<PermissionRequestItem>(`/permissions/${id}/reject`, { adminRemarks });
  },

  cancel(id: string) {
    return apiClient.patch<PermissionRequestItem>(`/permissions/${id}/cancel`, {});
  }
};
