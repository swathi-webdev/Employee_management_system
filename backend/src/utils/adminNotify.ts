import { Role } from '@prisma/client';
import { prisma } from '../config/prisma.js';
import { entityTypeToResource, realtimeHub } from './realtimeHub.js';

export async function notifyActiveAdmins(params: {
  type: string;
  title: string;
  message: string;
  entityType: string;
  entityId: string;
}) {
  const admins = await prisma.user.findMany({
    where: { role: Role.ADMIN, isActive: true },
    select: { id: true }
  });

  if (!admins || admins.length === 0) return;

  await prisma.notification.createMany({
    data: admins.map((admin) => ({
      userId: admin.id,
      type: params.type,
      title: params.title,
      message: params.message,
      entityType: params.entityType,
      entityId: params.entityId
    }))
  });

  realtimeHub.emitToUsers(
    admins.map((admin) => admin.id),
    {
      type: params.type,
      resource: entityTypeToResource(params.entityType),
      entityId: params.entityId,
      title: params.title,
      message: params.message
    }
  );
}
