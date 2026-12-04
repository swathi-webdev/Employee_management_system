import { apiClient } from '@/services/apiClient';
import type { Department } from '@/types/organization';

export const departmentService = {
  list(params?: { search?: string; isActive?: string; page?: number; limit?: number }) {
    const sp = new URLSearchParams();
    if (params?.search) sp.set('search', params.search);
    if (params?.isActive) sp.set('isActive', params.isActive);
    if (params?.page) sp.set('page', String(params.page));
    if (params?.limit) sp.set('limit', String(params.limit));
    const qs = sp.toString();
    return apiClient.get<Department[]>(`/departments${qs ? `?${qs}` : ''}`);
  },

  create(payload: {
    name: string;
    code: string;
    description?: string | null;
    managerId?: string | null;
  }) {
    return apiClient.post<Department>('/departments', payload);
  },

  update(
    id: string,
    payload: {
      name?: string;
      code?: string;
      description?: string | null;
      managerId?: string | null;
      isActive?: boolean;
    }
  ) {
    return apiClient.patch<Department>(`/departments/${id}`, payload);
  },

  remove(id: string) {
    return apiClient.delete<null>(`/departments/${id}`);
  }
};
