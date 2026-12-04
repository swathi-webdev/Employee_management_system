import { Prisma, Role } from '@prisma/client';
import { prisma } from '../../config/prisma.js';

const userWithEmployeeSelect = {
  id: true,
  email: true,
  passwordHash: true,
  role: true,
  isActive: true,
  mustChangePassword: true,
  activationTokenHash: true,
  activationExpiresAt: true,
  lastLoginAt: true,
  employee: {
    select: {
      id: true,
      employeeCode: true,
      firstName: true,
      lastName: true,
      designation: true,
      status: true,
      deletedAt: true,
      department: {
        select: {
          id: true,
          name: true,
          code: true
        }
      }
    }
  }
} satisfies Prisma.UserSelect;

export const authRepository = {
  findByEmail(email: string) {
    return prisma.user.findUnique({
      where: { email },
      select: userWithEmployeeSelect
    });
  },

  findById(id: string) {
    return prisma.user.findUnique({
      where: { id },
      select: userWithEmployeeSelect
    });
  },

  countAdmins() {
    return prisma.user.count({
      where: { role: Role.ADMIN }
    });
  },

  listAdmins() {
    return prisma.user.findMany({
      where: { role: Role.ADMIN },
      select: userWithEmployeeSelect,
      orderBy: { createdAt: 'desc' }
    });
  },

  createAdminUser(data: {
    email: string;
    passwordHash: string;
    mustChangePassword: boolean;
  }) {
    return prisma.user.create({
      data: {
        email: data.email,
        passwordHash: data.passwordHash,
        role: Role.ADMIN,
        isActive: true,
        mustChangePassword: data.mustChangePassword
      },
      select: userWithEmployeeSelect
    });
  },

  findByActivationTokenHash(tokenHash: string) {
    return prisma.user.findFirst({
      where: {
        activationTokenHash: tokenHash,
        activationExpiresAt: { gt: new Date() }
      },
      select: userWithEmployeeSelect
    });
  },

  updateLastLogin(userId: string) {
    return prisma.user.update({
      where: { id: userId },
      data: { lastLoginAt: new Date() },
      select: userWithEmployeeSelect
    });
  },

  updatePassword(
    userId: string,
    passwordHash: string,
    mustChangePassword: boolean,
    credentialEncrypted: string | null = null
  ) {
    return prisma.user.update({
      where: { id: userId },
      data: {
        passwordHash,
        credentialEncrypted,
        mustChangePassword,
        activationTokenHash: null,
        activationExpiresAt: null
      },
      select: userWithEmployeeSelect
    });
  },

  setActivationToken(
    userId: string,
    activationTokenHash: string,
    activationExpiresAt: Date
  ) {
    return prisma.user.update({
      where: { id: userId },
      data: {
        credentialEncrypted: null,
        activationTokenHash,
        activationExpiresAt,
        mustChangePassword: true
      },
      select: userWithEmployeeSelect
    });
  },

  createAuditLog(data: {
    actorUserId?: string;
    action: string;
    entityType: string;
    entityId?: string;
    afterState?: Prisma.InputJsonValue;
    ipAddress?: string;
    userAgent?: string;
  }) {
    return prisma.auditLog.create({
      data
    });
  }
};
