import { apiClient } from '@/services/apiClient';
import type { EmployeeStatus } from '@/types/auth';
import type { CreateEmployeeResponse, EmployeeRecord } from '@/types/organization';

export const employeeService = {
  list(params?: {
    search?: string;
    departmentId?: string;
    status?: EmployeeStatus | '';
    page?: number;
    limit?: number;
  }) {
    const sp = new URLSearchParams();
    if (params?.search) sp.set('search', params.search);
    if (params?.departmentId) sp.set('departmentId', params.departmentId);
    if (params?.status) sp.set('status', params.status);
    if (params?.page) sp.set('page', String(params.page));
    if (params?.limit) sp.set('limit', String(params.limit));
    const qs = sp.toString();
    return apiClient.get<EmployeeRecord[]>(`/employees${qs ? `?${qs}` : ''}`);
  },

  create(payload: {
    email: string;
    employeeCode: string;
    firstName: string;
    lastName: string;
    designation: string;
    phone?: string | null;
    departmentId?: string | null;
    joinDate: string;
    credentialMode: 'TEMPORARY_PASSWORD' | 'CUSTOM_PASSWORD' | 'ACTIVATION_LINK';
    initialPassword?: string;
    mustChangePassword?: boolean;
  }) {
    return apiClient.post<CreateEmployeeResponse>('/employees', payload);
  },

  update(
    id: string,
    payload: {
      email?: string;
      newPassword?: string;
      firstName?: string;
      lastName?: string;
      designation?: string;
      phone?: string | null;
      departmentId?: string | null;
      joinDate?: string;
    }
  ) {
    return apiClient.patch<EmployeeRecord>(`/employees/${id}`, payload);
  },

  updateStatus(id: string, status: EmployeeStatus) {
    return apiClient.patch<EmployeeRecord>(`/employees/${id}/status`, { status });
  },

  resetCredentials(
    userId: string,
    mode: 'TEMPORARY_PASSWORD' | 'CUSTOM_PASSWORD' | 'ACTIVATION_LINK',
    options?: { newPassword?: string; mustChangePassword?: boolean }
  ) {
    return apiClient.post<{
      userId: string;
      email: string;
      temporaryPassword?: string;
      activationToken?: string;
      activationExpiresAt?: string;
    }>('/auth/reset-password', { userId, mode, ...options });
  },

  getMyProfile() {
    return apiClient.get<EmployeeRecord>('/employees/me/profile');
  },

  updateMyProfile(payload: { phone?: string | null }) {
    return apiClient.patch<EmployeeRecord>('/employees/me/profile', payload);
  }
};
