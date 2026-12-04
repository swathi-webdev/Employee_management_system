import { apiClient } from '@/services/apiClient';
import type {
  TaskCommentItem,
  TaskItem,
  TaskPriority,
  TaskStatus,
  TaskStatusHistoryItem
} from '@/types/task';

export const taskService = {
  list(params?: {
    projectId?: string;
    status?: TaskStatus | '';
    priority?: TaskPriority | '';
    overdue?: string;
    search?: string;
    page?: number;
    limit?: number;
  }) {
    const sp = new URLSearchParams();
    if (params?.projectId) sp.set('projectId', params.projectId);
    if (params?.status) sp.set('status', params.status);
    if (params?.priority) sp.set('priority', params.priority);
    if (params?.overdue) sp.set('overdue', params.overdue);
    if (params?.search) sp.set('search', params.search);
    if (params?.page) sp.set('page', String(params.page));
    if (params?.limit) sp.set('limit', String(params.limit));
    const qs = sp.toString();
    return apiClient.get<TaskItem[]>(`/tasks${qs ? `?${qs}` : ''}`);
  },

  create(payload: {
    projectId: string;
    title: string;
    description?: string | null;
    assigneeId?: string | null;
    priority: TaskPriority;
    status: TaskStatus;
    startDate: string;
    dueDate: string;
  }) {
    return apiClient.post<TaskItem>('/tasks', payload);
  },

  updateStatus(id: string, payload: { status: TaskStatus; remarks?: string | null }) {
    return apiClient.patch<TaskItem>(`/tasks/${id}/status`, payload);
  },

  listHistory(id: string) {
    return apiClient.get<TaskStatusHistoryItem[]>(`/tasks/${id}/history`);
  },

  listComments(id: string) {
    return apiClient.get<TaskCommentItem[]>(`/tasks/${id}/comments`);
  },

  addComment(id: string, content: string) {
    return apiClient.post<TaskCommentItem>(`/tasks/${id}/comments`, { content });
  }
};
