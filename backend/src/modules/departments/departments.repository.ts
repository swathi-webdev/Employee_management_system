import { Prisma } from '@prisma/client';
import { prisma } from '../../config/prisma.js';

const departmentInclude = {
  manager: {
    select: {
      id: true,
      employeeCode: true,
      firstName: true,
      lastName: true
    }
  },
  _count: {
    select: {
      employees: {
        where: { deletedAt: null }
      }
    }
  }
} satisfies Prisma.DepartmentInclude;

export const departmentsRepository = {
  async findMany(params: {
    search?: string;
    isActive?: boolean;
    skip: number;
    take: number;
  }) {
    const where: Prisma.DepartmentWhereInput = {
      ...(params.isActive !== undefined ? { isActive: params.isActive } : {}),
      ...(params.search
        ? {
            OR: [
              { name: { contains: params.search, mode: 'insensitive' } },
              { code: { contains: params.search, mode: 'insensitive' } }
            ]
          }
        : {})
    };

    const [items, total] = await Promise.all([
      prisma.department.findMany({
        where,
        include: departmentInclude,
        orderBy: { name: 'asc' },
        skip: params.skip,
        take: params.take
      }),
      prisma.department.count({ where })
    ]);

    return { items, total };
  },

  findById(id: string) {
    return prisma.department.findUnique({
      where: { id },
      include: departmentInclude
    });
  },

  findByCodeOrName(code?: string, name?: string) {
    const orConditions: Prisma.DepartmentWhereInput[] = [];
    if (code) orConditions.push({ code });
    if (name) orConditions.push({ name: { equals: name, mode: 'insensitive' } });
    if (orConditions.length === 0) return Promise.resolve(null);
    return prisma.department.findFirst({
      where: { OR: orConditions }
    });
  },

  create(data: Prisma.DepartmentCreateInput) {
    return prisma.department.create({
      data,
      include: departmentInclude
    });
  },

  update(id: string, data: Prisma.DepartmentUpdateInput) {
    return prisma.department.update({
      where: { id },
      data,
      include: departmentInclude
    });
  },

  countActiveEmployees(departmentId: string) {
    return prisma.employee.count({
      where: {
        departmentId,
        deletedAt: null,
        status: 'ACTIVE'
      }
    });
  },

  delete(id: string) {
    return prisma.department.delete({
      where: { id }
    });
  }
};
