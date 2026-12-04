import { Prisma } from '@prisma/client';
import { prisma } from '../config/prisma.js';

export interface AuditEntryInput {
  actorUserId?: string;
  action: string;
  entityType: string;
  entityId?: string;
  beforeState?: Prisma.InputJsonValue;
  afterState?: Prisma.InputJsonValue;
  ipAddress?: string;
  userAgent?: string;
}

export async function recordAuditLog(
  input: AuditEntryInput,
  tx?: Prisma.TransactionClient
) {
  const client = tx ?? prisma;
  return client.auditLog.create({
    data: {
      actorUserId: input.actorUserId,
      action: input.action,
      entityType: input.entityType,
      entityId: input.entityId,
      beforeState: input.beforeState,
      afterState: input.afterState,
      ipAddress: input.ipAddress,
      userAgent: input.userAgent
    }
  });
}
