import { Role, TaskStatus } from '@prisma/client';
import { prisma } from '../../config/prisma.js';
import { AuthContextUser } from '../../types/express.js';
import { AppError } from '../../utils/appError.js';
import { recordAuditLog } from '../../utils/audit.js';
import { buildPaginationMeta, parsePagination } from '../../utils/pagination.js';
import { realtimeHub } from '../../utils/realtimeHub.js';
import { projectsRepository } from '../projects/projects.repository.js';
import { tasksRepository } from './tasks.repository.js';
import {
  CreateTaskCommentInput,
  CreateTaskInput,
  ListTasksQuery,
  UpdateTaskInput,
  UpdateTaskStatusInput
} from './tasks.validation.js';

async function assertProjectAccess(actor: AuthContextUser, projectId: string) {
  const project = await projectsRepository.findById(projectId);
  if (!project) {
    throw new AppError(404, 'PROJECT_NOT_FOUND', 'Project not found');
  }

  if (actor.role === Role.EMPLOYEE) {
    if (!actor.employeeId || !(await projectsRepository.isMember(projectId, actor.employeeId))) {
      throw new AppError(
        403,
        'PROJECT_ACCESS_DENIED',
        'You can only access or create tasks inside assigned projects'
      );
    }
  }

  return project;
}

export const tasksService = {
  async list(actor: AuthContextUser, query: ListTasksQuery) {
    const { page, limit, skip } = parsePagination(query as Record<string, unknown>);
    const isEmployee = actor.role === Role.EMPLOYEE;
    const memberEmployeeId = isEmployee ? (actor.employeeId ?? '__NONE__') : undefined;
    const effectiveAssigneeId = isEmployee
      ? (actor.employeeId ?? '__NONE__')
      : query.assigneeId;

    if (query.projectId && isEmployee) {
      await assertProjectAccess(actor, query.projectId);
    }

    const { items, total } = await tasksRepository.findMany({
      projectId: query.projectId,
      assigneeId: effectiveAssigneeId,
      status: query.status,
      priority: query.priority,
      overdueOnly: query.overdue === 'true',
      search: query.search,
      memberEmployeeId,
      skip,
      take: limit
    });

    return {
      items,
      meta: buildPaginationMeta(total, page, limit)
    };
  },

  async getById(actor: AuthContextUser, taskId: string) {
    const task = await tasksRepository.findById(taskId);
    if (!task) {
      throw new AppError(404, 'TASK_NOT_FOUND', 'Task not found');
    }

    await assertProjectAccess(actor, task.projectId);
    if (actor.role === Role.EMPLOYEE && task.assignee?.id !== actor.employeeId) {
      throw new AppError(
        403,
        'TASK_ACCESS_DENIED',
        'You can only access tasks assigned to your account'
      );
    }
    return task;
  },

  async create(
    actor: AuthContextUser,
    input: CreateTaskInput,
    meta: { ipAddress?: string; userAgent?: string }
  ) {
    // Note: Task entry is intentionally available all day and NOT gated by the 10:00 AM attendance cutoff.
    await assertProjectAccess(actor, input.projectId);

    const effectiveAssigneeId =
      actor.role === Role.EMPLOYEE ? (actor.employeeId ?? null) : (input.assigneeId ?? null);

    let assigneeUserId: string | null = null;
    if (effectiveAssigneeId && effectiveAssigneeId !== actor.employeeId) {
      const emp = await prisma.employee.findFirst({
        where: { id: effectiveAssigneeId, deletedAt: null, status: 'ACTIVE' },
        select: { userId: true }
      });
      if (!emp) {
        throw new AppError(404, 'EMPLOYEE_NOT_FOUND', 'Selected assignee employee not found');
      }
      const isMember = await projectsRepository.isMember(input.projectId, effectiveAssigneeId);
      if (!isMember) {
        await projectsRepository.addMember(input.projectId, effectiveAssigneeId, 'MEMBER', actor.id);
      }
      assigneeUserId = emp.userId;
    }

    const completedAt = input.status === TaskStatus.COMPLETED ? new Date() : null;
    const task = await tasksRepository.createWithHistory({
      projectId: input.projectId,
      title: input.title,
      description: input.description ?? null,
      creatorId: actor.id,
      assigneeId: effectiveAssigneeId,
      priority: input.priority,
      status: input.status,
      startDate: input.startDate,
      dueDate: input.dueDate,
      completedAt
    });

    if (assigneeUserId && assigneeUserId !== actor.id) {
      const taskTitle = `New task: ${task.title}`;
      const taskMessage = `You have been assigned to "${task.title}" in ${task.project.name}.`;
      await prisma.notification.create({
        data: {
          userId: assigneeUserId,
          type: 'TASK_ASSIGNED',
          title: taskTitle,
          message: taskMessage,
          entityType: 'TASK',
          entityId: task.id
        }
      });
      realtimeHub.emitToUser(assigneeUserId, {
        type: 'TASK_ASSIGNED',
        resource: 'TASK',
        entityId: task.id,
        title: taskTitle,
        message: taskMessage
      });
    }

    await recordAuditLog({
      actorUserId: actor.id,
      action: 'TASK_CREATED',
      entityType: 'TASK',
      entityId: task.id,
      afterState: { projectId: task.projectId, title: task.title, status: task.status },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent
    });

    realtimeHub.emitToRole(Role.ADMIN, {
      type: 'TASK_CREATED',
      resource: 'TASK',
      entityId: task.id
    });
    realtimeHub.emitToUser(actor.id, {
      type: 'TASK_CREATED',
      resource: 'TASK',
      entityId: task.id
    });

    return task;
  },

  async update(
    actor: AuthContextUser,
    taskId: string,
    input: UpdateTaskInput,
    meta: { ipAddress?: string; userAgent?: string }
  ) {
    const existing = await this.getById(actor, taskId);

    const effectiveStart = input.startDate ?? existing.startDate;
    const effectiveDue = input.dueDate ?? existing.dueDate;
    if (effectiveDue < effectiveStart) {
      throw new AppError(400, 'INVALID_DATE_RANGE', 'Due date must be on or after start date');
    }

    if (input.assigneeId) {
      const emp = await prisma.employee.findFirst({
        where: { id: input.assigneeId, deletedAt: null, status: 'ACTIVE' },
        select: { id: true }
      });
      if (!emp) {
        throw new AppError(404, 'EMPLOYEE_NOT_FOUND', 'Selected assignee employee not found');
      }
      const isMember = await projectsRepository.isMember(existing.projectId, input.assigneeId);
      if (!isMember) {
        await projectsRepository.addMember(existing.projectId, input.assigneeId, 'MEMBER', actor.id);
      }
    }

    const updated = await tasksRepository.update(taskId, {
      ...(input.title !== undefined ? { title: input.title } : {}),
      ...(input.description !== undefined ? { description: input.description } : {}),
      ...(input.priority !== undefined ? { priority: input.priority } : {}),
      ...(input.startDate !== undefined ? { startDate: input.startDate } : {}),
      ...(input.dueDate !== undefined ? { dueDate: input.dueDate } : {}),
      ...(input.assigneeId !== undefined
        ? input.assigneeId
          ? { assignee: { connect: { id: input.assigneeId } } }
          : { assignee: { disconnect: true } }
        : {})
    });

    await recordAuditLog({
      actorUserId: actor.id,
      action: 'TASK_UPDATED',
      entityType: 'TASK',
      entityId: taskId,
      beforeState: { title: existing.title, priority: existing.priority },
      afterState: { title: updated.title, priority: updated.priority },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent
    });

    realtimeHub.emitToRole(Role.ADMIN, {
      type: 'TASK_UPDATED',
      resource: 'TASK',
      entityId: taskId
    });
    realtimeHub.emitToUser(actor.id, {
      type: 'TASK_UPDATED',
      resource: 'TASK',
      entityId: taskId
    });

    return updated;
  },

  async updateStatus(
    actor: AuthContextUser,
    taskId: string,
    input: UpdateTaskStatusInput,
    meta: { ipAddress?: string; userAgent?: string }
  ) {
    const existing = await this.getById(actor, taskId);

    if (existing.status === input.status) {
      return existing;
    }

    const completedAt = input.status === TaskStatus.COMPLETED ? new Date() : null;
    const updated = await tasksRepository.updateStatusWithHistory({
      taskId,
      fromStatus: existing.status,
      toStatus: input.status,
      completedAt,
      changedById: actor.id,
      remarks: input.remarks ?? null
    });

    await recordAuditLog({
      actorUserId: actor.id,
      action: 'TASK_STATUS_CHANGED',
      entityType: 'TASK',
      entityId: taskId,
      beforeState: { status: existing.status },
      afterState: { status: updated.status },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent
    });

    realtimeHub.emitToRole(Role.ADMIN, {
      type: 'TASK_STATUS_CHANGED',
      resource: 'TASK',
      entityId: taskId
    });
    realtimeHub.emitToUser(actor.id, {
      type: 'TASK_STATUS_CHANGED',
      resource: 'TASK',
      entityId: taskId
    });
    if (existing.assignee?.id) {
      const emp = await prisma.employee.findUnique({
        where: { id: existing.assignee.id },
        select: { userId: true }
      });
      if (emp?.userId && emp.userId !== actor.id) {
        realtimeHub.emitToUser(emp.userId, {
          type: 'TASK_STATUS_CHANGED',
          resource: 'TASK',
          entityId: taskId
        });
      }
    }

    return updated;
  },

  async listHistory(actor: AuthContextUser, taskId: string) {
    await this.getById(actor, taskId);
    return tasksRepository.listHistory(taskId);
  },

  async listComments(actor: AuthContextUser, taskId: string) {
    await this.getById(actor, taskId);
    return tasksRepository.listComments(taskId);
  },

  async addComment(actor: AuthContextUser, taskId: string, input: CreateTaskCommentInput) {
    await this.getById(actor, taskId);
    return tasksRepository.addComment(taskId, actor.id, input.content);
  }
};
