import { RequestStatus, Role } from '@prisma/client';
import { prisma } from '../../config/prisma.js';
import { AuthContextUser } from '../../types/express.js';
import { notifyActiveAdmins } from '../../utils/adminNotify.js';
import { AppError } from '../../utils/appError.js';
import { recordAuditLog } from '../../utils/audit.js';
import { buildPaginationMeta, parsePagination } from '../../utils/pagination.js';
import { realtimeHub } from '../../utils/realtimeHub.js';
import { permissionsRepository } from './permissions.repository.js';
import {
  CreatePermissionRequestInput,
  ListPermissionsQuery,
  ReviewPermissionInput,
  timeToMinutes
} from './permissions.validation.js';

function requireEmployeeId(actor: AuthContextUser): string {
  if (!actor.employeeId) {
    throw new AppError(403, 'EMPLOYEE_PROFILE_REQUIRED', 'Employee profile required');
  }
  return actor.employeeId;
}

export const permissionsService = {
  async list(actor: AuthContextUser, query: ListPermissionsQuery) {
    const { page, limit, skip } = parsePagination(query as Record<string, unknown>);
    const employeeId =
      actor.role === Role.EMPLOYEE ? requireEmployeeId(actor) : query.employeeId;

    const { items, total } = await permissionsRepository.findMany({
      employeeId,
      status: query.status,
      skip,
      take: limit
    });

    return {
      items,
      meta: buildPaginationMeta(total, page, limit)
    };
  },

  async submit(
    actor: AuthContextUser,
    input: CreatePermissionRequestInput,
    meta: { ipAddress?: string; userAgent?: string }
  ) {
    const employeeId = requireEmployeeId(actor);
    const durationMinutes = timeToMinutes(input.endTime) - timeToMinutes(input.startTime);

    const created = await permissionsRepository.create({
      employeeId,
      requestDate: input.requestDate,
      startTime: input.startTime,
      endTime: input.endTime,
      durationMinutes,
      reason: input.reason
    });

    await Promise.all([
      notifyActiveAdmins({
        type: 'PERMISSION_REQUESTED',
        title: 'New Permission Request',
        message: `${created.employee.firstName} ${created.employee.lastName} (${created.employee.employeeCode}) requested permission on ${input.requestDate.toISOString().slice(0, 10)} (${input.startTime}-${input.endTime}).`,
        entityType: 'PERMISSION_REQUEST',
        entityId: created.id
      }),
      recordAuditLog({
        actorUserId: actor.id,
        action: 'PERMISSION_REQUEST_SUBMITTED',
        entityType: 'PERMISSION_REQUEST',
        entityId: created.id,
        afterState: {
          requestDate: input.requestDate.toISOString(),
          startTime: input.startTime,
          endTime: input.endTime,
          durationMinutes
        },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent
      })
    ]);

    realtimeHub.emitToUser(actor.id, {
      type: 'PERMISSION_REQUESTED',
      resource: 'PERMISSION_REQUEST',
      entityId: created.id
    });

    return created;
  },

  async review(
    actorUserId: string,
    id: string,
    decision: 'APPROVED' | 'REJECTED',
    input: ReviewPermissionInput,
    meta: { ipAddress?: string; userAgent?: string }
  ) {
    const existing = await permissionsRepository.findById(id);
    if (!existing) {
      throw new AppError(404, 'PERMISSION_NOT_FOUND', 'Permission request not found');
    }
    if (existing.status !== RequestStatus.PENDING) {
      throw new AppError(
        409,
        'REQUEST_ALREADY_REVIEWED',
        'Only pending permission requests can be reviewed'
      );
    }

    const updated = await permissionsRepository.update(id, {
      status: decision,
      reviewedBy: { connect: { id: actorUserId } },
      reviewedAt: new Date(),
      adminRemarks: input.adminRemarks ?? null
    });

    const decisionType = decision === 'APPROVED' ? 'PERMISSION_APPROVED' : 'PERMISSION_REJECTED';
    const decisionTitle = `Permission Request ${decision === 'APPROVED' ? 'Approved' : 'Rejected'}`;
    const decisionMessage = `Your permission request for ${existing.requestDate.toISOString().slice(0, 10)} (${existing.startTime}-${existing.endTime}) was ${decision.toLowerCase()}.`;

    await Promise.all([
      prisma.notification.create({
        data: {
          userId: existing.employee.userId,
          type: decisionType,
          title: decisionTitle,
          message: decisionMessage,
          entityType: 'PERMISSION_REQUEST',
          entityId: id
        }
      }),
      recordAuditLog({
        actorUserId,
        action: `PERMISSION_REQUEST_${decision}`,
        entityType: 'PERMISSION_REQUEST',
        entityId: id,
        beforeState: { status: existing.status },
        afterState: {
          status: decision,
          requestDate: existing.requestDate.toISOString(),
          startTime: existing.startTime,
          endTime: existing.endTime
        },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent
      })
    ]);

    realtimeHub.emitToUser(existing.employee.userId, {
      type: decisionType,
      resource: 'PERMISSION_REQUEST',
      entityId: id,
      title: decisionTitle,
      message: decisionMessage
    });
    realtimeHub.emitToRole(Role.ADMIN, {
      type: decisionType,
      resource: 'PERMISSION_REQUEST',
      entityId: id
    });

    return updated;
  },

  async cancel(
    actor: AuthContextUser,
    id: string,
    meta: { ipAddress?: string; userAgent?: string }
  ) {
    const existing = await permissionsRepository.findById(id);
    if (!existing) {
      throw new AppError(404, 'PERMISSION_NOT_FOUND', 'Permission request not found');
    }
    if (actor.role === Role.EMPLOYEE && existing.employeeId !== actor.employeeId) {
      throw new AppError(403, 'FORBIDDEN', 'You can only cancel your own permission requests');
    }
    if (existing.status !== RequestStatus.PENDING) {
      throw new AppError(409, 'CANNOT_CANCEL', 'Only pending permission requests can be cancelled');
    }

    const updated = await permissionsRepository.update(id, {
      status: RequestStatus.CANCELLED
    });

    await recordAuditLog({
      actorUserId: actor.id,
      action: 'PERMISSION_REQUEST_CANCELLED',
      entityType: 'PERMISSION_REQUEST',
      entityId: id,
      beforeState: { status: existing.status },
      afterState: { status: RequestStatus.CANCELLED },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent
    });

    realtimeHub.emitToRole(Role.ADMIN, {
      type: 'PERMISSION_CANCELLED',
      resource: 'PERMISSION_REQUEST',
      entityId: id
    });
    realtimeHub.emitToUser(actor.id, {
      type: 'PERMISSION_CANCELLED',
      resource: 'PERMISSION_REQUEST',
      entityId: id
    });

    return updated;
  }
};
