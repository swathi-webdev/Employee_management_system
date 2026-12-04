import { Prisma, RequestStatus } from '@prisma/client';
import { prisma } from '../../config/prisma.js';

const leaveRequestInclude = {
  leaveType: {
    select: { id: true, code: true, name: true, isPaid: true }
  },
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
} satisfies Prisma.LeaveRequestInclude;

export const leavesRepository = {
  listLeaveTypes() {
    return prisma.leaveType.findMany({
      where: { isActive: true },
      orderBy: { name: 'asc' }
    });
  },

  createLeaveType(data: {
    code: string;
    name: string;
    defaultDaysPerYear: number;
    isPaid: boolean;
  }) {
    return prisma.leaveType.create({ data });
  },

  listBalances(employeeId: string, year: number) {
    return prisma.leaveBalance.findMany({
      where: { employeeId, year },
      include: {
        leaveType: { select: { id: true, code: true, name: true, isPaid: true } }
      },
      orderBy: { leaveType: { name: 'asc' } }
    });
  },

  async findRequests(params: {
    employeeId?: string;
    status?: RequestStatus;
    skip: number;
    take: number;
  }) {
    const where: Prisma.LeaveRequestWhereInput = {
      ...(params.employeeId ? { employeeId: params.employeeId } : {}),
      ...(params.status ? { status: params.status } : {})
    };

    const [items, total] = await Promise.all([
      prisma.leaveRequest.findMany({
        where,
        include: leaveRequestInclude,
        orderBy: { createdAt: 'desc' },
        skip: params.skip,
        take: params.take
      }),
      prisma.leaveRequest.count({ where })
    ]);

    return { items, total };
  },

  findRequestById(id: string) {
    return prisma.leaveRequest.findUnique({
      where: { id },
      include: leaveRequestInclude
    });
  },

  findOverlappingRequest(employeeId: string, startDate: Date, endDate: Date) {
    return prisma.leaveRequest.findFirst({
      where: {
        employeeId,
        status: { in: [RequestStatus.PENDING, RequestStatus.APPROVED] },
        startDate: { lte: endDate },
        endDate: { gte: startDate }
      }
    });
  },

  createRequest(data: {
    employeeId: string;
    leaveTypeId: string;
    startDate: Date;
    endDate: Date;
    totalDays: number;
    reason: string;
  }) {
    return prisma.leaveRequest.create({
      data,
      include: leaveRequestInclude
    });
  },

  updateRequest(id: string, data: Prisma.LeaveRequestUpdateInput) {
    return prisma.leaveRequest.update({
      where: { id },
      data,
      include: leaveRequestInclude
    });
  },

  runSerializable<T>(fn: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
    return prisma.$transaction(fn, {
      isolationLevel: Prisma.TransactionIsolationLevel.Serializable
    });
  }
};
