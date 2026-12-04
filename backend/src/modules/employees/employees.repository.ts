import { EmployeeStatus, Prisma, Role } from '@prisma/client';
import { prisma } from '../../config/prisma.js';

const employeeSelect = {
  id: true,
  userId: true,
  employeeCode: true,
  firstName: true,
  lastName: true,
  designation: true,
  phone: true,
  joinDate: true,
  status: true,
  departmentId: true,
  createdAt: true,
  updatedAt: true,
  department: {
    select: {
      id: true,
      name: true,
      code: true
    }
  },
  user: {
    select: {
      id: true,
      email: true,
      role: true,
      isActive: true,
      mustChangePassword: true,
      lastLoginAt: true,
      credentialEncrypted: true
    }
  }
} satisfies Prisma.EmployeeSelect;

export const employeesRepository = {
  async findMany(params: {
    search?: string;
    departmentId?: string;
    status?: EmployeeStatus;
    skip: number;
    take: number;
  }) {
    const where: Prisma.EmployeeWhereInput = {
      deletedAt: null,
      ...(params.departmentId ? { departmentId: params.departmentId } : {}),
      ...(params.status ? { status: params.status } : {}),
      ...(params.search
        ? {
            OR: [
              { employeeCode: { contains: params.search, mode: 'insensitive' } },
              { firstName: { contains: params.search, mode: 'insensitive' } },
              { lastName: { contains: params.search, mode: 'insensitive' } },
              { designation: { contains: params.search, mode: 'insensitive' } },
              { user: { email: { contains: params.search, mode: 'insensitive' } } }
            ]
          }
        : {})
    };

    const [items, total] = await Promise.all([
      prisma.employee.findMany({
        where,
        select: employeeSelect,
        orderBy: [{ createdAt: 'desc' }],
        skip: params.skip,
        take: params.take
      }),
      prisma.employee.count({ where })
    ]);

    return { items, total };
  },

  findById(id: string) {
    return prisma.employee.findFirst({
      where: { id, deletedAt: null },
      select: employeeSelect
    });
  },

  findByUserId(userId: string) {
    return prisma.employee.findFirst({
      where: { userId, deletedAt: null },
      select: employeeSelect
    });
  },

  findConflict(email: string, employeeCode: string) {
    return Promise.all([
      prisma.user.findUnique({ where: { email }, select: { id: true } }),
      prisma.employee.findUnique({ where: { employeeCode }, select: { id: true } })
    ]);
  },

  async createWithUserAndBalances(data: {
    email: string;
    passwordHash: string;
    credentialEncrypted?: string | null;
    mustChangePassword?: boolean;
    activationTokenHash: string | null;
    activationExpiresAt: Date | null;
    employeeCode: string;
    firstName: string;
    lastName: string;
    designation: string;
    phone: string | null;
    departmentId: string | null;
    joinDate: Date;
  }) {
    return prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          email: data.email,
          passwordHash: data.passwordHash,
          credentialEncrypted: data.credentialEncrypted ?? null,
          role: Role.EMPLOYEE,
          isActive: true,
          mustChangePassword: data.mustChangePassword ?? false,
          activationTokenHash: data.activationTokenHash,
          activationExpiresAt: data.activationExpiresAt
        }
      });

      const employee = await tx.employee.create({
        data: {
          userId: user.id,
          departmentId: data.departmentId,
          employeeCode: data.employeeCode,
          firstName: data.firstName,
          lastName: data.lastName,
          designation: data.designation,
          phone: data.phone,
          joinDate: data.joinDate,
          status: EmployeeStatus.ACTIVE
        },
        select: employeeSelect
      });

      const activeLeaveTypes = await tx.leaveType.findMany({
        where: { isActive: true }
      });

      const currentYear = new Date().getUTCFullYear();
      if (activeLeaveTypes.length > 0) {
        await tx.leaveBalance.createMany({
          data: activeLeaveTypes.map((lt) => ({
            employeeId: employee.id,
            leaveTypeId: lt.id,
            year: currentYear,
            allocatedDays: lt.defaultDaysPerYear,
            usedDays: 0,
            pendingDays: 0
          }))
        });
      }

      return employee;
    });
  },

  update(id: string, data: Prisma.EmployeeUpdateInput) {
    return prisma.employee.update({
      where: { id },
      data,
      select: employeeSelect
    });
  },

  async updateStatus(id: string, userId: string, status: EmployeeStatus) {
    return prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: userId },
        data: { isActive: status === EmployeeStatus.ACTIVE }
      });

      return tx.employee.update({
        where: { id },
        data: { status },
        select: employeeSelect
      });
    });
  }
};
