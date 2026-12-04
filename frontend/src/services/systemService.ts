import { apiClient } from '@/services/apiClient';
import type { NotificationItem } from '@/types/system';

export const systemService = {
  listNotifications(params?: { unreadOnly?: boolean; page?: number; limit?: number }) {
    const sp = new URLSearchParams();
    if (params?.unreadOnly) sp.set('unreadOnly', 'true');
    if (params?.page) sp.set('page', String(params.page));
    if (params?.limit) sp.set('limit', String(params.limit));
    const qs = sp.toString();
    return apiClient.get<{ items: NotificationItem[]; unreadCount: number }>(
      `/notifications${qs ? `?${qs}` : ''}`
    );
  },

  markNotificationRead(id: string) {
    return apiClient.patch<NotificationItem>(`/notifications/${id}/read`, {});
  },

  markAllNotificationsRead() {
    return apiClient.patch<{ updatedCount: number }>('/notifications/read-all', {});
  }
};
