import { apiClient } from '@/services/apiClient';
import type { Project, ProjectMember, ProjectStatus } from '@/types/project';

export const projectService = {
  list(params?: { search?: string; status?: ProjectStatus | ''; page?: number; limit?: number }) {
    const sp = new URLSearchParams();
    if (params?.search) sp.set('search', params.search);
    if (params?.status) sp.set('status', params.status);
    if (params?.page) sp.set('page', String(params.page));
    if (params?.limit) sp.set('limit', String(params.limit));
    const qs = sp.toString();
    return apiClient.get<Project[]>(`/projects${qs ? `?${qs}` : ''}`);
  },

  getById(id: string) {
    return apiClient.get<Project>(`/projects/${id}`);
  },

  getNextCode() {
    return apiClient.get<{ code: string }>('/projects/next-code');
  },

  create(payload: {
    code?: string;
    name: string;
    description?: string | null;
    status: ProjectStatus;
    startDate: string;
    endDate?: string | null;
  }) {
    return apiClient.post<Project>('/projects', payload);
  },

  update(
    id: string,
    payload: {
      code?: string;
      name?: string;
      description?: string | null;
      status?: ProjectStatus;
      startDate?: string;
      endDate?: string | null;
    }
  ) {
    return apiClient.patch<Project>(`/projects/${id}`, payload);
  },

  archive(id: string) {
    return apiClient.delete<null>(`/projects/${id}`);
  },

  listMembers(projectId: string) {
    return apiClient.get<ProjectMember[]>(`/projects/${projectId}/members`);
  },

  addMember(projectId: string, payload: { employeeId: string; projectRole: string }) {
    return apiClient.post<ProjectMember>(`/projects/${projectId}/members`, payload);
  },

  removeMember(projectId: string, employeeId: string) {
    return apiClient.delete<null>(`/projects/${projectId}/members/${employeeId}`);
  }
};
