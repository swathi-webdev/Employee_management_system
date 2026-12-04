import { AttendanceStatus, LatePermissionStatus, Role } from '@prisma/client';
import { prisma } from '../../config/prisma.js';
import { AuthContextUser } from '../../types/express.js';
import { notifyActiveAdmins } from '../../utils/adminNotify.js';
import { AppError } from '../../utils/appError.js';
import { recordAuditLog } from '../../utils/audit.js';
import { buildPaginationMeta, parsePagination } from '../../utils/pagination.js';
import { realtimeHub } from '../../utils/realtimeHub.js';
import { getOrgLocalParts, isAfterCutoff } from '../../utils/timezone.js';
import { attendanceRepository } from './attendance.repository.js';
import {
  CreateLatePunchRequestInput,
  ListAttendanceQuery,
  ListLateRequestsQuery,
  ReviewLatePunchInput
} from './attendance.validation.js';

function requireEmployeeId(actor: AuthContextUser): string {
  if (!actor.employeeId) {
    throw new AppError(
      403,
      'EMPLOYEE_PROFILE_REQUIRED',
      'An active employee profile is required for attendance operations'
    );
  }
  return actor.employeeId;
}

export const attendanceService = {
  async getTodayStatus(actor: AuthContextUser) {
    const employeeId = requireEmployeeId(actor);
    const config = await attendanceRepository.getOrgConfig();
    const now = new Date();
    const { afterCutoff, localParts } = isAfterCutoff(
      now,
      config.timezone,
      config.punchInCutoffTime,
      config.lateGraceMinutes
    );

    const [todayRecord, latestLateRequest] = await Promise.all([
      attendanceRepository.findByEmployeeAndDate(employeeId, localParts.dateOnlyUtc),
      attendanceRepository.findLatestLateRequestForDate(employeeId, localParts.dateOnlyUtc)
    ]);

    return {
      serverTimeUtc: now.toISOString(),
      organizationDate: localParts.dateString,
      timezone: config.timezone,
      cutoffTime: config.punchInCutoffTime,
      isAfterCutoff: afterCutoff,
      attendance: todayRecord,
      lateRequest: latestLateRequest
    };
  },

  async punchIn(
    actor: AuthContextUser,
    meta: { ipAddress?: string; userAgent?: string },
    serverNow: Date = new Date()
  ) {
    const employeeId = requireEmployeeId(actor);
    const config = await attendanceRepository.getOrgConfig();
    const { afterCutoff, localParts } = isAfterCutoff(
      serverNow,
      config.timezone,
      config.punchInCutoffTime,
      config.lateGraceMinutes
    );

    const attendance = await attendanceRepository.runSerializable(async (tx) => {
      const existing = await tx.attendance.findUnique({
        where: {
          employeeId_attendanceDate: {
            employeeId,
            attendanceDate: localParts.dateOnlyUtc
          }
        }
      });

      if (existing) {
        throw new AppError(
          409,
          'DUPLICATE_PUNCH_IN',
          'You have already punched in for today'
        );
      }

      let latePermissionId: string | null = null;
      let isLate = false;

      if (afterCutoff) {
        const permit = await tx.attendancePermission.findFirst({
          where: {
            employeeId,
            targetDate: localParts.dateOnlyUtc,
            status: LatePermissionStatus.APPROVED,
            consumed: false
          },
          orderBy: { reviewedAt: 'desc' }
        });

        if (!permit) {
          throw new AppError(
            403,
            'LATE_PUNCH_BLOCKED',
            `Punch-in cutoff (${config.punchInCutoffTime} ${config.timezone}) has passed. Submit a late punch-in request for admin approval.`
          );
        }

        const effectiveWindowEnd = permit.approvedUntil ?? permit.requestedWindowEnd;
        if (serverNow < permit.requestedWindowStart) {
          throw new AppError(
            403,
            'LATE_PUNCH_WINDOW_EXPIRED',
            'Your approved late punch-in window has not started yet at the current server time'
          );
        }
        if (serverNow > effectiveWindowEnd) {
          throw new AppError(
            403,
            'LATE_PUNCH_WINDOW_EXPIRED',
            'Your approved late punch-in window has expired. Please submit a new late punch-in request.'
          );
        }

        await tx.attendancePermission.update({
          where: { id: permit.id },
          data: { consumed: true }
        });

        latePermissionId = permit.id;
        isLate = true;
      }

      const created = await tx.attendance.create({
        data: {
          employeeId,
          attendanceDate: localParts.dateOnlyUtc,
          punchInAt: serverNow,
          isLate,
          latePermissionId,
          status: AttendanceStatus.OPEN
        }
      });

      await recordAuditLog(
        {
          actorUserId: actor.id,
          action: isLate ? 'ATTENDANCE_LATE_PUNCH_IN' : 'ATTENDANCE_PUNCH_IN',
          entityType: 'ATTENDANCE',
          entityId: created.id,
          afterState: {
            attendanceDate: localParts.dateString,
            punchInAt: serverNow.toISOString(),
            isLate,
            latePermissionId
          },
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent
        },
        tx
      );

      return created;
    });

    realtimeHub.emitToRole(Role.ADMIN, {
      type: 'ATTENDANCE_PUNCHED_IN',
      resource: 'ATTENDANCE',
      entityId: attendance.id
    });
    realtimeHub.emitToUser(actor.id, {
      type: 'ATTENDANCE_PUNCHED_IN',
      resource: 'ATTENDANCE',
      entityId: attendance.id
    });

    return attendance;
  },

  async punchOut(
    actor: AuthContextUser,
    meta: { ipAddress?: string; userAgent?: string },
    serverNow: Date = new Date()
  ) {
    const employeeId = requireEmployeeId(actor);
    const config = await attendanceRepository.getOrgConfig();
    const localParts = getOrgLocalParts(serverNow, config.timezone);

    const updated = await attendanceRepository.runSerializable(async (tx) => {
      const existing = await tx.attendance.findUnique({
        where: {
          employeeId_attendanceDate: {
            employeeId,
            attendanceDate: localParts.dateOnlyUtc
          }
        }
      });

      if (!existing) {
        throw new AppError(
          400,
          'NO_OPEN_PUNCH_IN',
          'Cannot punch out without an active punch-in session for today'
        );
      }

      if (existing.punchOutAt !== null) {
        throw new AppError(
          409,
          'DUPLICATE_PUNCH_OUT',
          'You have already punched out for today'
        );
      }

      if (serverNow <= existing.punchInAt) {
        throw new AppError(
          400,
          'INVALID_PUNCH_OUT_TIME',
          'Punch-out time must be after punch-in time'
        );
      }

      const workMinutes = Math.max(
        1,
        Math.round((serverNow.getTime() - existing.punchInAt.getTime()) / 60000)
      );
      const finalStatus = existing.isLate
        ? AttendanceStatus.LATE_PRESENT
        : AttendanceStatus.PRESENT;

      const record = await tx.attendance.update({
        where: { id: existing.id },
        data: {
          punchOutAt: serverNow,
          workMinutes,
          status: finalStatus
        }
      });

      await recordAuditLog(
        {
          actorUserId: actor.id,
          action: 'ATTENDANCE_PUNCH_OUT',
          entityType: 'ATTENDANCE',
          entityId: record.id,
          afterState: {
            punchOutAt: serverNow.toISOString(),
            workMinutes,
            status: finalStatus
          },
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent
        },
        tx
      );

      return record;
    });

    realtimeHub.emitToRole(Role.ADMIN, {
      type: 'ATTENDANCE_PUNCHED_OUT',
      resource: 'ATTENDANCE',
      entityId: updated.id
    });
    realtimeHub.emitToUser(actor.id, {
      type: 'ATTENDANCE_PUNCHED_OUT',
      resource: 'ATTENDANCE',
      entityId: updated.id
    });

    return updated;
  },

  async list(actor: AuthContextUser, query: ListAttendanceQuery) {
    const { page, limit, skip } = parsePagination(query as Record<string, unknown>);
    const employeeId =
      actor.role === Role.EMPLOYEE ? requireEmployeeId(actor) : query.employeeId;

    const { items, total } = await attendanceRepository.findMany({
      employeeId,
      from: query.from,
      to: query.to,
      status: query.status,
      skip,
      take: limit
    });

    return {
      items,
      meta: buildPaginationMeta(total, page, limit)
    };
  },

  async createLateRequest(
    actor: AuthContextUser,
    input: CreateLatePunchRequestInput,
    meta: { ipAddress?: string; userAgent?: string }
  ) {
    const employeeId = requireEmployeeId(actor);
    const config = await attendanceRepository.getOrgConfig();
    const targetParts = getOrgLocalParts(input.targetDate, config.timezone);

    const existingAttendance = await attendanceRepository.findByEmployeeAndDate(
      employeeId,
      targetParts.dateOnlyUtc
    );
    if (existingAttendance) {
      throw new AppError(
        409,
        'ATTENDANCE_ALREADY_RECORDED',
        'Attendance is already recorded for this date'
      );
    }

    const now = new Date();
    await prisma.attendancePermission.updateMany({
      where: {
        employeeId,
        targetDate: targetParts.dateOnlyUtc,
        status: LatePermissionStatus.APPROVED,
        consumed: false,
        OR: [
          { approvedUntil: { lt: now } },
          { approvedUntil: null, requestedWindowEnd: { lt: now } }
        ]
      },
      data: { status: LatePermissionStatus.EXPIRED }
    });

    const existingPending = await prisma.attendancePermission.findFirst({
      where: {
        employeeId,
        targetDate: targetParts.dateOnlyUtc,
        status: { in: [LatePermissionStatus.PENDING, LatePermissionStatus.APPROVED] }
      }
    });
    if (existingPending) {
      throw new AppError(
        409,
        'LATE_REQUEST_EXISTS',
        'A pending or approved late punch-in request already exists for this date'
      );
    }

    const created = await attendanceRepository.createLateRequest({
      employeeId,
      targetDate: targetParts.dateOnlyUtc,
      requestedWindowStart: input.requestedWindowStart,
      requestedWindowEnd: input.requestedWindowEnd,
      reason: input.reason
    });

    await Promise.all([
      notifyActiveAdmins({
        type: 'LATE_PUNCH_REQUESTED',
        title: 'New Late Punch-In Request',
        message: `${created.employee.firstName} ${created.employee.lastName} (${created.employee.employeeCode}) requested late punch-in for ${targetParts.dateString}.`,
        entityType: 'ATTENDANCE_PERMISSION',
        entityId: created.id
      }),
      recordAuditLog({
        actorUserId: actor.id,
        action: 'LATE_PUNCH_REQUEST_CREATED',
        entityType: 'ATTENDANCE_PERMISSION',
        entityId: created.id,
        afterState: {
          targetDate: targetParts.dateString,
          requestedWindowStart: input.requestedWindowStart.toISOString(),
          requestedWindowEnd: input.requestedWindowEnd.toISOString()
        },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent
      })
    ]);

    realtimeHub.emitToUser(actor.id, {
      type: 'LATE_PUNCH_REQUESTED',
      resource: 'LATE_PUNCH_REQUEST',
      entityId: created.id
    });

    return created;
  },

  async listLateRequests(actor: AuthContextUser, query: ListLateRequestsQuery) {
    const { page, limit, skip } = parsePagination(query as Record<string, unknown>);
    const employeeId =
      actor.role === Role.EMPLOYEE ? requireEmployeeId(actor) : query.employeeId;

    const { items, total } = await attendanceRepository.findLateRequests({
      employeeId,
      status: query.status,
      skip,
      take: limit
    });

    return {
      items,
      meta: buildPaginationMeta(total, page, limit)
    };
  },

  async approveLateRequest(
    actorUserId: string,
    id: string,
    input: ReviewLatePunchInput,
    meta: { ipAddress?: string; userAgent?: string }
  ) {
    const reqRecord = await attendanceRepository.findLateRequestById(id);
    if (!reqRecord) {
      throw new AppError(404, 'LATE_REQUEST_NOT_FOUND', 'Late punch-in request not found');
    }
    if (reqRecord.status !== LatePermissionStatus.PENDING) {
      throw new AppError(
        409,
        'REQUEST_ALREADY_REVIEWED',
        'Only pending late punch-in requests can be approved'
      );
    }

    const approvalNow = new Date();
    const requestedDurationMs = Math.max(
      15 * 60 * 1000,
      reqRecord.requestedWindowEnd.getTime() - reqRecord.requestedWindowStart.getTime()
    );
    const approvedUntil =
      input.approvedUntil ??
      new Date(
        Math.max(
          reqRecord.requestedWindowEnd.getTime(),
          approvalNow.getTime() + requestedDurationMs
        )
      );
    if (approvedUntil <= reqRecord.requestedWindowStart) {
      throw new AppError(
        400,
        'INVALID_APPROVAL_WINDOW',
        'approvedUntil must be after the requested window start time'
      );
    }

    const updated = await attendanceRepository.updateLateRequest(id, {
      status: LatePermissionStatus.APPROVED,
      reviewedBy: { connect: { id: actorUserId } },
      reviewedAt: new Date(),
      adminRemarks: input.adminRemarks ?? null,
      approvedUntil
    });

    const approveTitle = 'Late Punch-In Approved';
    const approveMessage = `Your late punch-in request for ${reqRecord.targetDate.toISOString().slice(0, 10)} has been approved until ${approvedUntil.toISOString()}.`;

    await Promise.all([
      prisma.notification.create({
        data: {
          userId: reqRecord.employee.userId,
          type: 'LATE_PUNCH_APPROVED',
          title: approveTitle,
          message: approveMessage,
          entityType: 'ATTENDANCE_PERMISSION',
          entityId: id
        }
      }),
      recordAuditLog({
        actorUserId,
        action: 'LATE_PUNCH_REQUEST_APPROVED',
        entityType: 'ATTENDANCE_PERMISSION',
        entityId: id,
        beforeState: { status: reqRecord.status },
        afterState: {
          status: LatePermissionStatus.APPROVED,
          approvedUntil: approvedUntil.toISOString()
        },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent
      })
    ]);

    realtimeHub.emitToUser(reqRecord.employee.userId, {
      type: 'LATE_PUNCH_APPROVED',
      resource: 'LATE_PUNCH_REQUEST',
      entityId: id,
      title: approveTitle,
      message: approveMessage
    });
    realtimeHub.emitToRole(Role.ADMIN, {
      type: 'LATE_PUNCH_APPROVED',
      resource: 'LATE_PUNCH_REQUEST',
      entityId: id
    });

    return updated;
  },

  async rejectLateRequest(
    actorUserId: string,
    id: string,
    input: ReviewLatePunchInput,
    meta: { ipAddress?: string; userAgent?: string }
  ) {
    const reqRecord = await attendanceRepository.findLateRequestById(id);
    if (!reqRecord) {
      throw new AppError(404, 'LATE_REQUEST_NOT_FOUND', 'Late punch-in request not found');
    }
    if (reqRecord.status !== LatePermissionStatus.PENDING) {
      throw new AppError(
        409,
        'REQUEST_ALREADY_REVIEWED',
        'Only pending late punch-in requests can be rejected'
      );
    }

    const updated = await attendanceRepository.updateLateRequest(id, {
      status: LatePermissionStatus.REJECTED,
      reviewedBy: { connect: { id: actorUserId } },
      reviewedAt: new Date(),
      adminRemarks: input.adminRemarks ?? null
    });

    const rejectTitle = 'Late Punch-In Rejected';
    const rejectMessage = `Your late punch-in request for ${reqRecord.targetDate.toISOString().slice(0, 10)} was rejected.`;

    await Promise.all([
      prisma.notification.create({
        data: {
          userId: reqRecord.employee.userId,
          type: 'LATE_PUNCH_REJECTED',
          title: rejectTitle,
          message: rejectMessage,
          entityType: 'ATTENDANCE_PERMISSION',
          entityId: id
        }
      }),
      recordAuditLog({
        actorUserId,
        action: 'LATE_PUNCH_REQUEST_REJECTED',
        entityType: 'ATTENDANCE_PERMISSION',
        entityId: id,
        beforeState: { status: reqRecord.status },
        afterState: { status: LatePermissionStatus.REJECTED, adminRemarks: input.adminRemarks },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent
      })
    ]);

    realtimeHub.emitToUser(reqRecord.employee.userId, {
      type: 'LATE_PUNCH_REJECTED',
      resource: 'LATE_PUNCH_REQUEST',
      entityId: id,
      title: rejectTitle,
      message: rejectMessage
    });
    realtimeHub.emitToRole(Role.ADMIN, {
      type: 'LATE_PUNCH_REJECTED',
      resource: 'LATE_PUNCH_REQUEST',
      entityId: id
    });

    return updated;
  }
};
