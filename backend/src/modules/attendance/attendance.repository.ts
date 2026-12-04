import { AttendanceStatus, LatePermissionStatus, Prisma } from '@prisma/client';
import { env } from '../../config/env.js';
import { prisma } from '../../config/prisma.js';

const attendanceInclude = {
  employee: {
    select: {
      id: true,
      employeeCode: true,
      firstName: true,
      lastName: true,
      department: { select: { id: true, name: true } }
    }
  }
} satisfies Prisma.AttendanceInclude;

const latePermissionInclude = {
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
} satisfies Prisma.AttendancePermissionInclude;

export const attendanceRepository = {
  async getOrgConfig() {
    const settings = await prisma.organizationSetting.findFirst();
    return {
      timezone: settings?.timezone ?? env.ORG_TIMEZONE,
      punchInCutoffTime: settings?.punchInCutoffTime ?? env.PUNCH_IN_CUTOFF_TIME,
      lateGraceMinutes: settings?.lateGraceMinutes ?? 0
    };
  },

  findByEmployeeAndDate(employeeId: string, attendanceDate: Date) {
    return prisma.attendance.findUnique({
      where: {
        employeeId_attendanceDate: { employeeId, attendanceDate }
      },
      include: attendanceInclude
    });
  },

  findLatestLateRequestForDate(employeeId: string, targetDate: Date) {
    return prisma.attendancePermission.findFirst({
      where: { employeeId, targetDate },
      orderBy: { createdAt: 'desc' }
    });
  },

  async findMany(params: {
    employeeId?: string;
    from?: Date;
    to?: Date;
    status?: AttendanceStatus;
    skip: number;
    take: number;
  }) {
    const where: Prisma.AttendanceWhereInput = {
      ...(params.employeeId ? { employeeId: params.employeeId } : {}),
      ...(params.status ? { status: params.status } : {}),
      ...(params.from || params.to
        ? {
            attendanceDate: {
              ...(params.from ? { gte: params.from } : {}),
              ...(params.to ? { lte: params.to } : {})
            }
          }
        : {})
    };

    const [items, total] = await Promise.all([
      prisma.attendance.findMany({
        where,
        include: attendanceInclude,
        orderBy: [{ attendanceDate: 'desc' }, { punchInAt: 'desc' }],
        skip: params.skip,
        take: params.take
      }),
      prisma.attendance.count({ where })
    ]);

    return { items, total };
  },

  createLateRequest(data: {
    employeeId: string;
    targetDate: Date;
    requestedWindowStart: Date;
    requestedWindowEnd: Date;
    reason: string;
  }) {
    return prisma.attendancePermission.create({
      data,
      include: latePermissionInclude
    });
  },

  findLateRequestById(id: string) {
    return prisma.attendancePermission.findUnique({
      where: { id },
      include: latePermissionInclude
    });
  },

  async findLateRequests(params: {
    employeeId?: string;
    status?: LatePermissionStatus;
    skip: number;
    take: number;
  }) {
    const where: Prisma.AttendancePermissionWhereInput = {
      ...(params.employeeId ? { employeeId: params.employeeId } : {}),
      ...(params.status ? { status: params.status } : {})
    };

    const [items, total] = await Promise.all([
      prisma.attendancePermission.findMany({
        where,
        include: latePermissionInclude,
        orderBy: { createdAt: 'desc' },
        skip: params.skip,
        take: params.take
      }),
      prisma.attendancePermission.count({ where })
    ]);

    return { items, total };
  },

  updateLateRequest(id: string, data: Prisma.AttendancePermissionUpdateInput) {
    return prisma.attendancePermission.update({
      where: { id },
      data,
      include: latePermissionInclude
    });
  },

  runSerializable<T>(fn: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
    return prisma.$transaction(fn, {
      isolationLevel: Prisma.TransactionIsolationLevel.Serializable
    });
  }
};
