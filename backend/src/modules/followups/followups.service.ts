import { FollowupStatus, Role } from '@prisma/client';
import { prisma } from '../../config/prisma.js';
import { AuthContextUser } from '../../types/express.js';
import { notifyActiveAdmins } from '../../utils/adminNotify.js';
import { AppError } from '../../utils/appError.js';
import { recordAuditLog } from '../../utils/audit.js';
import { buildPaginationMeta, parsePagination } from '../../utils/pagination.js';
import { realtimeHub } from '../../utils/realtimeHub.js';
import { projectsRepository } from '../projects/projects.repository.js';
import { followupsRepository } from './followups.repository.js';
import {
  CreateFollowupInput,
  ListFollowupsQuery,
  UpdateFollowupInput
} from './followups.validation.js';

export const followupsService = {
  async list(actor: AuthContextUser, query: ListFollowupsQuery) {
    const { page, limit, skip } = parsePagination(query as Record<string, unknown>);
    const assigneeId =
      actor.role === Role.EMPLOYEE ? (actor.employeeId ?? '__NONE__') : query.assigneeId;

    const { items, total } = await followupsRepository.findMany({
      projectId: query.projectId,
      assigneeId,
      status: query.status,
      priority: query.priority,
      search: query.search,
      skip,
      take: limit
    });

    return {
      items,
      meta: buildPaginationMeta(total, page, limit)
    };
  },

  async getById(actor: AuthContextUser, id: string) {
    const item = await followupsRepository.findById(id);
    if (!item) {
      throw new AppError(404, 'FOLLOWUP_NOT_FOUND', 'Follow-up not found');
    }
    if (actor.role === Role.EMPLOYEE && item.assigneeId !== actor.employeeId) {
      throw new AppError(403, 'FORBIDDEN', 'You can only access follow-ups assigned to you');
    }
    return item;
  },

  async create(
    actor: AuthContextUser,
    input: CreateFollowupInput,
    meta: { ipAddress?: string; userAgent?: string }
  ) {
    const targetAssigneeId =
      actor.role === Role.EMPLOYEE ? actor.employeeId : input.assigneeId;

    if (!targetAssigneeId) {
      throw new AppError(400, 'ASSIGNEE_REQUIRED', 'Assignee employee is required');
    }

    if (actor.role === Role.EMPLOYEE) {
      const isMember = await projectsRepository.isMember(input.projectId, targetAssigneeId);
      if (!isMember) {
        throw new AppError(
          403,
          'PROJECT_ACCESS_DENIED',
          'You can only add follow-ups inside assigned projects'
        );
      }
    }

    const [project, assignee] = await Promise.all([
      prisma.project.findFirst({ where: { id: input.projectId, deletedAt: null } }),
      prisma.employee.findFirst({
        where: { id: targetAssigneeId, deletedAt: null, status: 'ACTIVE' },
        select: { id: true, userId: true, firstName: true, lastName: true }
      })
    ]);

    if (!project) {
      throw new AppError(404, 'PROJECT_NOT_FOUND', 'Project not found');
    }
    if (!assignee) {
      throw new AppError(404, 'EMPLOYEE_NOT_FOUND', 'Active assignee employee not found');
    }

    const created = await followupsRepository.create({
      projectId: input.projectId,
      assigneeId: targetAssigneeId,
      createdById: actor.id,
      title: input.title,
      description: input.description ?? null,
      priority: input.priority,
      dueDate: input.dueDate,
      remarks: input.remarks ?? null
    });

    const followupTitle = `New follow-up: ${created.title}`;
    const followupMessage = `You have been assigned a follow-up on project ${project.code}.`;

    await Promise.all([
      actor.role === Role.ADMIN
        ? prisma.notification.create({
            data: {
              userId: assignee.userId,
              type: 'FOLLOWUP_ASSIGNED',
              title: followupTitle,
              message: followupMessage,
              entityType: 'FOLLOWUP',
              entityId: created.id
            }
          })
        : notifyActiveAdmins({
            type: 'FOLLOWUP_CREATED',
            title: `New Follow-up: ${created.title}`,
            message: `${assignee.firstName} ${assignee.lastName} added a follow-up on project ${project.code}.`,
            entityType: 'FOLLOWUP',
            entityId: created.id
          }),
      recordAuditLog({
        actorUserId: actor.id,
        action: 'FOLLOWUP_CREATED',
        entityType: 'FOLLOWUP',
        entityId: created.id,
        afterState: {
          projectId: input.projectId,
          assigneeId: targetAssigneeId,
          title: created.title
        },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent
      })
    ]);

    if (actor.role === Role.ADMIN) {
      realtimeHub.emitToUser(assignee.userId, {
        type: 'FOLLOWUP_ASSIGNED',
        resource: 'FOLLOWUP',
        entityId: created.id,
        title: followupTitle,
        message: followupMessage
      });
      realtimeHub.emitToRole(Role.ADMIN, {
        type: 'FOLLOWUP_CREATED',
        resource: 'FOLLOWUP',
        entityId: created.id
      });
    } else {
      realtimeHub.emitToUser(actor.id, {
        type: 'FOLLOWUP_CREATED',
        resource: 'FOLLOWUP',
        entityId: created.id
      });
    }

    return created;
  },

  async update(
    actor: AuthContextUser,
    id: string,
    input: UpdateFollowupInput,
    meta: { ipAddress?: string; userAgent?: string }
  ) {
    const existing = await this.getById(actor, id);

    const isEmployee = actor.role === Role.EMPLOYEE;
    if (
      isEmployee &&
      (input.title !== undefined ||
        input.description !== undefined ||
        input.assigneeId !== undefined ||
        input.priority !== undefined ||
        input.dueDate !== undefined)
    ) {
      throw new AppError(
        403,
        'FORBIDDEN',
        'Employees can only update follow-up status and remarks'
      );
    }

    const nextStatus = input.status ?? existing.status;
    const completedAt =
      input.status !== undefined
        ? nextStatus === FollowupStatus.COMPLETED
          ? new Date()
          : null
        : undefined;

    const updated = await followupsRepository.update(id, {
      ...(input.title !== undefined ? { title: input.title } : {}),
      ...(input.description !== undefined ? { description: input.description } : {}),
      ...(input.priority !== undefined ? { priority: input.priority } : {}),
      ...(input.dueDate !== undefined ? { dueDate: input.dueDate } : {}),
      ...(input.status !== undefined ? { status: input.status } : {}),
      ...(input.remarks !== undefined ? { remarks: input.remarks } : {}),
      ...(completedAt !== undefined ? { completedAt } : {}),
      ...(input.assigneeId !== undefined
        ? { assignee: { connect: { id: input.assigneeId } } }
        : {})
    });

    await recordAuditLog({
      actorUserId: actor.id,
      action: 'FOLLOWUP_UPDATED',
      entityType: 'FOLLOWUP',
      entityId: id,
      beforeState: { status: existing.status, remarks: existing.remarks },
      afterState: { status: updated.status, remarks: updated.remarks },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent
    });

    if (existing.assignee?.userId) {
      realtimeHub.emitToUser(existing.assignee.userId, {
        type: 'FOLLOWUP_UPDATED',
        resource: 'FOLLOWUP',
        entityId: id
      });
    }
    realtimeHub.emitToRole(Role.ADMIN, {
      type: 'FOLLOWUP_UPDATED',
      resource: 'FOLLOWUP',
      entityId: id
    });

    return updated;
  }
};
