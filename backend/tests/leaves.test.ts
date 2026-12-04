import { RequestStatus, Role } from '@prisma/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { prisma } from '../src/config/prisma.js';
import { leavesRepository } from '../src/modules/leaves/leaves.repository.js';
import { leavesService } from '../src/modules/leaves/leaves.service.js';

const empActor = {
  id: '11111111-1111-4111-8111-111111111111',
  email: 'emp@ems.local',
  role: Role.EMPLOYEE,
  isActive: true,
  mustChangePassword: false,
  employeeId: '22222222-2222-4222-8222-222222222222'
};

describe('Leaves Workflow & Transactional Balances', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('submits leave request without changing leave balance', async () => {
    vi.spyOn(prisma.leaveType, 'findFirst').mockResolvedValueOnce({
      id: 'lt-1',
      code: 'CL',
      name: 'Casual Leave',
      defaultDaysPerYear: 12 as never,
      isPaid: true,
      isActive: true,
      createdAt: new Date(),
      updatedAt: new Date()
    });
    vi.spyOn(leavesRepository, 'findOverlappingRequest').mockResolvedValueOnce(null);
    vi.spyOn(prisma.leaveBalance, 'findUnique').mockResolvedValueOnce({
      id: 'bal-1',
      allocatedDays: 12 as never,
      usedDays: 2 as never,
      pendingDays: 0 as never
    } as never);

    const balanceUpdateSpy = vi.spyOn(prisma.leaveBalance, 'update');
    const createSpy = vi.spyOn(leavesRepository, 'createRequest').mockResolvedValueOnce({
      id: 'lr-1',
      totalDays: 3 as never,
      status: RequestStatus.PENDING,
      employee: {
        id: empActor.employeeId,
        employeeCode: 'EMP-0001',
        firstName: 'Aarav',
        lastName: 'Sharma'
      }
    } as never);
    vi.spyOn(prisma.user, 'findMany').mockResolvedValueOnce([{ id: 'admin-1' }] as never);
    const adminNotifySpy = vi
      .spyOn(prisma.notification, 'createMany')
      .mockResolvedValueOnce({ count: 1 } as never);
    vi.spyOn(prisma.auditLog, 'create').mockResolvedValueOnce({} as never);

    const res = await leavesService.submitRequest(
      empActor,
      {
        leaveTypeId: 'lt-1',
        startDate: new Date('2026-07-01'),
        endDate: new Date('2026-07-03'),
        reason: 'Family travel'
      },
      {}
    );

    expect(res.status).toBe(RequestStatus.PENDING);
    expect(createSpy).toHaveBeenCalledWith(expect.objectContaining({ totalDays: 3 }));
    expect(balanceUpdateSpy).not.toHaveBeenCalled();
    expect(adminNotifySpy).toHaveBeenCalledTimes(1);
  });

  it('updates leave balance transactionally only when admin approves', async () => {
    const balanceUpdate = vi.fn().mockResolvedValue({});
    const reqUpdate = vi.fn().mockResolvedValue({
      id: 'lr-1',
      status: RequestStatus.APPROVED
    });

    vi.spyOn(leavesRepository, 'runSerializable').mockImplementation(async (fn) => {
      const tx = {
        leaveRequest: {
          findUnique: vi.fn().mockResolvedValue({
            id: 'lr-1',
            employeeId: empActor.employeeId,
            leaveTypeId: 'lt-1',
            startDate: new Date('2026-07-01'),
            totalDays: 3,
            status: RequestStatus.PENDING,
            employee: { id: empActor.employeeId, userId: empActor.id },
            leaveType: { id: 'lt-1', name: 'Casual Leave', defaultDaysPerYear: 12 }
          }),
          update: reqUpdate
        },
        leaveBalance: {
          findUnique: vi.fn().mockResolvedValue({
            id: 'bal-1',
            allocatedDays: 12,
            usedDays: 2
          }),
          update: balanceUpdate
        },
        notification: { create: vi.fn().mockResolvedValue({}) },
        auditLog: { create: vi.fn().mockResolvedValue({}) }
      };
      return fn(tx as never);
    });

    const res = await leavesService.approveRequest(
      'admin-1',
      'lr-1',
      { adminRemarks: 'Approved' },
      {}
    );

    expect(res.status).toBe(RequestStatus.APPROVED);
    expect(balanceUpdate).toHaveBeenCalledWith({
      where: { id: 'bal-1' },
      data: { usedDays: 5 }
    });
  });

  it('rejects leave without modifying leave balance', async () => {
    vi.spyOn(leavesRepository, 'findRequestById').mockResolvedValueOnce({
      id: 'lr-1',
      status: RequestStatus.PENDING,
      employee: { id: empActor.employeeId, userId: empActor.id },
      leaveType: { name: 'Casual Leave' }
    } as never);
    const balanceUpdateSpy = vi.spyOn(prisma.leaveBalance, 'update');
    vi.spyOn(leavesRepository, 'updateRequest').mockResolvedValueOnce({
      id: 'lr-1',
      status: RequestStatus.REJECTED
    } as never);
    vi.spyOn(prisma.notification, 'create').mockResolvedValueOnce({} as never);
    vi.spyOn(prisma.auditLog, 'create').mockResolvedValueOnce({} as never);

    const res = await leavesService.rejectRequest('admin-1', 'lr-1', { adminRemarks: 'Sprint freeze' }, {});
    expect(res.status).toBe(RequestStatus.REJECTED);
    expect(balanceUpdateSpy).not.toHaveBeenCalled();
  });

  it('prevents an employee from cancelling another employee leave request', async () => {
    vi.spyOn(leavesRepository, 'findRequestById').mockResolvedValueOnce({
      id: 'lr-9',
      employeeId: 'other-emp-id',
      status: RequestStatus.PENDING
    } as never);

    await expect(leavesService.cancelRequest(empActor, 'lr-9', {})).rejects.toMatchObject({
      statusCode: 403,
      code: 'FORBIDDEN'
    });
  });
});
