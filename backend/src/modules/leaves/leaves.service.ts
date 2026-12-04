import { RequestStatus, Role } from '@prisma/client';
import { prisma } from '../../config/prisma.js';
import { AuthContextUser } from '../../types/express.js';
import { notifyActiveAdmins } from '../../utils/adminNotify.js';
import { AppError } from '../../utils/appError.js';
import { recordAuditLog } from '../../utils/audit.js';
import { buildPaginationMeta, parsePagination } from '../../utils/pagination.js';
import { realtimeHub } from '../../utils/realtimeHub.js';
import { leavesRepository } from './leaves.repository.js';
import {
  CreateLeaveRequestInput,
  CreateLeaveTypeInput,
  ListLeaveBalancesQuery,
  ListLeaveRequestsQuery,
  ReviewLeaveRequestInput
} from './leaves.validation.js';

function requireEmployeeId(actor: AuthContextUser): string {
  if (!actor.employeeId) {
    throw new AppError(403, 'EMPLOYEE_PROFILE_REQUIRED', 'Employee profile required');
  }
  return actor.employeeId;
}

function calculateInclusiveDays(start: Date, end: Date): number {
  const s = Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), start.getUTCDate());
  const e = Date.UTC(end.getUTCFullYear(), end.getUTCMonth(), end.getUTCDate());
  return Math.floor((e - s) / 86400000) + 1;
}

export const leavesService = {
  listLeaveTypes() {
    return leavesRepository.listLeaveTypes();
  },

  async createLeaveType(
    actorUserId: string,
    input: CreateLeaveTypeInput,
    meta: { ipAddress?: string; userAgent?: string }
  ) {
    const existing = await prisma.leaveType.findFirst({
      where: {
        OR: [
          { code: input.code },
          { name: { equals: input.name, mode: 'insensitive' } }
        ]
      }
    });
    if (existing) {
      throw new AppError(409, 'LEAVE_TYPE_EXISTS', 'Leave type code or name already exists');
    }

    const created = await leavesRepository.createLeaveType(input);

    await recordAuditLog({
      actorUserId,
      action: 'LEAVE_TYPE_CREATED',
      entityType: 'LEAVE_TYPE',
      entityId: created.id,
      afterState: { code: created.code, name: created.name },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent
    });

    return created;
  },

  async listBalances(actor: AuthContextUser, query: ListLeaveBalancesQuery) {
    const year = query.year ?? new Date().getUTCFullYear();
    const targetEmployeeId =
      actor.role === Role.EMPLOYEE
        ? requireEmployeeId(actor)
        : (query.employeeId ?? actor.employeeId);

    if (!targetEmployeeId) {
      throw new AppError(400, 'EMPLOYEE_ID_REQUIRED', 'employeeId query parameter is required');
    }

    return leavesRepository.listBalances(targetEmployeeId, year);
  },

  async listRequests(actor: AuthContextUser, query: ListLeaveRequestsQuery) {
    const { page, limit, skip } = parsePagination(query as Record<string, unknown>);
    const employeeId =
      actor.role === Role.EMPLOYEE ? requireEmployeeId(actor) : query.employeeId;

    const { items, total } = await leavesRepository.findRequests({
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

  async submitRequest(
    actor: AuthContextUser,
    input: CreateLeaveRequestInput,
    meta: { ipAddress?: string; userAgent?: string }
  ) {
    const employeeId = requireEmployeeId(actor);
    const totalDays = calculateInclusiveDays(input.startDate, input.endDate);
    const year = input.startDate.getUTCFullYear();

    const leaveType = await prisma.leaveType.findFirst({
      where: { id: input.leaveTypeId, isActive: true }
    });
    if (!leaveType) {
      throw new AppError(404, 'LEAVE_TYPE_NOT_FOUND', 'Active leave type not found');
    }

    const isOthersType =
      leaveType.code.toUpperCase() === 'OTH' ||
      leaveType.name.trim().toLowerCase() === 'others';
    const trimmedReason = (input.reason ?? '').trim();
    if (isOthersType && trimmedReason.length < 3) {
      throw new AppError(
        400,
        'REASON_REQUIRED',
        'Please enter a reason when selecting Others leave type'
      );
    }
    const effectiveReason = trimmedReason || leaveType.name;

    const overlap = await leavesRepository.findOverlappingRequest(
      employeeId,
      input.startDate,
      input.endDate
    );
    if (overlap) {
      throw new AppError(
        409,
        'OVERLAPPING_LEAVE_REQUEST',
        'You already have a pending or approved leave overlapping these dates'
      );
    }

    const balance = await prisma.leaveBalance.findUnique({
      where: {
        employeeId_leaveTypeId_year: {
          employeeId,
          leaveTypeId: input.leaveTypeId,
          year
        }
      }
    });

    if (balance) {
      const remaining = Number(balance.allocatedDays) - Number(balance.usedDays);
      if (totalDays > remaining) {
        throw new AppError(
          400,
          'INSUFFICIENT_LEAVE_BALANCE',
          `Requested ${totalDays} day(s), but only ${remaining} day(s) remain`
        );
      }
    }

    // Balance is intentionally NOT deducted on submission; only approved leaves modify usedDays.
    const created = await leavesRepository.createRequest({
      employeeId,
      leaveTypeId: input.leaveTypeId,
      startDate: input.startDate,
      endDate: input.endDate,
      totalDays,
      reason: effectiveReason
    });

      await Promise.all([
        notifyActiveAdmins({
          type: 'LEAVE_REQUESTED',
          title: 'New Leave Request',
          message: `${created.employee.firstName} ${created.employee.lastName} (${created.employee.employeeCode}) requested ${totalDays} day(s) of ${leaveType.name} (${input.startDate.toISOString().slice(0, 10)} to ${input.endDate.toISOString().slice(0, 10)}).`,
          entityType: 'LEAVE_REQUEST',
          entityId: created.id
        }),
        recordAuditLog({
          actorUserId: actor.id,
          action: 'LEAVE_REQUEST_SUBMITTED',
          entityType: 'LEAVE_REQUEST',
          entityId: created.id,
          afterState: {
            leaveTypeId: input.leaveTypeId,
            startDate: input.startDate.toISOString(),
            endDate: input.endDate.toISOString(),
            totalDays
          },
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent
        })
      ]);

    realtimeHub.emitToUser(actor.id, {
      type: 'LEAVE_REQUESTED',
      resource: 'LEAVE_REQUEST',
      entityId: created.id
    });

    return created;
  },

  async approveRequest(
    actorUserId: string,
    id: string,
    input: ReviewLeaveRequestInput,
    meta: { ipAddress?: string; userAgent?: string }
  ) {
    const result = await leavesRepository.runSerializable(async (tx) => {
      const requestRecord = await tx.leaveRequest.findUnique({
        where: { id },
        include: {
          employee: { select: { id: true, userId: true } },
          leaveType: { select: { id: true, name: true, defaultDaysPerYear: true } }
        }
      });

      if (!requestRecord) {
        throw new AppError(404, 'LEAVE_REQUEST_NOT_FOUND', 'Leave request not found');
      }
      if (requestRecord.status !== RequestStatus.PENDING) {
        throw new AppError(
          409,
          'REQUEST_ALREADY_REVIEWED',
          'Only pending leave requests can be approved'
        );
      }

      const year = requestRecord.startDate.getUTCFullYear();
      const requestedDays = Number(requestRecord.totalDays);

      let balance = await tx.leaveBalance.findUnique({
        where: {
          employeeId_leaveTypeId_year: {
            employeeId: requestRecord.employeeId,
            leaveTypeId: requestRecord.leaveTypeId,
            year
          }
        }
      });

      if (!balance) {
        balance = await tx.leaveBalance.create({
          data: {
            employeeId: requestRecord.employeeId,
            leaveTypeId: requestRecord.leaveTypeId,
            year,
            allocatedDays: requestRecord.leaveType.defaultDaysPerYear,
            usedDays: 0,
            pendingDays: 0
          }
        });
      }

      const remaining = Number(balance.allocatedDays) - Number(balance.usedDays);
      if (requestedDays > remaining) {
        throw new AppError(
          400,
          'INSUFFICIENT_LEAVE_BALANCE',
          `Cannot approve: requested ${requestedDays} day(s) exceeds remaining balance (${remaining})`
        );
      }

      await tx.leaveBalance.update({
        where: { id: balance.id },
        data: {
          usedDays: Number(balance.usedDays) + requestedDays
        }
      });

      const updated = await tx.leaveRequest.update({
        where: { id },
        data: {
          status: RequestStatus.APPROVED,
          reviewedById: actorUserId,
          reviewedAt: new Date(),
          adminRemarks: input.adminRemarks ?? null
        },
        include: {
          leaveType: { select: { id: true, code: true, name: true, isPaid: true } },
          employee: {
            select: {
              id: true,
              userId: true,
              employeeCode: true,
              firstName: true,
              lastName: true
            }
          },
          reviewedBy: { select: { id: true, email: true } }
        }
      });

      await tx.notification.create({
        data: {
          userId: requestRecord.employee.userId,
          type: 'LEAVE_APPROVED',
          title: 'Leave Request Approved',
          message: `Your ${requestRecord.leaveType.name} request (${requestedDays} day(s)) was approved.`,
          entityType: 'LEAVE_REQUEST',
          entityId: id
        }
      });

      await recordAuditLog(
        {
          actorUserId,
          action: 'LEAVE_REQUEST_APPROVED',
          entityType: 'LEAVE_REQUEST',
          entityId: id,
          beforeState: { status: requestRecord.status, usedDays: Number(balance.usedDays) },
          afterState: {
            status: RequestStatus.APPROVED,
            usedDays: Number(balance.usedDays) + requestedDays
          },
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent
        },
        tx
      );

      return {
        updated,
        employeeUserId: requestRecord.employee.userId,
        leaveTypeName: requestRecord.leaveType.name,
        requestedDays
      };
    });

    realtimeHub.emitToUser(result.employeeUserId, {
      type: 'LEAVE_APPROVED',
      resource: 'LEAVE_REQUEST',
      entityId: id,
      title: 'Leave Request Approved',
      message: `Your ${result.leaveTypeName} request (${result.requestedDays} day(s)) was approved.`
    });
    realtimeHub.emitToRole(Role.ADMIN, {
      type: 'LEAVE_APPROVED',
      resource: 'LEAVE_REQUEST',
      entityId: id
    });

    return result.updated;
  },

  async rejectRequest(
    actorUserId: string,
    id: string,
    input: ReviewLeaveRequestInput,
    meta: { ipAddress?: string; userAgent?: string }
  ) {
    const existing = await leavesRepository.findRequestById(id);
    if (!existing) {
      throw new AppError(404, 'LEAVE_REQUEST_NOT_FOUND', 'Leave request not found');
    }
    if (existing.status !== RequestStatus.PENDING) {
      throw new AppError(
        409,
        'REQUEST_ALREADY_REVIEWED',
        'Only pending leave requests can be rejected'
      );
    }

    const updated = await leavesRepository.updateRequest(id, {
      status: RequestStatus.REJECTED,
      reviewedBy: { connect: { id: actorUserId } },
      reviewedAt: new Date(),
      adminRemarks: input.adminRemarks ?? null
    });

    const rejectTitle = 'Leave Request Rejected';
    const rejectMessage = `Your ${existing.leaveType.name} request was rejected.`;

    await Promise.all([
      prisma.notification.create({
        data: {
          userId: existing.employee.userId,
          type: 'LEAVE_REJECTED',
          title: rejectTitle,
          message: rejectMessage,
          entityType: 'LEAVE_REQUEST',
          entityId: id
        }
      }),
      recordAuditLog({
        actorUserId,
        action: 'LEAVE_REQUEST_REJECTED',
        entityType: 'LEAVE_REQUEST',
        entityId: id,
        beforeState: { status: existing.status },
        afterState: { status: RequestStatus.REJECTED, adminRemarks: input.adminRemarks },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent
      })
    ]);

    realtimeHub.emitToUser(existing.employee.userId, {
      type: 'LEAVE_REJECTED',
      resource: 'LEAVE_REQUEST',
      entityId: id,
      title: rejectTitle,
      message: rejectMessage
    });
    realtimeHub.emitToRole(Role.ADMIN, {
      type: 'LEAVE_REJECTED',
      resource: 'LEAVE_REQUEST',
      entityId: id
    });

    return updated;
  },

  async cancelRequest(
    actor: AuthContextUser,
    id: string,
    meta: { ipAddress?: string; userAgent?: string }
  ) {
    const existing = await leavesRepository.findRequestById(id);
    if (!existing) {
      throw new AppError(404, 'LEAVE_REQUEST_NOT_FOUND', 'Leave request not found');
    }

    if (actor.role === Role.EMPLOYEE && existing.employeeId !== actor.employeeId) {
      throw new AppError(403, 'FORBIDDEN', 'You can only cancel your own leave requests');
    }

    if (existing.status !== RequestStatus.PENDING) {
      throw new AppError(409, 'CANNOT_CANCEL', 'Only pending leave requests can be cancelled');
    }

    const updated = await leavesRepository.updateRequest(id, {
      status: RequestStatus.CANCELLED
    });

    await recordAuditLog({
      actorUserId: actor.id,
      action: 'LEAVE_REQUEST_CANCELLED',
      entityType: 'LEAVE_REQUEST',
      entityId: id,
      beforeState: { status: existing.status },
      afterState: { status: RequestStatus.CANCELLED },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent
    });

    realtimeHub.emitToRole(Role.ADMIN, {
      type: 'LEAVE_CANCELLED',
      resource: 'LEAVE_REQUEST',
      entityId: id
    });
    realtimeHub.emitToUser(actor.id, {
      type: 'LEAVE_CANCELLED',
      resource: 'LEAVE_REQUEST',
      entityId: id
    });

    return updated;
  }
};
