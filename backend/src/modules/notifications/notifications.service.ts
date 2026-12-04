import { AppError } from '../../utils/appError.js';
import { buildPaginationMeta, parsePagination } from '../../utils/pagination.js';
import { realtimeHub } from '../../utils/realtimeHub.js';
import { notificationsRepository } from './notifications.repository.js';
import { ListNotificationsQuery } from './notifications.validation.js';

export const notificationsService = {
  async list(userId: string, query: ListNotificationsQuery) {
    const { page, limit, skip } = parsePagination(query as Record<string, unknown>);
    const { items, total, unreadCount } = await notificationsRepository.findByUser({
      userId,
      unreadOnly: query.unreadOnly === 'true',
      skip,
      take: limit
    });

    return {
      items,
      unreadCount,
      meta: buildPaginationMeta(total, page, limit)
    };
  },

  async countUnread(userId: string) {
    return notificationsRepository.countUnread(userId);
  },

  async markRead(userId: string, id: string) {
    const item = await notificationsRepository.findById(id);
    if (!item) {
      throw new AppError(404, 'NOTIFICATION_NOT_FOUND', 'Notification not found');
    }
    if (item.userId !== userId) {
      throw new AppError(403, 'FORBIDDEN', 'You can only mark your own notifications as read');
    }
    if (item.isRead) return item;
    const updated = await notificationsRepository.markAsRead(id);
    realtimeHub.emitToUser(userId, {
      type: 'NOTIFICATION_READ',
      resource: 'NOTIFICATION',
      entityId: id
    });
    return updated;
  },

  async markAllRead(userId: string) {
    const res = await notificationsRepository.markAllAsRead(userId);
    realtimeHub.emitToUser(userId, {
      type: 'NOTIFICATIONS_READ_ALL',
      resource: 'NOTIFICATION'
    });
    return { updatedCount: res.count };
  }
};
