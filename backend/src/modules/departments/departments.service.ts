import { AppError } from '../../utils/appError.js';
import { recordAuditLog } from '../../utils/audit.js';
import { buildPaginationMeta, parsePagination } from '../../utils/pagination.js';
import { departmentsRepository } from './departments.repository.js';
import {
  CreateDepartmentInput,
  ListDepartmentsQuery,
  UpdateDepartmentInput
} from './departments.validation.js';

export const departmentsService = {
  async list(query: ListDepartmentsQuery) {
    const { page, limit, skip } = parsePagination(query as Record<string, unknown>);
    const isActive =
      query.isActive === undefined ? undefined : query.isActive === 'true';

    const { items, total } = await departmentsRepository.findMany({
      search: query.search,
      isActive,
      skip,
      take: limit
    });

    return {
      items,
      meta: buildPaginationMeta(total, page, limit)
    };
  },

  async getById(id: string) {
    const dept = await departmentsRepository.findById(id);
    if (!dept) {
      throw new AppError(404, 'DEPARTMENT_NOT_FOUND', 'Department not found');
    }
    return dept;
  },

  async create(
    actorUserId: string,
    input: CreateDepartmentInput,
    meta: { ipAddress?: string; userAgent?: string }
  ) {
    const conflict = await departmentsRepository.findByCodeOrName(input.code, input.name);
    if (conflict) {
      throw new AppError(
        409,
        'DEPARTMENT_EXISTS',
        'A department with this code or name already exists'
      );
    }

    const created = await departmentsRepository.create({
      name: input.name,
      code: input.code,
      description: input.description ?? null,
      ...(input.managerId ? { manager: { connect: { id: input.managerId } } } : {})
    });

    await recordAuditLog({
      actorUserId,
      action: 'DEPARTMENT_CREATED',
      entityType: 'DEPARTMENT',
      entityId: created.id,
      afterState: { name: created.name, code: created.code },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent
    });

    return created;
  },

  async update(
    actorUserId: string,
    id: string,
    input: UpdateDepartmentInput,
    meta: { ipAddress?: string; userAgent?: string }
  ) {
    const existing = await departmentsRepository.findById(id);
    if (!existing) {
      throw new AppError(404, 'DEPARTMENT_NOT_FOUND', 'Department not found');
    }

    if (input.code || input.name) {
      const conflict = await departmentsRepository.findByCodeOrName(input.code, input.name);
      if (conflict && conflict.id !== id) {
        throw new AppError(
          409,
          'DEPARTMENT_EXISTS',
          'Another department with this code or name already exists'
        );
      }
    }

    const updated = await departmentsRepository.update(id, {
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.code !== undefined ? { code: input.code } : {}),
      ...(input.description !== undefined ? { description: input.description } : {}),
      ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
      ...(input.managerId !== undefined
        ? input.managerId
          ? { manager: { connect: { id: input.managerId } } }
          : { manager: { disconnect: true } }
        : {})
    });

    await recordAuditLog({
      actorUserId,
      action: 'DEPARTMENT_UPDATED',
      entityType: 'DEPARTMENT',
      entityId: id,
      beforeState: { name: existing.name, code: existing.code, isActive: existing.isActive },
      afterState: { name: updated.name, code: updated.code, isActive: updated.isActive },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent
    });

    return updated;
  },

  async remove(
    actorUserId: string,
    id: string,
    meta: { ipAddress?: string; userAgent?: string }
  ) {
    const existing = await departmentsRepository.findById(id);
    if (!existing) {
      throw new AppError(404, 'DEPARTMENT_NOT_FOUND', 'Department not found');
    }

    const activeCount = await departmentsRepository.countActiveEmployees(id);
    if (activeCount > 0) {
      throw new AppError(
        409,
        'DEPARTMENT_HAS_EMPLOYEES',
        'Cannot delete department with active employees assigned'
      );
    }

    await departmentsRepository.delete(id);

    await recordAuditLog({
      actorUserId,
      action: 'DEPARTMENT_DELETED',
      entityType: 'DEPARTMENT',
      entityId: id,
      beforeState: { name: existing.name, code: existing.code },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent
    });
  }
};
