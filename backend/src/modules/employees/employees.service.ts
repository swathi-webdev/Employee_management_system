import { Role } from '@prisma/client';
import { prisma } from '../../config/prisma.js';
import { AuthContextUser } from '../../types/express.js';
import { AppError } from '../../utils/appError.js';
import { recordAuditLog } from '../../utils/audit.js';
import {
  decryptCredentialSecret,
  encryptCredentialSecret,
  generateSecureToken,
  generateTemporaryPassword,
  hashPassword,
  hashToken
} from '../../utils/crypto.js';
import { buildPaginationMeta, parsePagination } from '../../utils/pagination.js';
import { employeesRepository } from './employees.repository.js';
import { CreateEmployeeResult, EmployeeDTO } from './employees.types.js';
import {
  CreateEmployeeInput,
  ListEmployeesQuery,
  UpdateEmployeeInput,
  UpdateEmployeeStatusInput,
  UpdateMyProfileInput
} from './employees.validation.js';

type RepoEmployee = {
  id: string;
  userId: string;
  employeeCode: string;
  firstName: string;
  lastName: string;
  designation: string;
  phone: string | null;
  joinDate: Date;
  status: EmployeeDTO['status'];
  departmentId: string | null;
  department: EmployeeDTO['department'];
  createdAt: Date;
  updatedAt: Date;
  user: {
    id: string;
    email: string;
    role: Role;
    isActive: boolean;
    mustChangePassword: boolean;
    lastLoginAt: Date | null;
    credentialEncrypted?: string | null;
  };
};

function formatEmployeeDTO(emp: RepoEmployee, includeCurrentPassword: boolean): EmployeeDTO {
  const { credentialEncrypted, ...safeUser } = emp.user;
  return {
    ...emp,
    user: {
      ...safeUser,
      ...(includeCurrentPassword
        ? {
            currentPassword: credentialEncrypted
              ? decryptCredentialSecret(credentialEncrypted)
              : null
          }
        : {})
    }
  };
}

export const employeesService = {
  async list(query: ListEmployeesQuery) {
    const { page, limit, skip } = parsePagination(query as Record<string, unknown>);
    const { items, total } = await employeesRepository.findMany({
      search: query.search,
      departmentId: query.departmentId,
      status: query.status,
      skip,
      take: limit
    });

    return {
      items: items.map((item) => formatEmployeeDTO(item, true)),
      meta: buildPaginationMeta(total, page, limit)
    };
  },

  async getById(actor: AuthContextUser, id: string) {
    if (actor.role === Role.EMPLOYEE && actor.employeeId !== id) {
      throw new AppError(403, 'FORBIDDEN', 'You can only view your own employee record');
    }

    const employee = await employeesRepository.findById(id);
    if (!employee) {
      throw new AppError(404, 'EMPLOYEE_NOT_FOUND', 'Employee not found');
    }
    return formatEmployeeDTO(employee, actor.role === Role.ADMIN);
  },

  async getMyProfile(actor: AuthContextUser) {
    const employee = await employeesRepository.findByUserId(actor.id);
    if (!employee) {
      throw new AppError(404, 'EMPLOYEE_NOT_FOUND', 'Employee profile not found');
    }
    return formatEmployeeDTO(employee, false);
  },

  async updateMyProfile(actor: AuthContextUser, input: UpdateMyProfileInput) {
    const employee = await employeesRepository.findByUserId(actor.id);
    if (!employee) {
      throw new AppError(404, 'EMPLOYEE_NOT_FOUND', 'Employee profile not found');
    }
    const updated = await employeesRepository.update(employee.id, {
      phone: input.phone ?? null
    });
    return formatEmployeeDTO(updated, false);
  },

  async create(
    actorUserId: string,
    input: CreateEmployeeInput,
    meta: { ipAddress?: string; userAgent?: string }
  ): Promise<CreateEmployeeResult> {
    const [existingUser, existingCode] = await employeesRepository.findConflict(
      input.email,
      input.employeeCode
    );

    if (existingUser) {
      throw new AppError(409, 'EMAIL_EXISTS', 'An account with this email already exists');
    }
    if (existingCode) {
      throw new AppError(409, 'EMPLOYEE_CODE_EXISTS', 'Employee code is already assigned');
    }

    if (input.departmentId) {
      const dept = await prisma.department.findUnique({ where: { id: input.departmentId } });
      if (!dept) {
        throw new AppError(404, 'DEPARTMENT_NOT_FOUND', 'Selected department does not exist');
      }
    }

    const isCustomPassword = input.credentialMode === 'CUSTOM_PASSWORD';
    const issuedPassword = isCustomPassword
      ? input.initialPassword!
      : generateTemporaryPassword(12);
    const passwordHash = await hashPassword(issuedPassword);
    const mustChangePassword =
      input.credentialMode === 'ACTIVATION_LINK'
        ? true
        : (input.mustChangePassword ?? false);

    let activationToken: string | undefined;
    let activationTokenHash: string | null = null;
    let activationExpiresAt: Date | null = null;

    if (input.credentialMode === 'ACTIVATION_LINK') {
      activationToken = generateSecureToken(32);
      activationTokenHash = hashToken(activationToken);
      activationExpiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
    }

    const credentialEncrypted =
      input.credentialMode === 'ACTIVATION_LINK' ? null : encryptCredentialSecret(issuedPassword);

    const employee = await employeesRepository.createWithUserAndBalances({
      email: input.email,
      passwordHash,
      credentialEncrypted,
      mustChangePassword,
      activationTokenHash,
      activationExpiresAt,
      employeeCode: input.employeeCode,
      firstName: input.firstName,
      lastName: input.lastName,
      designation: input.designation,
      phone: input.phone ?? null,
      departmentId: input.departmentId ?? null,
      joinDate: input.joinDate
    });

    await recordAuditLog({
      actorUserId,
      action: 'EMPLOYEE_CREATED',
      entityType: 'EMPLOYEE',
      entityId: employee.id,
      afterState: {
        employeeCode: employee.employeeCode,
        email: employee.user.email,
        departmentId: employee.departmentId,
        credentialMode: input.credentialMode
      },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent
    });

    return {
      employee: formatEmployeeDTO(employee, true),
      issuedCredentials:
        input.credentialMode === 'ACTIVATION_LINK'
          ? {
              mode: 'ACTIVATION_LINK',
              activationToken,
              activationExpiresAt: activationExpiresAt ?? undefined
            }
          : {
              mode: input.credentialMode,
              temporaryPassword: issuedPassword
            }
    };
  },

  async update(
    actorUserId: string,
    id: string,
    input: UpdateEmployeeInput,
    meta: { ipAddress?: string; userAgent?: string }
  ) {
    const existing = await employeesRepository.findById(id);
    if (!existing) {
      throw new AppError(404, 'EMPLOYEE_NOT_FOUND', 'Employee not found');
    }

    if (input.departmentId) {
      const dept = await prisma.department.findUnique({ where: { id: input.departmentId } });
      if (!dept) {
        throw new AppError(404, 'DEPARTMENT_NOT_FOUND', 'Selected department does not exist');
      }
    }

    const userUpdateData: {
      email?: string;
      passwordHash?: string;
      credentialEncrypted?: string;
      mustChangePassword?: boolean;
      activationTokenHash?: null;
      activationExpiresAt?: null;
    } = {};

    if (input.email && input.email !== existing.user.email) {
      const conflictUser = await prisma.user.findUnique({
        where: { email: input.email },
        select: { id: true }
      });
      if (conflictUser && conflictUser.id !== existing.userId) {
        throw new AppError(409, 'EMAIL_EXISTS', 'An account with this email already exists');
      }
      userUpdateData.email = input.email;
    }

    if (input.newPassword) {
      userUpdateData.passwordHash = await hashPassword(input.newPassword);
      userUpdateData.credentialEncrypted = encryptCredentialSecret(input.newPassword);
      userUpdateData.mustChangePassword = false;
      userUpdateData.activationTokenHash = null;
      userUpdateData.activationExpiresAt = null;
    }

    const updated = await employeesRepository.update(id, {
      ...(input.firstName !== undefined ? { firstName: input.firstName } : {}),
      ...(input.lastName !== undefined ? { lastName: input.lastName } : {}),
      ...(input.designation !== undefined ? { designation: input.designation } : {}),
      ...(input.phone !== undefined ? { phone: input.phone } : {}),
      ...(input.joinDate !== undefined ? { joinDate: input.joinDate } : {}),
      ...(input.departmentId !== undefined
        ? input.departmentId
          ? { department: { connect: { id: input.departmentId } } }
          : { department: { disconnect: true } }
        : {}),
      ...(Object.keys(userUpdateData).length > 0 ? { user: { update: userUpdateData } } : {})
    });

    await recordAuditLog({
      actorUserId,
      action: 'EMPLOYEE_UPDATED',
      entityType: 'EMPLOYEE',
      entityId: id,
      beforeState: {
        firstName: existing.firstName,
        lastName: existing.lastName,
        designation: existing.designation,
        departmentId: existing.departmentId,
        email: existing.user.email
      },
      afterState: {
        firstName: updated.firstName,
        lastName: updated.lastName,
        designation: updated.designation,
        departmentId: updated.departmentId,
        email: updated.user.email
      },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent
    });

    return formatEmployeeDTO(updated, true);
  },

  async updateStatus(
    actorUserId: string,
    id: string,
    input: UpdateEmployeeStatusInput,
    meta: { ipAddress?: string; userAgent?: string }
  ) {
    const existing = await employeesRepository.findById(id);
    if (!existing) {
      throw new AppError(404, 'EMPLOYEE_NOT_FOUND', 'Employee not found');
    }

    const updated = await employeesRepository.updateStatus(id, existing.userId, input.status);

    await recordAuditLog({
      actorUserId,
      action: 'EMPLOYEE_STATUS_CHANGED',
      entityType: 'EMPLOYEE',
      entityId: id,
      beforeState: { status: existing.status },
      afterState: { status: updated.status },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent
    });

    return formatEmployeeDTO(updated, true);
  }
};
