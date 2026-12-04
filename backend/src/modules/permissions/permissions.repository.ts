import { Prisma, RequestStatus } from '@prisma/client';
import { prisma } from '../../config/prisma.js';

const permissionInclude = {
  employee: {
    select: {
      id: true,
      userId: true,
      employeeCode: true,
      firstName: true,
      lastName: true
    }
  },
  reviewedBy: {
    select: { id: true, email: true }
  }
} satisfies Prisma.PermissionRequestInclude;

export const permissionsRepository = {
  async findMany(params: {
    employeeId?: string;
    status?: RequestStatus;
    skip: number;
    take: number;
  }) {
    const where: Prisma.PermissionRequestWhereInput = {
      ...(params.employeeId ? { employeeId: params.employeeId } : {}),
      ...(params.status ? { status: params.status } : {})
    };

    const [items, total] = await Promise.all([
      prisma.permissionRequest.findMany({
        where,
        include: permissionInclude,
        orderBy: [{ requestDate: 'desc' }, { createdAt: 'desc' }],
        skip: params.skip,
        take: params.take
      }),
      prisma.permissionRequest.count({ where })
    ]);

    return { items, total };
  },

  findById(id: string) {
    return prisma.permissionRequest.findUnique({
      where: { id },
      include: permissionInclude
    });
  },

  create(data: {
    employeeId: string;
    requestDate: Date;
    startTime: string;
    endTime: string;
    durationMinutes: number;
    reason: string;
  }) {
    return prisma.permissionRequest.create({
      data,
      include: permissionInclude
    });
  },

  update(id: string, data: Prisma.PermissionRequestUpdateInput) {
    return prisma.permissionRequest.update({
      where: { id },
      data,
      include: permissionInclude
    });
  }
};
