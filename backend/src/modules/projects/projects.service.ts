import { Role } from '@prisma/client';
import { prisma } from '../../config/prisma.js';
import { AuthContextUser } from '../../types/express.js';
import { AppError } from '../../utils/appError.js';
import { recordAuditLog } from '../../utils/audit.js';
import { buildPaginationMeta, parsePagination } from '../../utils/pagination.js';
import { realtimeHub } from '../../utils/realtimeHub.js';
import { projectsRepository } from './projects.repository.js';
import {
  AddProjectMemberInput,
  CreateProjectInput,
  ListProjectsQuery,
  UpdateProjectInput
} from './projects.validation.js';

export const projectsService = {
  async list(actor: AuthContextUser, query: ListProjectsQuery) {
    const { page, limit, skip } = parsePagination(query as Record<string, unknown>);
    const employeeScope =
      actor.role === Role.EMPLOYEE ? (actor.employeeId ?? '__NONE__') : undefined;

    const { items, total } = await projectsRepository.findMany({
      search: query.search,
      status: query.status,
      employeeId: employeeScope,
      skip,
      take: limit
    });

    return {
      items,
      meta: buildPaginationMeta(total, page, limit)
    };
  },

  async getById(actor: AuthContextUser, id: string) {
    const project = await projectsRepository.findById(id);
    if (!project) {
      throw new AppError(404, 'PROJECT_NOT_FOUND', 'Project not found');
    }

    if (actor.role === Role.EMPLOYEE) {
      if (!actor.employeeId || !(await projectsRepository.isMember(id, actor.employeeId))) {
        throw new AppError(403, 'PROJECT_ACCESS_DENIED', 'You are not assigned to this project');
      }
    }

    return project;
  },

  async getNextCode() {
    const code = await projectsRepository.generateNextCode();
    return { code };
  },

  async create(
    actorUserId: string,
    input: CreateProjectInput,
    meta: { ipAddress?: string; userAgent?: string }
  ) {
    const resolvedCode = input.code
      ? input.code.toUpperCase()
      : await projectsRepository.generateNextCode();

    const conflict = await projectsRepository.findByCode(resolvedCode);
    if (conflict) {
      throw new AppError(409, 'PROJECT_CODE_EXISTS', 'Project code already exists');
    }

    const created = await projectsRepository.create({
      code: resolvedCode,
      name: input.name,
      description: input.description ?? null,
      status: input.status,
      startDate: input.startDate,
      endDate: input.endDate ?? null,
      createdBy: { connect: { id: actorUserId } }
    });

    await recordAuditLog({
      actorUserId,
      action: 'PROJECT_CREATED',
      entityType: 'PROJECT',
      entityId: created.id,
      afterState: { code: created.code, name: created.name, status: created.status },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent
    });

    realtimeHub.emitToRole(Role.ADMIN, {
      type: 'PROJECT_CREATED',
      resource: 'PROJECT',
      entityId: created.id
    });

    return created;
  },

  async update(
    actorUserId: string,
    id: string,
    input: UpdateProjectInput,
    meta: { ipAddress?: string; userAgent?: string }
  ) {
    const existing = await projectsRepository.findById(id);
    if (!existing) {
      throw new AppError(404, 'PROJECT_NOT_FOUND', 'Project not found');
    }

    if (input.code && input.code !== existing.code) {
      const conflict = await projectsRepository.findByCode(input.code);
      if (conflict) {
        throw new AppError(409, 'PROJECT_CODE_EXISTS', 'Project code already exists');
      }
    }

    const effectiveStart = input.startDate ?? existing.startDate;
    const effectiveEnd = input.endDate !== undefined ? input.endDate : existing.endDate;
    if (effectiveEnd && effectiveEnd < effectiveStart) {
      throw new AppError(400, 'INVALID_DATE_RANGE', 'End date must be on or after start date');
    }

    const updated = await projectsRepository.update(id, {
      ...(input.code !== undefined ? { code: input.code } : {}),
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.description !== undefined ? { description: input.description } : {}),
      ...(input.status !== undefined ? { status: input.status } : {}),
      ...(input.startDate !== undefined ? { startDate: input.startDate } : {}),
      ...(input.endDate !== undefined ? { endDate: input.endDate } : {})
    });

    await recordAuditLog({
      actorUserId,
      action: 'PROJECT_UPDATED',
      entityType: 'PROJECT',
      entityId: id,
      beforeState: { name: existing.name, status: existing.status },
      afterState: { name: updated.name, status: updated.status },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent
    });

    realtimeHub.emitToRole(Role.ADMIN, {
      type: 'PROJECT_UPDATED',
      resource: 'PROJECT',
      entityId: id
    });

    return updated;
  },

  async remove(
    actorUserId: string,
    id: string,
    meta: { ipAddress?: string; userAgent?: string }
  ) {
    const existing = await projectsRepository.findById(id);
    if (!existing) {
      throw new AppError(404, 'PROJECT_NOT_FOUND', 'Project not found');
    }

    await projectsRepository.softDelete(id);

    await recordAuditLog({
      actorUserId,
      action: 'PROJECT_DELETED',
      entityType: 'PROJECT',
      entityId: id,
      beforeState: { code: existing.code, name: existing.name },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent
    });

    realtimeHub.emitToRole(Role.ADMIN, {
      type: 'PROJECT_DELETED',
      resource: 'PROJECT',
      entityId: id
    });
  },

  async listMembers(actor: AuthContextUser, projectId: string) {
    await this.getById(actor, projectId);
    return projectsRepository.listMembers(projectId);
  },

  async addMember(
    actorUserId: string,
    projectId: string,
    input: AddProjectMemberInput,
    meta: { ipAddress?: string; userAgent?: string }
  ) {
    const project = await projectsRepository.findById(projectId);
    if (!project) {
      throw new AppError(404, 'PROJECT_NOT_FOUND', 'Project not found');
    }

    const employee = await prisma.employee.findFirst({
      where: { id: input.employeeId, deletedAt: null, status: 'ACTIVE' },
      select: { id: true, userId: true, firstName: true, lastName: true }
    });
    if (!employee) {
      throw new AppError(404, 'EMPLOYEE_NOT_FOUND', 'Active employee not found');
    }

    if (await projectsRepository.isMember(projectId, input.employeeId)) {
      throw new AppError(409, 'ALREADY_ASSIGNED', 'Employee is already assigned to this project');
    }

    const member = await projectsRepository.addMember(
      projectId,
      input.employeeId,
      input.projectRole,
      actorUserId
    );

    const assignTitle = `Assigned to ${project.name}`;
    const assignMessage = `You were assigned to project ${project.code} (${project.name}) as ${input.projectRole}.`;

    await Promise.all([
      prisma.notification.create({
        data: {
          userId: employee.userId,
          type: 'PROJECT_ASSIGNED',
          title: assignTitle,
          message: assignMessage,
          entityType: 'PROJECT',
          entityId: project.id
        }
      }),
      recordAuditLog({
        actorUserId,
        action: 'PROJECT_MEMBER_ADDED',
        entityType: 'PROJECT',
        entityId: projectId,
        afterState: { employeeId: input.employeeId, projectRole: input.projectRole },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent
      })
    ]);

    realtimeHub.emitToUser(employee.userId, {
      type: 'PROJECT_ASSIGNED',
      resource: 'PROJECT',
      entityId: project.id,
      title: assignTitle,
      message: assignMessage
    });
    realtimeHub.emitToRole(Role.ADMIN, {
      type: 'PROJECT_MEMBER_ADDED',
      resource: 'PROJECT',
      entityId: project.id
    });

    return member;
  },

  async removeMember(
    actorUserId: string,
    projectId: string,
    employeeId: string,
    meta: { ipAddress?: string; userAgent?: string }
  ) {
    const project = await projectsRepository.findById(projectId);
    if (!project) {
      throw new AppError(404, 'PROJECT_NOT_FOUND', 'Project not found');
    }

    if (!(await projectsRepository.isMember(projectId, employeeId))) {
      throw new AppError(404, 'MEMBER_NOT_FOUND', 'Employee is not assigned to this project');
    }

    await projectsRepository.removeMember(projectId, employeeId);

    const emp = await prisma.employee.findUnique({
      where: { id: employeeId },
      select: { userId: true }
    });
    if (emp?.userId) {
      realtimeHub.emitToUser(emp.userId, {
        type: 'PROJECT_MEMBER_REMOVED',
        resource: 'PROJECT',
        entityId: projectId
      });
    }
    realtimeHub.emitToRole(Role.ADMIN, {
      type: 'PROJECT_MEMBER_REMOVED',
      resource: 'PROJECT',
      entityId: projectId
    });

    await recordAuditLog({
      actorUserId,
      action: 'PROJECT_MEMBER_REMOVED',
      entityType: 'PROJECT',
      entityId: projectId,
      beforeState: { employeeId },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent
    });
  }
};
