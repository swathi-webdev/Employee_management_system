import { Prisma } from '@prisma/client';
import { prisma } from '../../config/prisma.js';

export const notificationsRepository = {
  async findByUser(params: {
    userId: string;
    unreadOnly?: boolean;
    skip: number;
    take: number;
  }) {
    const where: Prisma.NotificationWhereInput = {
      userId: params.userId,
      ...(params.unreadOnly ? { isRead: false } : {})
    };

    const [items, total, unreadCount] = await Promise.all([
      prisma.notification.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: params.skip,
        take: params.take
      }),
      prisma.notification.count({ where }),
      prisma.notification.count({ where: { userId: params.userId, isRead: false } })
    ]);

    return { items, total, unreadCount };
  },

  findById(id: string) {
    return prisma.notification.findUnique({ where: { id } });
  },

  markAsRead(id: string) {
    return prisma.notification.update({
      where: { id },
      data: { isRead: true, readAt: new Date() }
    });
  },

  markAllAsRead(userId: string) {
    return prisma.notification.updateMany({
      where: { userId, isRead: false },
      data: { isRead: true, readAt: new Date() }
    });
  },

  countUnread(userId: string) {
    return prisma.notification.count({
      where: { userId, isRead: false }
    });
  }
};
