import { apiClient } from '@/services/apiClient';
import type { FollowupItem, FollowupStatus } from '@/types/followup';
import type { TaskPriority } from '@/types/task';

export const followupService = {
  list(params?: {
    projectId?: string;
    status?: FollowupStatus | '';
    priority?: TaskPriority | '';
    search?: string;
    page?: number;
    limit?: number;
  }) {
    const sp = new URLSearchParams();
    if (params?.projectId) sp.set('projectId', params.projectId);
    if (params?.status) sp.set('status', params.status);
    if (params?.priority) sp.set('priority', params.priority);
    if (params?.search) sp.set('search', params.search);
    if (params?.page) sp.set('page', String(params.page));
    if (params?.limit) sp.set('limit', String(params.limit));
    const qs = sp.toString();
    return apiClient.get<FollowupItem[]>(`/followups${qs ? `?${qs}` : ''}`);
  },

  create(payload: {
    projectId: string;
    assigneeId?: string;
    title: string;
    description?: string | null;
    priority: TaskPriority;
    dueDate: string;
    remarks?: string | null;
  }) {
    return apiClient.post<FollowupItem>('/followups', payload);
  },

  update(
    id: string,
    payload: {
      status?: FollowupStatus;
      remarks?: string | null;
      priority?: TaskPriority;
      dueDate?: string;
    }
  ) {
    return apiClient.patch<FollowupItem>(`/followups/${id}`, payload);
  }
};
