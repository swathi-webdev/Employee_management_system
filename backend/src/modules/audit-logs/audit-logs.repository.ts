import { Prisma } from '@prisma/client';
import { prisma } from '../../config/prisma.js';

export const auditLogsRepository = {
  async findMany(params: {
    action?: string;
    entityType?: string;
    actorUserId?: string;
    skip: number;
    take: number;
  }) {
    const where: Prisma.AuditLogWhereInput = {
      ...(params.action
        ? { action: { contains: params.action, mode: 'insensitive' } }
        : {}),
      ...(params.entityType
        ? { entityType: { equals: params.entityType, mode: 'insensitive' } }
        : {}),
      ...(params.actorUserId ? { actorUserId: params.actorUserId } : {})
    };

    const [items, total] = await Promise.all([
      prisma.auditLog.findMany({
        where,
        include: {
          actorUser: {
            select: {
              id: true,
              email: true,
              role: true
            }
          }
        },
        orderBy: { createdAt: 'desc' },
        skip: params.skip,
        take: params.take
      }),
      prisma.auditLog.count({ where })
    ]);

    return { items, total };
  },

  async getOrCreateSettings() {
    const existing = await prisma.organizationSetting.findFirst();
    if (existing) return existing;
    return prisma.organizationSetting.create({
      data: {}
    });
  },

  updateSettings(id: string, data: Prisma.OrganizationSettingUpdateInput) {
    return prisma.organizationSetting.update({
      where: { id },
      data
    });
  }
};
